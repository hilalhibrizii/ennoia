import type { Block, BlockType, PageMeta, Relation, RelationType } from "./api.ts";
import {
  directionSymbol,
  effectiveDirection,
  effectiveRelationLabel,
  escapeHtml,
  newBlock,
  priorityLabel,
  statusLabel,
  uid,
} from "./lib.ts";

const LANG_ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  "c++": "cpp",
  cc: "cpp",
  htm: "html",
  xml: "html",
  yml: "yaml",
  md: "markdown",
};

export function normalizeLang(raw: string): string {
  const lang = raw.trim().toLowerCase();
  if (!lang) return "text";
  return LANG_ALIASES[lang] ?? lang;
}

/** Converts inline markdown (bold, italic, code, links) to safe HTML. */
export function inlineMarkdown(text: string): string {
  const codes: string[] = [];
  let s = text.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    codes.push(code);
    return `\u0000${codes.length - 1}\u0000`;
  });
  const maths: string[] = [];
  s = s.replace(/\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/g, (full, tex: string) => {
    // Skip plain currency like "$100" when followed by another "$200" unless it has math chars or single variable
    if (/^\d+(?:[.,]\d+)?$/.test(tex)) return full;
    maths.push(tex);
    return `\u0001${maths.length - 1}\u0001`;
  });
  s = escapeHtml(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label: string, url: string) => {
    const page = /^page:\/\/([A-Za-z0-9_-]+)$/.exec(url);
    if (page) return `<a href="page://${page[1]}" data-page="${page[1]}">${label}</a>`;
    if (/^(https?:|mailto:)/i.test(url)) return `<a href="${url}">${label}</a>`;
    return match;
  });
  s = s.replace(/\*\*([^*\n]+)\*\*|__([^_\n]+)__/g, (_m, a: string, b: string) => `<b>${a ?? b}</b>`);
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>");
  s = s.replace(/(^|[^_\w])_([^_\n]+)_/g, "$1<i>$2</i>");
  s = s.replace(/~~([^~\n]+)~~/g, "<s>$1</s>");
  s = s.replace(/\u0001(\d+)\u0001/g, (_m, i: string) => {
    const raw = maths[Number(i)] ?? "";
    const esc = escapeHtml(raw);
    return `<span class="math-inline" data-tex="${esc}">${esc}</span>`;
  });
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => `<code>${escapeHtml(codes[Number(i)] ?? "")}</code>`);
  return s;
}

/** Renders a markdown subset to safe HTML (used for AI answers). */
export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let para: string[] = [];
  let i = 0;

  const flushPara = () => {
    if (para.length === 0) return;
    out.push(`<p>${para.map(inlineMarkdown).join("<br>")}</p>`);
    para = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    const fence = /^```([\w+#.-]*)\s*$/.exec(line);
    if (fence) {
      flushPara();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i++;
      }
      i++; // closing fence
      out.push(`<pre class="md-pre" data-lang="${escapeHtml(fence[1] ?? "")}"><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (line.trim() === "") {
      flushPara();
      i++;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      const level = heading[1].length;
      out.push(`<h${level}>${inlineMarkdown(heading[2].replace(/\s+#+\s*$/, ""))}</h${level}>`);
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushPara();
      out.push("<hr>");
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      flushPara();
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      out.push(`<blockquote>${quote.map(inlineMarkdown).join("<br>")}</blockquote>`);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      flushPara();
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        let item = lines[i].replace(/^\s*[-*+]\s+/, "");
        const task = /^\[([ xX])\]\s+(.*)$/.exec(item);
        if (task) {
          items.push(`${task[1].toLowerCase() === "x" ? "☑" : "☐"} ${inlineMarkdown(task[2])}`);
        } else {
          items.push(inlineMarkdown(item));
        }
        i++;
      }
      out.push(`<ul>${items.map((it) => `<li>${it}</li>`).join("")}</ul>`);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      flushPara();
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(inlineMarkdown(lines[i].replace(/^\s*\d+[.)]\s+/, "")));
        i++;
      }
      out.push(`<ol>${items.map((it) => `<li>${it}</li>`).join("")}</ol>`);
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flushPara();
  return out.join("");
}

function block(type: BlockType, content: string, extra: Partial<Block> = {}): Block {
  return { ...newBlock(type), content, ...extra };
}

/** Parses a markdown document into Ennoia blocks. */
export function markdownToBlocks(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  let i = 0;

  const flushPara = () => {
    if (para.length === 0) return;
    blocks.push(block("paragraph", para.map(inlineMarkdown).join("<br>")));
    para = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    const fence = /^\s*```([\w+#.-]*)\s*$/.exec(line);
    if (fence) {
      flushPara();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(block("code", code.join("\n"), { lang: normalizeLang(fence[1] ?? "text") }));
      continue;
    }
    if (/^\s*\$\$\s*$/.test(line)) {
      flushPara();
      const eqLines: string[] = [];
      i++;
      while (i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) {
        eqLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(block("equation", eqLines.join("\n").trim()));
      continue;
    }
    if (line.trim() === "") {
      flushPara();
      i++;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      const level = Math.min(3, heading[1].length);
      const type: BlockType = level === 1 ? "h1" : level === 2 ? "h2" : "h3";
      blocks.push(block(type, inlineMarkdown(heading[2].replace(/\s+#+\s*$/, ""))));
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushPara();
      blocks.push(block("divider", ""));
      i++;
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flushPara();
      const quote: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      blocks.push(block("quote", quote.map(inlineMarkdown).join("<br>")));
      continue;
    }
    if (/^\s*[-*+]\s+\[([ xX])\]\s+/.test(line) || /^\s*[-*+]\s+/.test(line)) {
      flushPara();
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]) && !/^\s*(-{3,}|\*{3,})\s*$/.test(lines[i])) {
        const raw = lines[i];
        const indent = /^\s*/.exec(raw)?.[0].replace(/\t/g, "  ").length ?? 0;
        const depth = Math.min(4, Math.floor(indent / 2));
        const body = raw.replace(/^\s*[-*+]\s+/, "");
        const task = /^\[([ xX])\]\s+(.*)$/.exec(body);
        if (task) {
          blocks.push(block("todo", inlineMarkdown(task[2]), { checked: task[1].toLowerCase() === "x", depth }));
        } else {
          blocks.push(block("bulleted", inlineMarkdown(body), { depth }));
        }
        i++;
      }
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      flushPara();
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const raw = lines[i];
        const indent = /^\s*/.exec(raw)?.[0].replace(/\t/g, "  ").length ?? 0;
        const depth = Math.min(4, Math.floor(indent / 2));
        blocks.push(block("numbered", inlineMarkdown(raw.replace(/^\s*\d+[.)]\s+/, "")), { depth }));
        i++;
      }
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flushPara();
  if (blocks.length === 0) blocks.push(newBlock());
  return blocks;
}

function nodeToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as Element;
  const inner = () => Array.from(el.childNodes).map(nodeToMarkdown).join("");
  switch (el.tagName) {
    case "SPAN": {
      const tex = el.getAttribute("data-tex");
      if (tex) return `$${tex}$`;
      return inner();
    }
    case "B":
    case "STRONG":
      return `**${inner()}**`;
    case "I":
    case "EM":
      return `*${inner()}*`;
    case "S":
    case "STRIKE":
    case "DEL":
      return `~~${inner()}~~`;
    case "CODE":
      return `\`${inner()}\``;
    case "BR":
      return "\n";
    case "A": {
      const href = el.getAttribute("href") ?? "";
      const text = inner();
      if (href.startsWith("page://")) return `[[${text}]]`;
      return href ? `[${text}](${href})` : text;
    }
    case "DIV":
    case "P":
      return `${inner()}\n`;
    default:
      return inner();
  }
}

/** Converts stored inline HTML back to markdown. */
export function htmlToMarkdown(html: string): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return Array.from(doc.body.childNodes)
    .map(nodeToMarkdown)
    .join("")
    .replace(/\u00a0/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function calloutEmoji(meta: string): string {
  try {
    const parsed = JSON.parse(meta) as { emoji?: string };
    return parsed.emoji || "💡";
  } catch {
    return "💡";
  }
}

/** Serializes a page's blocks to a markdown document. */
export function blocksToMarkdown(title: string, blocks: Block[], pages: PageMeta[] = []): string {
  const parts: string[] = [`# ${title.trim() || "Tanpa judul"}`];
  for (const b of blocks) {
    const indent = "  ".repeat(Math.max(0, Math.min(4, b.depth)));
    const text = htmlToMarkdown(b.content);
    switch (b.type) {
      case "paragraph":
        if (text) parts.push(text);
        break;
      case "h1":
        parts.push(`# ${text}`);
        break;
      case "h2":
        parts.push(`## ${text}`);
        break;
      case "h3":
        parts.push(`### ${text}`);
        break;
      case "bulleted":
        parts.push(`${indent}- ${text.replace(/\n/g, "\n  ")}`);
        break;
      case "numbered":
        parts.push(`${indent}1. ${text.replace(/\n/g, "\n   ")}`);
        break;
      case "todo":
        parts.push(`${indent}- [${b.checked ? "x" : " "}] ${text.replace(/\n/g, "\n  ")}`);
        break;
      case "toggle":
        parts.push(`${indent}**▸ ${text}**`);
        break;
      case "callout":
        parts.push(`> ${calloutEmoji(b.meta)} ${text.replace(/\n/g, "\n> ")}`);
        break;
      case "quote":
        parts.push(
          text
            .split("\n")
            .map((l) => `${indent}> ${l}`)
            .join("\n"),
        );
        break;
      case "code": {
        const runs = b.content.match(/`+/g) ?? [];
        const fence = "`".repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
        const lang = b.lang && b.lang !== "text" ? b.lang : "";
        parts.push(`${fence}${lang}\n${b.content}\n${fence}`);
        break;
      }
      case "divider":
        parts.push("---");
        break;
      case "page": {
        const ref = pages.find((p) => p.id === b.refId);
        parts.push(`[📄 ${ref?.title.trim() || "Tanpa judul"}](page://${b.refId ?? ""})`);
        break;
      }
      case "table": {
        try {
          const rows = (JSON.parse(b.content) as { rows?: string[][] }).rows ?? [];
          if (rows.length > 0) {
            const width = Math.max(...rows.map((r) => r.length), 1);
            const cell = (v: string | undefined) => (v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
            const lines: string[] = [];
            const head = Array.from({ length: width }, (_, i) => cell(rows[0][i]));
            lines.push(`| ${head.join(" | ")} |`);
            lines.push(`| ${Array.from({ length: width }, () => "---").join(" | ")} |`);
            for (const row of rows.slice(1)) {
              lines.push(`| ${Array.from({ length: width }, (_, i) => cell(row[i])).join(" | ")} |`);
            }
            parts.push(lines.join("\n"));
          }
        } catch {
          /* ignore malformed table */
        }
        break;
      }
      case "image": {
        try {
          const img = JSON.parse(b.content) as { stored?: string; name?: string };
          parts.push(`![${img.name || "gambar"}](ennoia-image://${img.stored ?? ""})`);
        } catch {
          /* ignore */
        }
        break;
      }
      case "file": {
        try {
          const f = JSON.parse(b.content) as { stored?: string; name?: string };
          parts.push(`📎 [${f.name || "berkas"}](ennoia-file://${f.stored ?? ""})`);
        } catch {
          /* ignore */
        }
        break;
      }
      case "date":
        parts.push(`📅 ${b.content}`);
        break;
      case "bookmark": {
        try {
          const bm = JSON.parse(b.content) as { url?: string; title?: string };
          if (bm.url) parts.push(`[🔖 ${bm.title || bm.url}](${bm.url})`);
        } catch {
          if (b.content.trim()) parts.push(b.content.trim());
        }
        break;
      }
      case "equation":
        if (b.content.trim()) parts.push(`$$\n${b.content.trim()}\n$$`);
        break;
      case "toc":
        break;
    }
  }
  return parts.join("\n\n") + "\n";
}

/** Builds a blank block with a fresh id for pasted/inserted markdown. */
export function withFreshIds(blocks: Block[]): Block[] {
  return blocks.map((b) => ({ ...b, id: uid() }));
}

export interface DatabaseRow {
  title: string;
  status: string;
  priority: string;
  note: string;
}

function mdCell(text: string): string {
  return text.replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();
}

/** Serializes a database page and its rows to a markdown table. */
export function databaseToMarkdown(title: string, rows: DatabaseRow[]): string {
  const head = `# ${title.trim() || "Tanpa judul"}`;
  if (rows.length === 0) return `${head}\n\n_(belum ada baris)_\n`;
  const lines = [
    head,
    "",
    "| Judul | Status | Prioritas | Catatan |",
    "| --- | --- | --- | --- |",
    ...rows.map(
      (r) =>
        `| ${mdCell(r.title.trim() || "Tanpa judul")} | ${statusLabel(r.status)} | ${priorityLabel(r.priority)} | ${mdCell(r.note)} |`,
    ),
  ];
  return lines.join("\n") + "\n";
}

export interface MapMarkdownNode {
  key: string;
  title: string;
  icon: string;
  kindLabel: string;
  status?: string;
  note?: string;
}

/** Serializes a relationship map page (nodes + continuity relationships) to clean Markdown. */
export function mapToMarkdown(
  title: string,
  nodes: MapMarkdownNode[],
  relations: Relation[],
  relationTypes: RelationType[],
): string {
  const head = `# ${title.trim() || "Peta Relasi"}`;
  if (nodes.length === 0 && relations.length === 0) {
    return `${head}\n\n_(peta relasi masih kosong)_\n`;
  }
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const typeById = new Map(relationTypes.map((t) => [t.id, t]));
  const lines: string[] = [head];

  if (nodes.length > 0) {
    lines.push("", "## Elemen & Fitur");
    for (const n of nodes) {
      const icon = n.icon.trim() ? `${n.icon.trim()} ` : "";
      const name = n.title.trim() || "Tanpa judul";
      const statusPart = n.status ? ` [${statusLabel(n.status)}]` : "";
      const notePart = n.note?.trim() ? ` — ${n.note.trim().replace(/\r?\n/g, " ")}` : "";
      lines.push(`- **${icon}${name}** _(${n.kindLabel})_${statusPart}${notePart}`);
    }
  }

  const visibleRels = relations.filter((r) => {
    const sk = `${r.sourceKind}:${r.sourceId}`;
    const tk = `${r.targetKind}:${r.targetId}`;
    return byKey.has(sk) && byKey.has(tk);
  });

  if (visibleRels.length > 0) {
    lines.push("", "## Kesinambungan & Relasi");
    for (const r of visibleRels) {
      const src = byKey.get(`${r.sourceKind}:${r.sourceId}`);
      const dst = byKey.get(`${r.targetKind}:${r.targetId}`);
      if (!src || !dst) continue;
      const rt = typeById.get(r.typeId);
      const dir = effectiveDirection(r, rt);
      const arrow = directionSymbol(dir);
      const lbl = effectiveRelationLabel(r, rt);
      const srcName = src.title.trim() || "Tanpa judul";
      const dstName = dst.title.trim() || "Tanpa judul";
      if (lbl) {
        lines.push(`- **${srcName}** ${arrow} _(${lbl})_ ${arrow} **${dstName}**`);
      } else {
        lines.push(`- **${srcName}** ${arrow} **${dstName}**`);
      }
    }
  }

  return lines.join("\n") + "\n";
}

/** Exports a page (or database) as a clean standalone Notion-style HTML web document. */
export function pageToStandaloneHtml(
  title: string,
  icon: string,
  blocks: Block[],
  pages: PageMeta[],
  dbRows?: DatabaseRow[],
): string {
  const safeTitle = escapeHtml(title.trim() || "Tanpa judul");
  const safeIcon = escapeHtml(icon || "📄");
  let body = "";
  if (dbRows) {
    body = `<table><thead><tr><th>Judul</th><th>Status</th><th>Prioritas</th><th>Catatan</th></tr></thead><tbody>${dbRows
      .map(
        (r) =>
          `<tr><td><b>${escapeHtml(r.title || "Tanpa judul")}</b></td><td>${escapeHtml(statusLabel(r.status))}</td><td>${escapeHtml(priorityLabel(r.priority))}</td><td>${escapeHtml(r.note)}</td></tr>`,
      )
      .join("")}</tbody></table>`;
  } else {
    const htmlParts: string[] = [];
    for (const b of blocks) {
      if (b.type === "h1") htmlParts.push(`<h1>${b.content}</h1>`);
      else if (b.type === "h2") htmlParts.push(`<h2>${b.content}</h2>`);
      else if (b.type === "h3") htmlParts.push(`<h3>${b.content}</h3>`);
      else if (b.type === "paragraph") htmlParts.push(`<p>${b.content}</p>`);
      else if (b.type === "bulleted") htmlParts.push(`<ul><li>${b.content}</li></ul>`);
      else if (b.type === "numbered") htmlParts.push(`<ol><li>${b.content}</li></ol>`);
      else if (b.type === "todo") htmlParts.push(`<div class="todo">${b.checked ? "☑" : "☐"} <span>${b.content}</span></div>`);
      else if (b.type === "quote") htmlParts.push(`<blockquote>${b.content}</blockquote>`);
      else if (b.type === "callout") {
        let emoji = "💡";
        try { emoji = (JSON.parse(b.meta) as { emoji?: string }).emoji || "💡"; } catch { /* ignore */ }
        htmlParts.push(`<div class="callout"><span>${escapeHtml(emoji)}</span><div>${b.content}</div></div>`);
      } else if (b.type === "toggle") htmlParts.push(`<p><b>▸ ${b.content}</b></p>`);
      else if (b.type === "code") htmlParts.push(`<pre><code>${escapeHtml(b.content)}</code></pre>`);
      else if (b.type === "equation") htmlParts.push(`<div class="equation">${escapeHtml(b.content)}</div>`);
      else if (b.type === "divider") htmlParts.push(`<hr/>`);
      else if (b.type === "date") htmlParts.push(`<p>📅 ${escapeHtml(b.content)}</p>`);
      else if (b.type === "bookmark") {
        try {
          const bm = JSON.parse(b.content) as { url?: string; title?: string; desc?: string };
          if (bm.url) {
            htmlParts.push(`<a class="bookmark" href="${escapeHtml(bm.url)}" target="_blank" rel="noopener"><b>${escapeHtml(bm.title || bm.url)}</b><span>${escapeHtml(bm.url)}</span></a>`);
          }
        } catch { /* ignore */ }
      } else if (b.type === "table") {
        try {
          const rows = (JSON.parse(b.content) as { rows?: string[][] }).rows ?? [];
          if (rows.length > 0) {
            const head = `<tr>${rows[0].map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr>`;
            const rest = rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("");
            htmlParts.push(`<table><thead>${head}</thead><tbody>${rest}</tbody></table>`);
          }
        } catch { /* ignore */ }
      } else if (b.type === "page") {
        const ref = pages.find((p) => p.id === b.refId);
        if (ref) htmlParts.push(`<div class="subpage">${escapeHtml(ref.icon || "📄")} ${escapeHtml(ref.title || "Tanpa judul")}</div>`);
      }
    }
    body = htmlParts.join("\n");
  }
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle} — Ennoia</title>
<style>
  :root { color-scheme: light dark; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 780px; margin: 48px auto; padding: 0 24px 64px; line-height: 1.65; color: #222; background: #fff; }
  @media (prefers-color-scheme: dark) { body { color: #e6e6e6; background: #191919; } .callout, pre, .bookmark, .equation { background: #242424 !important; border-color: #333 !important; } th { background: #262626 !important; } td, th { border-color: #333 !important; } }
  .page-icon { font-size: 48px; line-height: 1.1; margin-bottom: 8px; }
  h1.title { font-size: 2.2rem; margin: 0 0 24px; letter-spacing: -0.02em; }
  blockquote { border-left: 3px solid #888; margin: 12px 0; padding: 4px 14px; color: #666; }
  .callout { display: flex; gap: 10px; padding: 12px 14px; border-radius: 8px; background: #f4f4f6; margin: 10px 0; }
  pre { background: #f4f4f6; padding: 14px; border-radius: 8px; overflow-x: auto; font-size: 13px; }
  code { font-family: ui-monospace, Consolas, monospace; font-size: 0.9em; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 14px; }
  th, td { border: 1px solid #e2e2e6; padding: 7px 10px; text-align: left; }
  th { background: #f6f6f8; font-weight: 600; }
  .bookmark { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; border: 1px solid #ddd; border-radius: 8px; text-decoration: none; color: inherit; margin: 10px 0; }
  .bookmark span { font-size: 12px; opacity: 0.7; }
  .equation { font-family: Georgia, serif; font-size: 1.1rem; text-align: center; padding: 14px; border-radius: 8px; background: #f6f6f8; margin: 10px 0; }
  .subpage { padding: 6px 10px; border-radius: 6px; font-weight: 500; }
  .todo { margin: 4px 0; }
  hr { border: none; border-top: 1px solid #ddd; margin: 18px 0; }
  .foot { margin-top: 48px; font-size: 12px; opacity: 0.55; }
</style>
</head>
<body>
  <div class="page-icon">${safeIcon}</div>
  <h1 class="title">${safeTitle}</h1>
  ${body}
  <div class="foot">Diekspor dari Ennoia</div>
</body>
</html>`;
}
