use crate::db::{PageMeta, SearchHit};
use rusqlite::{params, Connection};
use std::collections::{HashMap, HashSet};

/// Schema v7: Full-Text Search (FTS5) indexes over page titles and block plain text,
/// maintained automatically via SQLite triggers for sub-millisecond BM25 prefix queries.
pub const SCHEMA_FTS5: &str = "
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(
  page_id UNINDEXED,
  title,
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE VIRTUAL TABLE IF NOT EXISTS blocks_fts USING fts5(
  block_id UNINDEXED,
  page_id UNINDEXED,
  plain,
  tokenize = 'unicode61 remove_diacritics 2'
);

DROP TRIGGER IF EXISTS trg_pages_fts_ai;
CREATE TRIGGER trg_pages_fts_ai AFTER INSERT ON pages BEGIN
  INSERT INTO pages_fts(page_id, title) VALUES (new.id, new.title);
END;

DROP TRIGGER IF EXISTS trg_pages_fts_au;
CREATE TRIGGER trg_pages_fts_au AFTER UPDATE OF title ON pages BEGIN
  DELETE FROM pages_fts WHERE page_id = old.id;
  INSERT INTO pages_fts(page_id, title) VALUES (new.id, new.title);
END;

DROP TRIGGER IF EXISTS trg_pages_fts_ad;
CREATE TRIGGER trg_pages_fts_ad AFTER DELETE ON pages BEGIN
  DELETE FROM pages_fts WHERE page_id = old.id;
  DELETE FROM blocks_fts WHERE page_id = old.id;
END;

DROP TRIGGER IF EXISTS trg_blocks_fts_ai;
CREATE TRIGGER trg_blocks_fts_ai AFTER INSERT ON blocks WHEN new.plain != '' BEGIN
  INSERT INTO blocks_fts(block_id, page_id, plain) VALUES (new.id, new.page_id, new.plain);
END;

DROP TRIGGER IF EXISTS trg_blocks_fts_au;
CREATE TRIGGER trg_blocks_fts_au AFTER UPDATE OF plain, page_id ON blocks BEGIN
  DELETE FROM blocks_fts WHERE block_id = old.id;
  INSERT INTO blocks_fts(block_id, page_id, plain)
    SELECT new.id, new.page_id, new.plain WHERE new.plain != '';
END;

DROP TRIGGER IF EXISTS trg_blocks_fts_ad;
CREATE TRIGGER trg_blocks_fts_ad AFTER DELETE ON blocks BEGIN
  DELETE FROM blocks_fts WHERE block_id = old.id;
END;
";

/// Rebuilds the FTS5 tables from existing `pages` and `blocks` rows.
pub fn rebuild_fts_index(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "DELETE FROM pages_fts;
         DELETE FROM blocks_fts;
         INSERT INTO pages_fts(page_id, title) SELECT id, title FROM pages;
         INSERT INTO blocks_fts(block_id, page_id, plain) SELECT id, page_id, plain FROM blocks WHERE plain != '';",
    )
}

/// Converts an arbitrary user query string into a safe FTS5 prefix-AND expression.
/// Example: `"quantum dirac"` -> `"\"quantum\"* AND \"dirac\"*"`
pub fn build_fts_query(raw: &str) -> Option<String> {
    let tokens: Vec<String> = raw
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .take(12)
        .map(|t| format!("\"{}\"*", t.to_lowercase()))
        .collect();
    if tokens.is_empty() {
        None
    } else {
        Some(tokens.join(" AND "))
    }
}

/// Extracts a clean window around the first case-insensitive match of `needle` (UTF-8 char safe).
pub fn extract_snippet(text: &str, needle: &str, radius_chars: usize) -> String {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let lower_text: Vec<char> = trimmed.to_lowercase().chars().collect();
    let orig_chars: Vec<char> = trimmed.chars().collect();
    let first_token = needle
        .split(|c: char| !c.is_alphanumeric())
        .find(|s| !s.is_empty())
        .unwrap_or(needle)
        .to_lowercase();
    let needle_chars: Vec<char> = first_token.chars().collect();

    if orig_chars.len() != lower_text.len() || needle_chars.is_empty() {
        return orig_chars.into_iter().take(radius_chars * 2).collect();
    }

    let pos = lower_text
        .windows(needle_chars.len())
        .position(|w| w == needle_chars.as_slice());

    let Some(idx) = pos else {
        let mut s: String = orig_chars.iter().take(radius_chars * 2).collect();
        if orig_chars.len() > radius_chars * 2 {
            s.push('…');
        }
        return s;
    };

    let start = idx.saturating_sub(radius_chars);
    let end = (idx + needle_chars.len() + radius_chars).min(orig_chars.len());
    let mut out = String::new();
    if start > 0 {
        out.push('…');
    }
    let slice: String = orig_chars[start..end].iter().collect();
    out.push_str(slice.trim());
    if end < orig_chars.len() {
        out.push('…');
    }
    out
}

/// High-speed hybrid FTS5 BM25 + exact substring search over visible pages and blocks.
///
/// 1. Queries `pages_fts` and `blocks_fts` ranked by BM25 score for instant prefix/word matching.
/// 2. Supplements with exact substring fallback (e.g. mid-word matches like `"irac"` inside `"Dirac"`)
///    so user expectations from substring search remain 100% preserved.
pub fn search_workspace(
    conn: &Connection,
    visible: Vec<PageMeta>,
    query: &str,
    limit: usize,
) -> rusqlite::Result<Vec<SearchHit>> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let q_lower = q.to_lowercase();
    let by_id: HashMap<String, PageMeta> = visible.into_iter().map(|p| (p.id.clone(), p)).collect();
    if by_id.is_empty() {
        return Ok(Vec::new());
    }

    let mut seen: HashSet<String> = HashSet::new();
    let mut title_hits: Vec<SearchHit> = Vec::new();
    let mut body_hits: Vec<SearchHit> = Vec::new();

    if let Some(fts_expr) = build_fts_query(q) {
        // 1a. FTS5 BM25 ranked title matches
        if let Ok(mut stmt) = conn.prepare(
            "SELECT page_id FROM pages_fts WHERE pages_fts MATCH ?1 ORDER BY bm25(pages_fts) ASC LIMIT ?2",
        ) {
            if let Ok(rows) = stmt.query_map(params![&fts_expr, (limit * 2) as i64], |r| r.get::<_, String>(0)) {
                for pid in rows.flatten() {
                    if seen.contains(&pid) {
                        continue;
                    }
                    if let Some(meta) = by_id.get(&pid) {
                        seen.insert(pid);
                        title_hits.push(SearchHit {
                            page: meta.clone(),
                            snippet: String::new(),
                            in_title: true,
                        });
                    }
                }
            }
        }

        // 1b. FTS5 BM25 ranked block content matches
        if let Ok(mut stmt) = conn.prepare(
            "SELECT page_id, plain FROM blocks_fts WHERE blocks_fts MATCH ?1 ORDER BY bm25(blocks_fts) ASC LIMIT ?2",
        ) {
            if let Ok(rows) = stmt.query_map(params![&fts_expr, (limit * 4) as i64], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            }) {
                for (pid, plain) in rows.flatten() {
                    if seen.contains(&pid) {
                        continue;
                    }
                    if let Some(meta) = by_id.get(&pid) {
                        seen.insert(pid);
                        body_hits.push(SearchHit {
                            page: meta.clone(),
                            snippet: extract_snippet(&plain, &q_lower, 48),
                            in_title: false,
                        });
                    }
                }
            }
        }
    }

    // 2. Substring fallback for mid-word / punctuation queries not matched by FTS token prefixes
    if title_hits.len() + body_hits.len() < limit {
        let mut ordered_pages: Vec<&PageMeta> = by_id.values().collect();
        ordered_pages.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));

        for meta in &ordered_pages {
            if seen.contains(&meta.id) {
                continue;
            }
            if meta.title.to_lowercase().contains(&q_lower) {
                seen.insert(meta.id.clone());
                title_hits.push(SearchHit {
                    page: (*meta).clone(),
                    snippet: String::new(),
                    in_title: true,
                });
                if title_hits.len() + body_hits.len() >= limit {
                    break;
                }
            }
        }

        if title_hits.len() + body_hits.len() < limit {
            let pattern = format!("%{}%", q_lower.replace('%', "\\%").replace('_', "\\_"));
            let mut stmt = conn.prepare(
                "SELECT page_id, plain FROM blocks
                 WHERE plain != '' AND lower(plain) LIKE ?1 ESCAPE '\\'
                 ORDER BY position ASC LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![pattern, (limit * 3) as i64], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            })?;
            for row in rows.flatten() {
                let (pid, plain) = row;
                if seen.contains(&pid) {
                    continue;
                }
                if let Some(meta) = by_id.get(&pid) {
                    seen.insert(pid);
                    body_hits.push(SearchHit {
                        page: meta.clone(),
                        snippet: extract_snippet(&plain, &q_lower, 48),
                        in_title: false,
                    });
                    if title_hits.len() + body_hits.len() >= limit {
                        break;
                    }
                }
            }
        }
    }

    title_hits.extend(body_hits);
    title_hits.truncate(limit);
    Ok(title_hits)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fts_query_builder_handles_unicode_and_punctuation() {
        assert_eq!(
            build_fts_query("Quantum: Dirac & Bra-Ket!"),
            Some("\"quantum\"* AND \"dirac\"* AND \"bra\"* AND \"ket\"*".to_string())
        );
        assert_eq!(build_fts_query("   ---   "), None);
    }

    #[test]
    fn snippet_extractor_is_utf8_safe() {
        let txt = "Persamaan keadaan superposisi α|0⟩ + β|1⟩ memiliki probabilitas total satu.";
        let snip = extract_snippet(txt, "superposisi", 14);
        assert!(snip.to_lowercase().contains("superposisi"));
    }
}
