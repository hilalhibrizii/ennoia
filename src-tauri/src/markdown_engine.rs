use crate::db::{self, Block, PageMeta};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultExportStats {
    pub files_written: usize,
    pub pages_exported: usize,
    pub databases_exported: usize,
    pub maps_exported: usize,
    pub root_dir: String,
}

fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

pub fn normalize_lang(raw: &str) -> String {
    let lang = raw.trim().to_lowercase();
    if lang.is_empty() {
        return "text".to_string();
    }
    match lang.as_str() {
        "js" | "jsx" => "javascript",
        "ts" | "tsx" => "typescript",
        "py" => "python",
        "sh" | "shell" | "zsh" => "bash",
        "c++" | "cc" => "cpp",
        "htm" | "xml" => "html",
        "yml" => "yaml",
        "md" => "markdown",
        other => other,
    }
    .to_string()
}

pub fn status_label(status: &str) -> &'static str {
    match status.trim().to_lowercase().as_str() {
        "jalan" => "Dikerjakan",
        "tertunda" => "Tertunda",
        "selesai" => "Selesai",
        _ => "Belum mulai",
    }
}

pub fn priority_label(prio: &str) -> &'static str {
    match prio.trim().to_lowercase().as_str() {
        "tinggi" => "Tinggi",
        "rendah" => "Rendah",
        _ => "Sedang",
    }
}

/// Converts inline Markdown (`**bold**`, `*italic*`, `~~strike~~`, `` `code` ``, `$math$`, `[lbl](url)`)
/// into safe Ennoia block HTML.
pub fn inline_markdown_to_html(text: &str) -> String {
    let mut codes: Vec<String> = Vec::new();
    let mut s = String::with_capacity(text.len());
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;

    // 1. Protect inline `code` spans
    while i < chars.len() {
        if chars[i] == '`' {
            if let Some(end) = ((i + 1)..chars.len()).find(|&k| chars[k] == '`' && chars[k] != '\n') {
                if end > i + 1 {
                    let code: String = chars[(i + 1)..end].iter().collect();
                    let idx = codes.len();
                    codes.push(code);
                    s.push('\u{0000}');
                    s.push_str(&idx.to_string());
                    s.push('\u{0000}');
                    i = end + 1;
                    continue;
                }
            }
        }
        s.push(chars[i]);
        i += 1;
    }

    // 2. Protect inline $math$ spans (skip pure currency numbers)
    let mut maths: Vec<String> = Vec::new();
    let s_chars: Vec<char> = s.chars().collect();
    let mut s2 = String::with_capacity(s.len());
    let mut j = 0;
    while j < s_chars.len() {
        if s_chars[j] == '$' && j + 2 < s_chars.len() && !s_chars[j + 1].is_whitespace() && s_chars[j + 1] != '$' {
            if let Some(end) = ((j + 1)..s_chars.len()).find(|&k| s_chars[k] == '$' || s_chars[k] == '\n') {
                if s_chars[end] == '$' && !s_chars[end - 1].is_whitespace() {
                    let tex: String = s_chars[(j + 1)..end].iter().collect();
                    let is_num = tex.chars().all(|c| c.is_ascii_digit() || c == '.' || c == ',');
                    if !is_num && !tex.is_empty() {
                        let idx = maths.len();
                        maths.push(tex);
                        s2.push('\u{0001}');
                        s2.push_str(&idx.to_string());
                        s2.push('\u{0001}');
                        j = end + 1;
                        continue;
                    }
                }
            }
        }
        s2.push(s_chars[j]);
        j += 1;
    }

    // 3. Escape HTML entities
    let mut html = escape_html(&s2);

    // 4. Links: [label](url)
    html = replace_markdown_links(&html);

    // 5. Bold / Strikethrough / Italic
    html = replace_paired_delim(&html, "**", "<b>", "</b>");
    html = replace_paired_delim(&html, "__", "<b>", "</b>");
    html = replace_paired_delim(&html, "~~", "<s>", "</s>");
    html = replace_single_star_italic(&html);

    // 6. Restore math & code placeholders
    for (idx, raw_tex) in maths.iter().enumerate() {
        let token = format!("\u{0001}{idx}\u{0001}");
        let esc = escape_html(raw_tex);
        let span = format!("<span class=\"math-inline\" data-tex=\"{esc}\">{esc}</span>");
        html = html.replace(&token, &span);
    }
    for (idx, raw_code) in codes.iter().enumerate() {
        let token = format!("\u{0000}{idx}\u{0000}");
        let span = format!("<code>{}</code>", escape_html(raw_code));
        html = html.replace(&token, &span);
    }
    html
}

fn replace_markdown_links(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut idx = 0;
    while idx < bytes.len() {
        if bytes[idx] == b'[' {
            if let Some(close_br) = input[idx + 1..].find("](") {
                let mid = idx + 1 + close_br;
                let label = &input[idx + 1..mid];
                if !label.contains('[') && !label.contains('\n') {
                    if let Some(close_par) = input[mid + 2..].find(')') {
                        let end = mid + 2 + close_par;
                        let url = &input[mid + 2..end];
                        if !url.chars().any(char::is_whitespace) {
                            if let Some(pid) = url.strip_prefix("page://") {
                                if !pid.is_empty()
                                    && pid
                                        .chars()
                                        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
                                {
                                    out.push_str(&format!(
                                        "<a href=\"page://{pid}\" data-page=\"{pid}\">{label}</a>"
                                    ));
                                    idx = end + 1;
                                    continue;
                                }
                            } else if url.starts_with("http://")
                                || url.starts_with("https://")
                                || url.starts_with("mailto:")
                            {
                                out.push_str(&format!("<a href=\"{url}\">{label}</a>"));
                                idx = end + 1;
                                continue;
                            }
                        }
                    }
                }
            }
        }
        let ch = input[idx..].chars().next().unwrap();
        out.push(ch);
        idx += ch.len_utf8();
    }
    out
}

fn replace_paired_delim(input: &str, delim: &str, open_tag: &str, close_tag: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(start) = rest.find(delim) {
        out.push_str(&rest[..start]);
        let after_open = &rest[start + delim.len()..];
        if let Some(end) = after_open.find(delim) {
            let inner = &after_open[..end];
            if !inner.is_empty() && !inner.contains('\n') {
                out.push_str(open_tag);
                out.push_str(inner);
                out.push_str(close_tag);
                rest = &after_open[end + delim.len()..];
                continue;
            }
        }
        out.push_str(delim);
        rest = after_open;
    }
    out.push_str(rest);
    out
}

fn replace_single_star_italic(input: &str) -> String {
    let chars: Vec<char> = input.chars().collect();
    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '*' && (i == 0 || chars[i - 1] != '*') && (i + 1 < chars.len() && chars[i + 1] != '*' && !chars[i + 1].is_whitespace()) {
            if let Some(end) = ((i + 1)..chars.len()).find(|&k| chars[k] == '*' || chars[k] == '\n') {
                if chars[end] == '*' && !chars[end - 1].is_whitespace() {
                    let inner: String = chars[(i + 1)..end].iter().collect();
                    out.push_str("<i>");
                    out.push_str(&inner);
                    out.push_str("</i>");
                    i = end + 1;
                    continue;
                }
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn make_block(kind: &str, content: String, checked: bool, depth: i64, lang: String, meta: String) -> Block {
    Block {
        id: Uuid::new_v4().to_string(),
        kind: kind.to_string(),
        content,
        checked,
        depth,
        ref_id: None,
        lang,
        collapsed: false,
        meta,
    }
}

/// Parses a full Markdown document into normalized Ennoia `Block`s in native Rust.
pub fn parse_markdown_to_blocks(md: &str) -> Vec<Block> {
    let normalized = md.replace("\r\n", "\n").replace('\r', "\n");
    let lines: Vec<&str> = normalized.split('\n').collect();
    let mut blocks: Vec<Block> = Vec::new();
    let mut para: Vec<&str> = Vec::new();
    let mut i = 0;

    let flush_para = |para: &mut Vec<&str>, blocks: &mut Vec<Block>| {
        if para.is_empty() {
            return;
        }
        let html = para
            .iter()
            .map(|l| inline_markdown_to_html(l))
            .collect::<Vec<_>>()
            .join("<br>");
        para.clear();
        blocks.push(make_block("paragraph", html, false, 0, String::new(), String::new()));
    };

    while i < lines.len() {
        let line = lines[i];
        let trimmed = line.trim();

        // Fenced code block: ```lang
        if let Some(rest) = trimmed.strip_prefix("```") {
            let lang_tag = rest.trim();
            if !lang_tag.contains('`') {
                flush_para(&mut para, &mut blocks);
                let lang = normalize_lang(lang_tag);
                i += 1;
                let mut code_lines = Vec::new();
                while i < lines.len() && lines[i].trim() != "```" {
                    code_lines.push(lines[i]);
                    i += 1;
                }
                if i < lines.len() {
                    i += 1;
                }
                blocks.push(make_block(
                    "code",
                    code_lines.join("\n"),
                    false,
                    0,
                    lang,
                    String::new(),
                ));
                continue;
            }
        }

        // Display equation block: $$ ... $$
        if trimmed.starts_with("$$") {
            flush_para(&mut para, &mut blocks);
            if trimmed.len() > 4 && trimmed.ends_with("$$") {
                let inner = trimmed[2..trimmed.len() - 2].trim().to_string();
                blocks.push(make_block("equation", inner, false, 0, String::new(), String::new()));
                i += 1;
                continue;
            }
            let first_rest = trimmed.strip_prefix("$$").unwrap_or("").trim();
            let mut eq_lines = Vec::new();
            if !first_rest.is_empty() {
                eq_lines.push(first_rest.to_string());
            }
            i += 1;
            while i < lines.len() {
                let cur = lines[i].trim();
                if let Some(before_end) = cur.strip_suffix("$$") {
                    if !before_end.trim().is_empty() {
                        eq_lines.push(before_end.trim().to_string());
                    }
                    i += 1;
                    break;
                }
                eq_lines.push(lines[i].to_string());
                i += 1;
            }
            blocks.push(make_block(
                "equation",
                eq_lines.join("\n").trim().to_string(),
                false,
                0,
                String::new(),
                String::new(),
            ));
            continue;
        }

        // Markdown table: | col1 | col2 |
        if trimmed.starts_with('|') && trimmed.ends_with('|') && i + 1 < lines.len() {
            let sep = lines[i + 1].trim();
            if sep.starts_with('|') && sep.contains("---") {
                flush_para(&mut para, &mut blocks);
                let mut rows: Vec<Vec<String>> = Vec::new();
                rows.push(parse_md_table_row(trimmed));
                i += 2; // skip header + separator
                while i < lines.len() {
                    let rline = lines[i].trim();
                    if rline.starts_with('|') && rline.ends_with('|') {
                        rows.push(parse_md_table_row(rline));
                        i += 1;
                    } else {
                        break;
                    }
                }
                let json = serde_json::json!({ "rows": rows }).to_string();
                blocks.push(make_block("table", json, false, 0, String::new(), String::new()));
                continue;
            }
        }

        if trimmed.is_empty() {
            flush_para(&mut para, &mut blocks);
            i += 1;
            continue;
        }

        // Horizontal rule
        if is_hr_line(trimmed) {
            flush_para(&mut para, &mut blocks);
            blocks.push(make_block("divider", String::new(), false, 0, String::new(), String::new()));
            i += 1;
            continue;
        }

        // Headings: # .. ######
        let hashes = trimmed.chars().take_while(|&c| c == '#').count();
        if (1..=6).contains(&hashes) {
            let after = &trimmed[hashes..];
            if after.starts_with(' ') {
                flush_para(&mut para, &mut blocks);
                let level = hashes.min(3);
                let kind = match level {
                    1 => "h1",
                    2 => "h2",
                    _ => "h3",
                };
                let clean = after.trim().trim_end_matches('#').trim();
                blocks.push(make_block(
                    kind,
                    inline_markdown_to_html(clean),
                    false,
                    0,
                    String::new(),
                    String::new(),
                ));
                i += 1;
                continue;
            }
        }

        // Blockquote / Callout
        if trimmed.starts_with('>') {
            flush_para(&mut para, &mut blocks);
            let mut quote_lines = Vec::new();
            while i < lines.len() && lines[i].trim_start().starts_with('>') {
                let q = lines[i].trim_start();
                let stripped = q.strip_prefix("> ").or_else(|| q.strip_prefix('>')).unwrap_or("");
                quote_lines.push(inline_markdown_to_html(stripped));
                i += 1;
            }
            blocks.push(make_block(
                "quote",
                quote_lines.join("<br>"),
                false,
                0,
                String::new(),
                String::new(),
            ));
            continue;
        }

        // Bulleted or Todo list
        if let Some((depth, body)) = parse_bullet_line(line) {
            flush_para(&mut para, &mut blocks);
            if let Some((checked, task_body)) = parse_task_prefix(body) {
                blocks.push(make_block(
                    "todo",
                    inline_markdown_to_html(task_body),
                    checked,
                    depth,
                    String::new(),
                    String::new(),
                ));
            } else {
                blocks.push(make_block(
                    "bulleted",
                    inline_markdown_to_html(body),
                    false,
                    depth,
                    String::new(),
                    String::new(),
                ));
            }
            i += 1;
            continue;
        }

        // Numbered list
        if let Some((depth, body)) = parse_numbered_line(line) {
            flush_para(&mut para, &mut blocks);
            blocks.push(make_block(
                "numbered",
                inline_markdown_to_html(body),
                false,
                depth,
                String::new(),
                String::new(),
            ));
            i += 1;
            continue;
        }

        para.push(trimmed);
        i += 1;
    }

    flush_para(&mut para, &mut blocks);
    if blocks.is_empty() {
        blocks.push(make_block("paragraph", String::new(), false, 0, String::new(), String::new()));
    }
    blocks
}

fn parse_md_table_row(line: &str) -> Vec<String> {
    let inner = line.trim().trim_start_matches('|').trim_end_matches('|');
    inner
        .split('|')
        .map(|c| c.trim().replace("\\|", "|"))
        .collect()
}

fn is_hr_line(trimmed: &str) -> bool {
    for ch in ['-', '*', '_'] {
        let count = trimmed.chars().filter(|&c| c == ch).count();
        if count >= 3 && trimmed.chars().all(|c| c == ch || c.is_whitespace()) {
            return true;
        }
    }
    false
}

fn leading_depth(line: &str) -> (i64, &str) {
    let expanded = line.chars().take_while(|c| c.is_whitespace()).fold(0usize, |acc, c| {
        if c == '\t' {
            acc + 2
        } else {
            acc + 1
        }
    });
    let depth = (expanded / 2).min(4) as i64;
    (depth, line.trim_start())
}

fn parse_bullet_line(line: &str) -> Option<(i64, &str)> {
    let (depth, rest) = leading_depth(line);
    if is_hr_line(rest) {
        return None;
    }
    for prefix in ["- ", "* ", "+ "] {
        if let Some(body) = rest.strip_prefix(prefix) {
            return Some((depth, body));
        }
    }
    None
}

fn parse_task_prefix(body: &str) -> Option<(bool, &str)> {
    if let Some(rest) = body.strip_prefix("[ ] ") {
        Some((false, rest))
    } else if let Some(rest) = body.strip_prefix("[x] ").or_else(|| body.strip_prefix("[X] ")) {
        Some((true, rest))
    } else {
        None
    }
}

fn parse_numbered_line(line: &str) -> Option<(i64, &str)> {
    let (depth, rest) = leading_depth(line);
    let digits = rest.chars().take_while(|c| c.is_ascii_digit()).count();
    if digits == 0 {
        return None;
    }
    let after = &rest[digits..];
    if let Some(body) = after.strip_prefix(". ").or_else(|| after.strip_prefix(") ")) {
        Some((depth, body))
    } else {
        None
    }
}

/// Converts stored inline block HTML back to clean Markdown in Rust (tag-aware).
pub fn inline_html_to_markdown(html: &str) -> String {
    if html.is_empty() {
        return String::new();
    }
    let mut out = String::with_capacity(html.len());
    let bytes = html.as_bytes();
    let mut i = 0;
    let mut link_href_stack: Vec<String> = Vec::new();
    let mut skip_until_close_span = false;

    while i < bytes.len() {
        if bytes[i] == b'<' {
            if let Some(rel_end) = html[i..].find('>') {
                let tag_raw = &html[i + 1..i + rel_end];
                let tag_trim = tag_raw.trim();
                let is_closing = tag_trim.starts_with('/');
                let name_slice = tag_trim.trim_start_matches('/');
                let tag_name = name_slice
                    .split(|c: char| c.is_whitespace() || c == '/')
                    .next()
                    .unwrap_or("")
                    .to_ascii_lowercase();

                if skip_until_close_span {
                    if is_closing && tag_name == "span" {
                        skip_until_close_span = false;
                    }
                    i += rel_end + 1;
                    continue;
                }

                match (is_closing, tag_name.as_str()) {
                    (false, "b" | "strong") | (true, "b" | "strong") => out.push_str("**"),
                    (false, "i" | "em") | (true, "i" | "em") => out.push('*'),
                    (false, "s" | "strike" | "del") | (true, "s" | "strike" | "del") => out.push_str("~~"),
                    (false, "code") | (true, "code") => out.push('`'),
                    (false, "br") => out.push('\n'),
                    (true, "div" | "p") => out.push('\n'),
                    (false, "span") => {
                        if let Some(tex) = extract_attr(tag_trim, "data-tex") {
                            out.push('$');
                            out.push_str(&unescape_entities(&tex));
                            out.push('$');
                            skip_until_close_span = true;
                        }
                    }
                    (false, "a") => {
                        let href = extract_attr(tag_trim, "href").unwrap_or_default();
                        if href.starts_with("page://") {
                            out.push_str("[[");
                            link_href_stack.push(href);
                        } else {
                            out.push('[');
                            link_href_stack.push(href);
                        }
                    }
                    (true, "a") => {
                        let href = link_href_stack.pop().unwrap_or_default();
                        if href.starts_with("page://") {
                            out.push_str("]]");
                        } else if !href.is_empty() {
                            out.push_str("](");
                            out.push_str(&unescape_entities(&href));
                            out.push(')');
                        } else {
                            out.push(']');
                        }
                    }
                    _ => {}
                }
                i += rel_end + 1;
                continue;
            }
        }
        if bytes[i] == b'&' {
            if let Some(semi) = html[i..].find(';') {
                if semi <= 10 {
                    let ent = &html[i..=i + semi];
                    out.push_str(&unescape_single_entity(ent));
                    i += semi + 1;
                    continue;
                }
            }
        }
        let ch = html[i..].chars().next().unwrap();
        out.push(if ch == '\u{00a0}' { ' ' } else { ch });
        i += ch.len_utf8();
    }
    out.trim().to_string()
}

fn extract_attr(tag: &str, attr: &str) -> Option<String> {
    let pat_dq = format!("{attr}=\"");
    if let Some(pos) = tag.find(&pat_dq) {
        let rest = &tag[pos + pat_dq.len()..];
        if let Some(end) = rest.find('"') {
            return Some(rest[..end].to_string());
        }
    }
    let pat_sq = format!("{attr}='");
    if let Some(pos) = tag.find(&pat_sq) {
        let rest = &tag[pos + pat_sq.len()..];
        if let Some(end) = rest.find('\'') {
            return Some(rest[..end].to_string());
        }
    }
    None
}

fn unescape_single_entity(ent: &str) -> String {
    match ent {
        "&amp;" => "&".to_string(),
        "&lt;" => "<".to_string(),
        "&gt;" => ">".to_string(),
        "&quot;" => "\"".to_string(),
        "&#39;" | "&apos;" => "'".to_string(),
        "&nbsp;" => " ".to_string(),
        _ => ent.to_string(),
    }
}

fn unescape_entities(s: &str) -> String {
    s.replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
}

fn callout_emoji(meta: &str) -> String {
    serde_json::from_str::<serde_json::Value>(meta)
        .ok()
        .and_then(|v| v.get("emoji").and_then(|e| e.as_str()).map(String::from))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "💡".to_string())
}

fn md_cell(text: &str) -> String {
    text.replace("\r\n", " ")
        .replace(['\r', '\n'], " ")
        .replace('|', "\\|")
        .trim()
        .to_string()
}

/// Serializes any Ennoia page (doc, database, or relation map) directly from SQLite to Markdown.
pub fn render_page_markdown(conn: &Connection, page_id: &str) -> rusqlite::Result<Option<String>> {
    let Some(page) = db::get_page(conn, page_id)? else {
        return Ok(None);
    };
    let all_pages = db::list_pages(conn)?;
    let by_id: HashMap<&str, &PageMeta> = all_pages.iter().map(|p| (p.id.as_str(), p)).collect();
    let title = if page.meta.title.trim().is_empty() {
        "Tanpa judul"
    } else {
        page.meta.title.trim()
    };

    if page.meta.kind == "db" {
        let mut rows: Vec<&PageMeta> = all_pages
            .iter()
            .filter(|p| !p.trashed && p.parent_id.as_deref() == Some(page_id))
            .collect();
        rows.sort_by_key(|r| r.position);
        if rows.is_empty() {
            return Ok(Some(format!("# {title}\n\n_(belum ada baris)_\n")));
        }
        let mut lines = vec![
            format!("# {title}"),
            String::new(),
            "| Judul | Status | Prioritas | Tanggal Target | Catatan |".to_string(),
            "| --- | --- | --- | --- | --- |".to_string(),
        ];
        for r in rows {
            let rtitle = if r.title.trim().is_empty() {
                "Tanpa judul"
            } else {
                r.title.trim()
            };
            lines.push(format!(
                "| {} | {} | {} | {} | {} |",
                md_cell(rtitle),
                status_label(&r.props.status),
                priority_label(&r.props.priority),
                md_cell(&r.props.due_date),
                md_cell(&r.props.note)
            ));
        }
        return Ok(Some(lines.join("\n") + "\n"));
    }

    if page.meta.kind == "map" {
        let snap = db::get_graph_snapshot(conn, page_id)?;
        let mut lines = vec![format!("# {title}")];
        if snap.placements.is_empty() && snap.cards.is_empty() && snap.relations.is_empty() {
            lines.push(String::new());
            lines.push("_(peta relasi masih kosong)_".to_string());
            return Ok(Some(lines.join("\n") + "\n"));
        }
        if !snap.placements.is_empty() || !snap.cards.is_empty() {
            lines.push(String::new());
            lines.push("## Elemen & Fitur".to_string());
            for pl in &snap.placements {
                if let Some(pm) = by_id.get(pl.node_id.as_str()) {
                    let pt = if pm.title.trim().is_empty() { "Tanpa judul" } else { pm.title.trim() };
                    lines.push(format!("- **{} {}** _(Halaman)_", pm.icon, pt));
                }
            }
            for c in &snap.cards {
                let ct = if c.title.trim().is_empty() { "Tanpa judul" } else { c.title.trim() };
                let note = if c.note.trim().is_empty() {
                    String::new()
                } else {
                    format!(" — {}", c.note.trim().replace('\n', " "))
                };
                lines.push(format!("- **{} {}** _(Kartu)_{}", c.icon, ct, note));
            }
        }
        return Ok(Some(lines.join("\n") + "\n"));
    }

    let mut parts: Vec<String> = vec![format!("# {title}")];
    for b in &page.blocks {
        let indent = "  ".repeat(b.depth.clamp(0, 4) as usize);
        let text = inline_html_to_markdown(&b.content);
        match b.kind.as_str() {
            "paragraph" => {
                if !text.is_empty() {
                    parts.push(text);
                }
            }
            "h1" => parts.push(format!("# {text}")),
            "h2" => parts.push(format!("## {text}")),
            "h3" => parts.push(format!("### {text}")),
            "bulleted" => parts.push(format!("{indent}- {}", text.replace('\n', "\n  "))),
            "numbered" => parts.push(format!("{indent}1. {}", text.replace('\n', "\n   "))),
            "todo" => {
                let mark = if b.checked { "x" } else { " " };
                parts.push(format!("{indent}- [{mark}] {}", text.replace('\n', "\n  ")));
            }
            "toggle" => parts.push(format!("{indent}**▸ {text}**")),
            "callout" => parts.push(format!("> {} {}", callout_emoji(&b.meta), text.replace('\n', "\n> "))),
            "quote" => {
                let q = text
                    .split('\n')
                    .map(|l| format!("{indent}> {l}"))
                    .collect::<Vec<_>>()
                    .join("\n");
                parts.push(q);
            }
            "code" => {
                let max_ticks = b
                    .content
                    .split(|c| c != '`')
                    .map(str::len)
                    .max()
                    .unwrap_or(0);
                let fence = "`".repeat(3.max(max_ticks + 1));
                let lang = if b.lang.is_empty() || b.lang == "text" {
                    ""
                } else {
                    b.lang.as_str()
                };
                parts.push(format!("{fence}{lang}\n{}\n{fence}", b.content));
            }
            "divider" => parts.push("---".to_string()),
            "page" => {
                let rid = b.ref_id.as_deref().unwrap_or("");
                let rtitle = by_id
                    .get(rid)
                    .map(|p| p.title.trim())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("Tanpa judul");
                parts.push(format!("[📄 {rtitle}](page://{rid})"));
            }
            "table" => {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&b.content) {
                    if let Some(rows) = val.get("rows").and_then(|r| r.as_array()) {
                        if !rows.is_empty() {
                            let width = rows
                                .iter()
                                .filter_map(|r| r.as_array().map(Vec::len))
                                .max()
                                .unwrap_or(1)
                                .max(1);
                            let mut tlines = Vec::new();
                            for (ridx, row) in rows.iter().enumerate() {
                                let arr = row.as_array();
                                let cells: Vec<String> = (0..width)
                                    .map(|ci| {
                                        arr.and_then(|a| a.get(ci))
                                            .and_then(|v| v.as_str())
                                            .map(md_cell)
                                            .unwrap_or_default()
                                    })
                                    .collect();
                                tlines.push(format!("| {} |", cells.join(" | ")));
                                if ridx == 0 {
                                    tlines.push(format!(
                                        "| {} |",
                                        vec!["---"; width].join(" | ")
                                    ));
                                }
                            }
                            parts.push(tlines.join("\n"));
                        }
                    }
                }
            }
            "image" => {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&b.content) {
                    let name = val.get("name").and_then(|v| v.as_str()).unwrap_or("gambar");
                    let stored = val.get("stored").and_then(|v| v.as_str()).unwrap_or("");
                    parts.push(format!("![{name}](ennoia-image://{stored})"));
                }
            }
            "file" => {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&b.content) {
                    let name = val.get("name").and_then(|v| v.as_str()).unwrap_or("berkas");
                    let stored = val.get("stored").and_then(|v| v.as_str()).unwrap_or("");
                    parts.push(format!("📎 [{name}](ennoia-file://{stored})"));
                }
            }
            "date" => parts.push(format!("📅 {}", b.content)),
            "bookmark" => {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&b.content) {
                    if let Some(url) = val.get("url").and_then(|v| v.as_str()) {
                        let btitle = val.get("title").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).unwrap_or(url);
                        parts.push(format!("[🔖 {btitle}]({url})"));
                    }
                } else if !b.content.trim().is_empty() {
                    parts.push(b.content.trim().to_string());
                }
            }
            "equation" => {
                if !b.content.trim().is_empty() {
                    parts.push(format!("$$\n{}\n$$", b.content.trim()));
                }
            }
            _ => {}
        }
    }
    Ok(Some(parts.join("\n\n") + "\n"))
}

/// Renders a standalone Notion-style HTML web document directly in Rust.
pub fn render_page_standalone_html(conn: &Connection, page_id: &str) -> rusqlite::Result<Option<String>> {
    let Some(page) = db::get_page(conn, page_id)? else {
        return Ok(None);
    };
    let all_pages = db::list_pages(conn)?;
    let by_id: HashMap<&str, &PageMeta> = all_pages.iter().map(|p| (p.id.as_str(), p)).collect();
    let safe_title = escape_html(if page.meta.title.trim().is_empty() {
        "Tanpa judul"
    } else {
        page.meta.title.trim()
    });
    let safe_icon = escape_html(if page.meta.icon.is_empty() {
        "📄"
    } else {
        &page.meta.icon
    });

    let body = if page.meta.kind == "db" {
        let mut rows: Vec<&PageMeta> = all_pages
            .iter()
            .filter(|p| !p.trashed && p.parent_id.as_deref() == Some(page_id))
            .collect();
        rows.sort_by_key(|r| r.position);
        let trs: String = rows
            .iter()
            .map(|r| {
                let rt = if r.title.trim().is_empty() { "Tanpa judul" } else { r.title.trim() };
                format!(
                    "<tr><td><b>{}</b></td><td>{}</td><td>{}</td><td>{}</td></tr>",
                    escape_html(rt),
                    escape_html(status_label(&r.props.status)),
                    escape_html(priority_label(&r.props.priority)),
                    escape_html(&r.props.note)
                )
            })
            .collect();
        format!(
            "<table><thead><tr><th>Judul</th><th>Status</th><th>Prioritas</th><th>Catatan</th></tr></thead><tbody>{trs}</tbody></table>"
        )
    } else {
        let mut parts: Vec<String> = Vec::new();
        for b in &page.blocks {
            match b.kind.as_str() {
                "h1" => parts.push(format!("<h1>{}</h1>", b.content)),
                "h2" => parts.push(format!("<h2>{}</h2>", b.content)),
                "h3" => parts.push(format!("<h3>{}</h3>", b.content)),
                "paragraph" => parts.push(format!("<p>{}</p>", b.content)),
                "bulleted" => parts.push(format!("<ul><li>{}</li></ul>", b.content)),
                "numbered" => parts.push(format!("<ol><li>{}</li></ol>", b.content)),
                "todo" => parts.push(format!(
                    "<div class=\"todo\">{} <span>{}</span></div>",
                    if b.checked { "☑" } else { "☐" },
                    b.content
                )),
                "quote" => parts.push(format!("<blockquote>{}</blockquote>", b.content)),
                "callout" => parts.push(format!(
                    "<div class=\"callout\"><span>{}</span><div>{}</div></div>",
                    escape_html(&callout_emoji(&b.meta)),
                    b.content
                )),
                "toggle" => parts.push(format!("<p><b>▸ {}</b></p>", b.content)),
                "code" => parts.push(format!("<pre><code>{}</code></pre>", escape_html(&b.content))),
                "equation" => parts.push(format!("<div class=\"equation\">{}</div>", escape_html(&b.content))),
                "divider" => parts.push("<hr/>".to_string()),
                "date" => parts.push(format!("<p>📅 {}</p>", escape_html(&b.content))),
                "bookmark" => {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&b.content) {
                        if let Some(url) = val.get("url").and_then(|v| v.as_str()) {
                            let bt = val.get("title").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).unwrap_or(url);
                            parts.push(format!(
                                "<a class=\"bookmark\" href=\"{}\" target=\"_blank\" rel=\"noopener\"><b>{}</b><span>{}</span></a>",
                                escape_html(url),
                                escape_html(bt),
                                escape_html(url)
                            ));
                        }
                    }
                }
                "table" => {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&b.content) {
                        if let Some(rows) = val.get("rows").and_then(|v| v.as_array()) {
                            if let Some((first, rest)) = rows.split_first() {
                                let head = first
                                    .as_array()
                                    .map(|a| {
                                        a.iter()
                                            .map(|c| format!("<th>{}</th>", escape_html(c.as_str().unwrap_or(""))))
                                            .collect::<String>()
                                    })
                                    .unwrap_or_default();
                                let body_rows = rest
                                    .iter()
                                    .filter_map(|r| r.as_array())
                                    .map(|a| {
                                        let tds = a
                                            .iter()
                                            .map(|c| format!("<td>{}</td>", escape_html(c.as_str().unwrap_or(""))))
                                            .collect::<String>();
                                        format!("<tr>{tds}</tr>")
                                    })
                                    .collect::<String>();
                                parts.push(format!("<table><thead><tr>{head}</tr></thead><tbody>{body_rows}</tbody></table>"));
                            }
                        }
                    }
                }
                "page" => {
                    if let Some(rid) = b.ref_id.as_deref() {
                        if let Some(ref_p) = by_id.get(rid) {
                            let rt = if ref_p.title.trim().is_empty() { "Tanpa judul" } else { ref_p.title.trim() };
                            parts.push(format!(
                                "<div class=\"subpage\">{} {}</div>",
                                escape_html(if ref_p.icon.is_empty() { "📄" } else { &ref_p.icon }),
                                escape_html(rt)
                            ));
                        }
                    }
                }
                _ => {}
            }
        }
        parts.join("\n")
    };

    Ok(Some(format!(
        "<!doctype html>
<html lang=\"id\">
<head>
<meta charset=\"utf-8\" />
<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\" />
<title>{safe_title} — Ennoia</title>
<style>
  :root {{ color-scheme: light dark; }}
  body {{ font-family: -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif; max-width: 780px; margin: 48px auto; padding: 0 24px 64px; line-height: 1.65; color: #222; background: #fff; }}
  @media (prefers-color-scheme: dark) {{ body {{ color: #e6e6e6; background: #191919; }} .callout, pre, .bookmark, .equation {{ background: #242424 !important; border-color: #333 !important; }} th {{ background: #262626 !important; }} td, th {{ border-color: #333 !important; }} }}
  .page-icon {{ font-size: 48px; line-height: 1.1; margin-bottom: 8px; }}
  h1.title {{ font-size: 2.2rem; margin: 0 0 24px; letter-spacing: -0.02em; }}
  blockquote {{ border-left: 3px solid #888; margin: 12px 0; padding: 4px 14px; color: #666; }}
  .callout {{ display: flex; gap: 10px; padding: 12px 14px; border-radius: 8px; background: #f4f4f6; margin: 10px 0; }}
  pre {{ background: #f4f4f6; padding: 14px; border-radius: 8px; overflow-x: auto; font-size: 13px; }}
  code {{ font-family: ui-monospace, Consolas, monospace; font-size: 0.9em; }}
  table {{ width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 14px; }}
  th, td {{ border: 1px solid #e2e2e6; padding: 7px 10px; text-align: left; }}
  th {{ background: #f6f6f8; font-weight: 600; }}
  .bookmark {{ display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; border: 1px solid #ddd; border-radius: 8px; text-decoration: none; color: inherit; margin: 10px 0; }}
  .bookmark span {{ font-size: 12px; opacity: 0.7; }}
  .equation {{ font-family: Georgia, serif; font-size: 1.1rem; text-align: center; padding: 14px; border-radius: 8px; background: #f6f6f8; margin: 10px 0; }}
  .subpage {{ padding: 6px 10px; border-radius: 6px; font-weight: 500; }}
  .todo {{ margin: 4px 0; }}
  hr {{ border: none; border-top: 1px solid #ddd; margin: 18px 0; }}
  .foot {{ margin-top: 48px; font-size: 12px; opacity: 0.55; }}
</style>
</head>
<body>
  <div class=\"page-icon\">{safe_icon}</div>
  <h1 class=\"title\">{safe_title}</h1>
  {body}
  <div class=\"foot\">Diekspor dari Ennoia (Rust Native Renderer)</div>
</body>
</html>"
    )))
}

fn sanitize_filename(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            c if c.is_control() => ' ',
            other => other,
        })
        .take(72)
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').trim();
    if trimmed.is_empty() {
        "Tanpa judul".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Exports the entire non-trashed workspace directly from SQLite into a hierarchical
/// Obsidian-compatible Markdown Vault directory on disk (100% native Rust I/O).
pub fn export_workspace_vault(conn: &Connection, dest_dir: &Path) -> Result<VaultExportStats, String> {
    std::fs::create_dir_all(dest_dir).map_err(|e| e.to_string())?;
    let all = db::list_pages(conn).map_err(|e| e.to_string())?;
    let by_id: HashMap<&str, &PageMeta> = all.iter().map(|p| (p.id.as_str(), p)).collect();

    // Filter pages whose entire parent chain is non-trashed
    let is_visible = |p: &PageMeta| -> bool {
        if p.trashed {
            return false;
        }
        let mut cur = p.parent_id.as_deref();
        let mut guard = 0;
        while let Some(pid) = cur {
            guard += 1;
            if guard > 64 {
                break;
            }
            match by_id.get(pid) {
                Some(parent) if !parent.trashed => cur = parent.parent_id.as_deref(),
                Some(_) => return false,
                None => break,
            }
        }
        true
    };

    let visible: Vec<&PageMeta> = all.iter().filter(|p| is_visible(p)).collect();
    let mut children_map: HashMap<Option<&str>, Vec<&PageMeta>> = HashMap::new();
    for p in &visible {
        children_map.entry(p.parent_id.as_deref()).or_default().push(*p);
    }
    for list in children_map.values_mut() {
        list.sort_by_key(|p| p.position);
    }

    let mut stats = VaultExportStats {
        files_written: 0,
        pages_exported: 0,
        databases_exported: 0,
        maps_exported: 0,
        root_dir: dest_dir.to_string_lossy().to_string(),
    };

    fn write_subtree(
        conn: &Connection,
        parent_id: Option<&str>,
        dir: &Path,
        children_map: &HashMap<Option<&str>, Vec<&PageMeta>>,
        stats: &mut VaultExportStats,
        visited: &mut HashSet<String>,
    ) -> Result<(), String> {
        let Some(items) = children_map.get(&parent_id) else {
            return Ok(());
        };
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let mut used_names: HashSet<String> = HashSet::new();

        for page in items {
            if !visited.insert(page.id.clone()) {
                continue;
            }
            let base = sanitize_filename(&page.title);
            let mut stem = base.clone();
            let mut seq = 2;
            while !used_names.insert(stem.to_lowercase()) {
                stem = format!("{base} ({seq})");
                seq += 1;
            }

            let md = render_page_markdown(conn, &page.id)
                .map_err(|e| e.to_string())?
                .unwrap_or_else(|| format!("# {stem}\n"));
            let file_path: PathBuf = dir.join(format!("{stem}.md"));
            std::fs::write(&file_path, md).map_err(|e| e.to_string())?;

            stats.files_written += 1;
            match page.kind.as_str() {
                "db" => stats.databases_exported += 1,
                "map" => stats.maps_exported += 1,
                _ => stats.pages_exported += 1,
            }

            if children_map.contains_key(&Some(page.id.as_str())) {
                let sub_dir = dir.join(&stem);
                write_subtree(
                    conn,
                    Some(page.id.as_str()),
                    &sub_dir,
                    children_map,
                    stats,
                    visited,
                )?;
            }
        }
        Ok(())
    }

    let mut visited = HashSet::new();
    write_subtree(conn, None, dest_dir, &children_map, &mut stats, &mut visited)?;
    Ok(stats)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn markdown_roundtrips_headings_lists_code_math_and_tables() {
        let md = "# Judul Utama\n\nParagraf dengan **tebal**, *miring*, `kode`, dan $E=mc^2$.\n\n- [x] Tugas selesai\n- [ ] Tugas belum\n\n```rust\nfn main() {}\n```\n\n$$\n|\\psi\\rangle = \\alpha|0\\rangle + \\beta|1\\rangle\n$$\n\n| Kolom A | Kolom B |\n| --- | --- |\n| 1 | 2 |\n";
        let blocks = parse_markdown_to_blocks(md);
        assert!(blocks.iter().any(|b| b.kind == "h1"));
        assert!(blocks.iter().any(|b| b.kind == "todo" && b.checked));
        assert!(blocks.iter().any(|b| b.kind == "code" && b.lang == "rust"));
        assert!(blocks.iter().any(|b| b.kind == "equation"));
        assert!(blocks.iter().any(|b| b.kind == "table"));

        let p = blocks.iter().find(|b| b.kind == "paragraph").unwrap();
        let back = inline_html_to_markdown(&p.content);
        assert!(back.contains("**tebal**"));
        assert!(back.contains("$E=mc^2$"));
        assert!(back.contains("`kode`"));
    }
}
