import type {
  Block,
  BlockType,
  PageMeta,
  Relation,
  RelationDirection,
  RelationType,
} from "./api.ts";

export const MAX_DEPTH = 4;

export type CommandId = BlockType | "delete";

export interface SlashCommand {
  id: CommandId;
  label: string;
  hint: string;
  icon: string;
  keywords: string[];
}

export const SLASH_COMMANDS: SlashCommand[] = [
  { id: "paragraph", label: "Teks", hint: "Paragraf teks biasa", icon: "¶", keywords: ["teks", "text", "paragraf", "p", "biasa"] },
  { id: "h1", label: "Judul 1", hint: "Judul bagian besar", icon: "H1", keywords: ["judul", "heading", "h1", "besar"] },
  { id: "h2", label: "Judul 2", hint: "Judul bagian sedang", icon: "H2", keywords: ["judul", "heading", "h2", "sedang"] },
  { id: "h3", label: "Judul 3", hint: "Judul bagian kecil", icon: "H3", keywords: ["judul", "heading", "h3", "kecil"] },
  { id: "bulleted", label: "Daftar berpoin", hint: "Daftar dengan poin", icon: "•", keywords: ["daftar", "poin", "bullet", "list", "-"] },
  { id: "numbered", label: "Daftar bernomor", hint: "Daftar bernomor urut", icon: "1.", keywords: ["daftar", "nomor", "numbered", "list", "angka", "1."] },
  { id: "todo", label: "To-do", hint: "Daftar tugas dengan kotak centang", icon: "☑", keywords: ["todo", "tugas", "centang", "checkbox", "[]"] },
  { id: "toggle", label: "Toggle", hint: "Bagian yang bisa dibuka-tutup", icon: "▸", keywords: ["toggle", "lipat", "buka tutup", "collapsible", "accordion"] },
  { id: "callout", label: "Callout", hint: "Sorotan dengan ikon", icon: "💡", keywords: ["callout", "sorotan", "info", "catatan penting"] },
  { id: "quote", label: "Kutipan", hint: "Sorot kutipan atau kalimat penting", icon: "❝", keywords: ["kutip", "kutipan", "quote", ">"] },
  { id: "code", label: "Blok kode", hint: "Tulis kode dengan huruf monospace", icon: "</>", keywords: ["kode", "code", "program", "```"] },
  { id: "table", label: "Tabel", hint: "Tabel baris dan kolom", icon: "▦", keywords: ["tabel", "table", "grid", "kolom", "baris"] },
  { id: "image", label: "Gambar", hint: "Sematkan gambar dari komputer", icon: "🖼", keywords: ["gambar", "image", "foto", "picture"] },
  { id: "file", label: "Lampiran berkas", hint: "Sematkan dokumen atau berkas", icon: "📎", keywords: ["lampiran", "berkas", "file", "attachment", "dokumen"] },
  { id: "date", label: "Tanggal", hint: "Blok tanggal hari ini", icon: "📅", keywords: ["tanggal", "date", "hari", "kalender"] },
  { id: "bookmark", label: "Bookmark Web", hint: "Kartu tautan situs web", icon: "🔖", keywords: ["bookmark", "tautan", "link", "url", "web"] },
  { id: "equation", label: "Rumus / Persamaan", hint: "Blok rumus matematika", icon: "∑", keywords: ["rumus", "persamaan", "equation", "math", "latex"] },
  { id: "toc", label: "Daftar Isi (TOC)", hint: "Navigasi judul otomatis di halaman", icon: "📑", keywords: ["toc", "daftar isi", "outline", "navigasi", "isi"] },
  { id: "divider", label: "Pembatas", hint: "Garis pemisah antarbagian", icon: "—", keywords: ["pembatas", "garis", "divider", "pemisah", "---"] },
  { id: "page", label: "Halaman", hint: "Sematkan sub-halaman di halaman ini", icon: "📄", keywords: ["halaman", "page", "sub", "subhalaman", "subpage", "tautan"] },
  { id: "delete", label: "Hapus blok", hint: "Buang blok ini", icon: "✕", keywords: ["hapus", "delete", "buang", "remove"] },
];

export const TEXT_PLACEHOLDERS: Record<string, string> = {
  paragraph: "Tulis sesuatu, atau ketik '/' untuk perintah, '@' untuk menyebut halaman",
  h1: "Judul 1",
  h2: "Judul 2",
  h3: "Judul 3",
  bulleted: "Item daftar",
  numbered: "Item daftar",
  todo: "Tugas",
  toggle: "Toggle — klik untuk buka tutup",
  callout: "Tulis sorotan…",
  quote: "Kutipan",
  code: "Kode",
};

export const CALLOUT_EMOJIS = ["💡", "📌", "⚠️", "✅", "❓", "🔥", "📝", "🎯"];

export const CODE_LANGS: Array<{ id: string; label: string }> = [
  { id: "text", label: "Teks biasa" },
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "python", label: "Python" },
  { id: "rust", label: "Rust" },
  { id: "html", label: "HTML" },
  { id: "css", label: "CSS" },
  { id: "json", label: "JSON" },
  { id: "bash", label: "Bash / Shell" },
  { id: "sql", label: "SQL" },
  { id: "java", label: "Java" },
  { id: "cpp", label: "C / C++" },
  { id: "go", label: "Go" },
  { id: "markdown", label: "Markdown" },
];

const KNOWN_TYPES = new Set<string>([
  "paragraph",
  "h1",
  "h2",
  "h3",
  "bulleted",
  "numbered",
  "todo",
  "quote",
  "code",
  "divider",
  "page",
  "toggle",
  "callout",
  "table",
  "image",
  "file",
  "date",
  "bookmark",
  "equation",
  "toc",
]);

export function isListType(type: string): boolean {
  return type === "bulleted" || type === "numbered" || type === "todo";
}

export function isTextBlock(type: string): boolean {
  return (
    type !== "divider" &&
    type !== "page" &&
    type !== "table" &&
    type !== "image" &&
    type !== "file" &&
    type !== "date" &&
    type !== "bookmark" &&
    type !== "equation" &&
    type !== "toc"
  );
}

/** Blocks whose depth can be changed with Tab (nesting under toggles / lists). */
export function isIndentableType(type: string): boolean {
  return (
    type !== "divider" &&
    type !== "page" &&
    type !== "h1" &&
    type !== "h2" &&
    type !== "h3" &&
    type !== "code" &&
    type !== "bookmark" &&
    type !== "equation" &&
    type !== "toc"
  );
}

export function normalizeNbsp(text: string): string {
  return text.replace(/\u00a0/g, " ");
}

export function uid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "b-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SHORTCUTS: Array<[RegExp, BlockType]> = [
  [/^# $/, "h1"],
  [/^## $/, "h2"],
  [/^### $/, "h3"],
  [/^[-*] $/, "bulleted"],
  [/^1\. $/, "numbered"],
  [/^\[\s?\] $/, "todo"],
  [/^> $/, "quote"],
  [/^``` $/, "code"],
  [/^--- $/, "divider"],
  [/^\$\$ $/, "equation"],
];

/** Returns the block type a markdown prefix typed at the start of a block should turn it into. */
export function markdownShortcut(text: string): BlockType | null {
  const normalized = normalizeNbsp(text);
  for (const [pattern, type] of SHORTCUTS) {
    if (pattern.test(normalized)) return type;
  }
  return null;
}

/** Finds an open slash command like "lihat /ju" and returns the query ("ju"), or null. */
export function slashQuery(textBeforeCaret: string): string | null {
  const match = /(?:^|[\s\u00a0])\/([\p{L}\p{N}_-]*)$/u.exec(textBeforeCaret);
  return match ? match[1] : null;
}

/** Finds an open @mention query like "lihat @cat" and returns the query ("cat"), or null. */
export function mentionQuery(textBeforeCaret: string): string | null {
  const match = /(?:^|[\s\u00a0])@([\p{L}\p{N}_-]*)$/u.exec(textBeforeCaret);
  return match ? match[1] : null;
}

function commandScore(command: SlashCommand, query: string): number {
  const label = command.label.toLowerCase();
  if (label.startsWith(query)) return 0;
  if (command.keywords.some((k) => k === query)) return 1;
  if (command.keywords.some((k) => k.startsWith(query))) return 2;
  if (label.includes(query) || command.keywords.some((k) => k.includes(query))) return 3;
  return -1;
}

export function filterCommands(query: string): SlashCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.map((command, index) => ({ command, index, score: commandScore(command, q) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((entry) => entry.command);
}

/** 1-based number shown for a numbered list item, counting siblings at the same depth. */
export function numberedValue(
  blocks: Array<{ type: string; depth: number }>,
  index: number,
): number {
  const current = blocks[index];
  let value = 1;
  for (let j = index - 1; j >= 0; j--) {
    const block = blocks[j];
    if (block.depth > current.depth) continue;
    if (block.type === "numbered" && block.depth === current.depth) value++;
    else break;
  }
  return value;
}

/** Whether Tab may indent the block at index: list under list, or anything under a toggle/indented block. */
export function canIndent(blocks: Array<{ type: string; depth: number }>, index: number): boolean {
  const current = blocks[index];
  const previous = blocks[index - 1];
  if (!current || !previous) return false;
  if (!isIndentableType(current.type)) return false;
  if (current.depth >= MAX_DEPTH || current.depth > previous.depth) return false;
  if (previous.type === "toggle" || previous.depth > 0) return true;
  return isListType(current.type) && isListType(previous.type);
}

export function newBlock(type: BlockType = "paragraph"): Block {
  return {
    id: uid(),
    type,
    content: "",
    checked: false,
    depth: 0,
    refId: null,
    lang: type === "code" ? "text" : "",
    collapsed: false,
    meta: type === "callout" ? JSON.stringify({ emoji: "💡" }) : "",
  };
}

/** Cleans blocks loaded from disk: known types only, valid depths, at least one paragraph. */
export function normalizeBlocks(raw: Array<Partial<Block>>): Block[] {
  const blocks: Block[] = raw.map((b) => {
    const known = KNOWN_TYPES.has(b.type ?? "");
    const type = (known ? b.type : "paragraph") as BlockType;
    const indentable = known && isIndentableType(type);
    const depth = indentable ? Math.max(0, Math.min(MAX_DEPTH, Math.trunc(Number(b.depth) || 0))) : 0;
    return {
      id: typeof b.id === "string" && b.id ? b.id : uid(),
      type,
      content: typeof b.content === "string" ? b.content : "",
      checked: type === "todo" ? Boolean(b.checked) : false,
      depth,
      refId: typeof b.refId === "string" && b.refId ? b.refId : null,
      lang: type === "code" ? (typeof b.lang === "string" ? b.lang : "") : "",
      collapsed: type === "toggle" ? Boolean(b.collapsed) : false,
      meta: typeof b.meta === "string" ? b.meta : type === "callout" ? JSON.stringify({ emoji: "💡" }) : "",
    };
  });
  if (blocks.length === 0) blocks.push(newBlock());
  return blocks;
}

/** Ancestors of a page from the root down to (but excluding) the page itself. */
export function parentChain(pages: PageMeta[], id: string): PageMeta[] {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const chain: PageMeta[] = [];
  const seen = new Set<string>([id]);
  let cursor = byId.get(id)?.parentId ?? null;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const parent = byId.get(cursor);
    if (!parent) break;
    chain.unshift(parent);
    cursor = parent.parentId;
  }
  return chain;
}

/** True when the page and all of its ancestors are out of the trash. */
export function isPageVisible(pages: PageMeta[], page: PageMeta): boolean {
  const byId = new Map(pages.map((p) => [p.id, p]));
  let cursor: PageMeta | undefined = byId.get(page.id) ?? page;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor.trashed) return false;
    if (seen.has(cursor.id)) return false;
    seen.add(cursor.id);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return true;
}

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function basename(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "CODE", "A", "BR", "SPAN", "MARK"]);
const DROP_TAGS = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE", "NOSCRIPT", "SVG", "MATH"]);
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.,\s%]+\)|[a-z]{3,20})$/i;

function safeStyle(value: string): string {
  const keep: string[] = [];
  for (const part of value.split(";")) {
    const idx = part.indexOf(":");
    if (idx < 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if ((prop === "color" || prop === "background-color") && SAFE_COLOR.test(val)) {
      keep.push(`${prop}: ${val}`);
    }
  }
  return keep.join("; ");
}

function unwrap(child: Element): void {
  const parent = child.parentNode;
  if (!parent) return;
  while (child.firstChild) parent.insertBefore(child.firstChild, child);
  child.remove();
}

function sanitizeNode(el: Element): void {
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) continue;
    if (node.nodeType !== Node.ELEMENT_NODE) {
      node.remove();
      continue;
    }
    const child = node as Element;
    const tag = child.tagName;
    if (DROP_TAGS.has(tag)) {
      child.remove();
      continue;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      sanitizeNode(child);
      const parent = child.parentNode;
      if (!parent) continue;
      if (tag === "DIV" || tag === "P") {
        if (child.previousSibling) parent.insertBefore(el.ownerDocument.createElement("br"), child);
      }
      while (child.firstChild) parent.insertBefore(child.firstChild, child);
      child.remove();
      continue;
    }
    const rawStyle = tag === "SPAN" || tag === "MARK" ? (child.getAttribute("style") ?? "") : "";
    const rawTex = tag === "SPAN" ? (child.getAttribute("data-tex") ?? "") : "";
    for (const attr of Array.from(child.attributes)) {
      const name = attr.name.toLowerCase();
      const keep = (tag === "A" && name === "href") || (rawStyle !== "" && name === "style");
      if (!keep) child.removeAttribute(attr.name);
    }
    if (tag === "SPAN" && rawTex.trim()) {
      const tex = rawTex.trim();
      child.removeAttribute("style");
      child.setAttribute("class", "math-inline");
      child.setAttribute("data-tex", tex);
      child.textContent = tex;
      continue;
    }
    if (tag === "A") {
      const href = (child.getAttribute("href") ?? "").trim();
      const pageMatch = /^page:\/\/([A-Za-z0-9_-]+)$/.exec(href);
      if (pageMatch) {
        child.setAttribute("href", `page://${pageMatch[1]}`);
        child.setAttribute("data-page", pageMatch[1]);
      } else if (/^(https?:|mailto:)/i.test(href)) {
        child.setAttribute("href", href);
      } else {
        // Unwrap links without a safe destination so no empty anchor is kept.
        sanitizeNode(child);
        unwrap(child);
        continue;
      }
    } else if (tag === "SPAN" || tag === "MARK") {
      child.removeAttribute("style");
      const style = safeStyle(rawStyle);
      if (style) child.setAttribute("style", style);
      if (tag === "SPAN" && !style) {
        sanitizeNode(child);
        unwrap(child);
        continue;
      }
    }
    sanitizeNode(child);
  }
}

/** Keeps only safe inline formatting tags, colors, and http/https/mailto/page links. */
export function sanitizeHtml(html: string): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(`<div id="sanitize-root">${html}</div>`, "text/html");
  const root = doc.getElementById("sanitize-root");
  if (!root) return "";
  sanitizeNode(root);
  return root.innerHTML;
}

// ------------------------------------------------------------------ database rows

export type RowStatus = "belum" | "jalan" | "tertunda" | "selesai";
export type RowPriority = "tinggi" | "sedang" | "rendah";

export interface RowOption<T extends string> {
  id: T;
  label: string;
}

export const ROW_STATUSES: RowOption<RowStatus>[] = [
  { id: "belum", label: "Belum mulai" },
  { id: "jalan", label: "Dikerjakan" },
  { id: "tertunda", label: "Tertunda" },
  { id: "selesai", label: "Selesai" },
];

export const ROW_PRIORITIES: RowOption<RowPriority>[] = [
  { id: "tinggi", label: "Tinggi" },
  { id: "sedang", label: "Sedang" },
  { id: "rendah", label: "Rendah" },
];

export function normalizeStatus(value: string | null | undefined): RowStatus {
  return ROW_STATUSES.some((s) => s.id === value) ? (value as RowStatus) : "belum";
}

export function normalizePriority(value: string | null | undefined): RowPriority {
  return ROW_PRIORITIES.some((p) => p.id === value) ? (value as RowPriority) : "sedang";
}

export function statusLabel(value: string | null | undefined): string {
  const id = normalizeStatus(value);
  return ROW_STATUSES.find((s) => s.id === id)?.label ?? id;
}

export function priorityLabel(value: string | null | undefined): string {
  const id = normalizePriority(value);
  return ROW_PRIORITIES.find((p) => p.id === id)?.label ?? id;
}

export type RowSort = "default" | "title" | "status" | "priority" | "updated";

/** Orders database rows for the active table view without mutating the input. */
export function sortRows<T extends PageMeta>(rows: T[], sort: string): T[] {
  const list = [...rows];
  const titleOf = (r: T) => r.title.trim() || "Tanpa judul";
  if (sort === "title") {
    return list.sort((a, b) => titleOf(a).localeCompare(titleOf(b), "id", { sensitivity: "base" }));
  }
  if (sort === "status") {
    const order = (r: T) => ROW_STATUSES.findIndex((s) => s.id === normalizeStatus(r.props?.status));
    return list.sort((a, b) => order(a) - order(b) || a.position - b.position);
  }
  if (sort === "priority") {
    const order = (r: T) => ROW_PRIORITIES.findIndex((p) => p.id === normalizePriority(r.props?.priority));
    return list.sort((a, b) => order(a) - order(b) || a.position - b.position);
  }
  if (sort === "updated") {
    return list.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || a.position - b.position);
  }
  return list.sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
}

// ------------------------------------------------------------------ continuity models & flow layout

export const GLOBAL_MAP_SCOPE = "__global__";

export interface ModelCategoryOption {
  id: string;
  label: string;
  icon: string;
}

export const MODEL_CATEGORIES: ModelCategoryOption[] = [
  { id: "all", label: "Semua model", icon: "✦" },
  { id: "pembelajaran", label: "Pembelajaran", icon: "📚" },
  { id: "project", label: "Project & Fitur", icon: "🚀" },
  { id: "kustom", label: "Kustom", icon: "✨" },
];

export const RELATION_PALETTE: string[] = [
  "#4f46e5",
  "#2563eb",
  "#0284c7",
  "#0d9488",
  "#059669",
  "#ea580c",
  "#e11d48",
  "#7c3aed",
];

export function categoryLabel(category: string): string {
  const clean = category.trim().toLowerCase();
  const found = MODEL_CATEGORIES.find((c) => c.id === clean);
  if (found && found.id !== "all") return `${found.icon} ${found.label}`;
  if (!clean || clean === "kustom") return "✨ Kustom";
  return category.trim();
}

export function effectiveDirection(
  rel: Pick<Relation, "direction">,
  relType?: Pick<RelationType, "direction"> | null,
): RelationDirection {
  if (rel.direction === "forward" || rel.direction === "both" || rel.direction === "none") {
    return rel.direction;
  }
  if (relType?.direction === "forward" || relType?.direction === "both" || relType?.direction === "none") {
    return relType.direction;
  }
  return "forward";
}

export function directionSymbol(dir: RelationDirection): string {
  if (dir === "both") return "↔";
  if (dir === "none") return "—";
  return "→";
}

export function effectiveRelationLabel(
  rel: Pick<Relation, "label">,
  relType?: Pick<RelationType, "name"> | null,
): string {
  const custom = rel.label.trim();
  const typeName = relType?.name.trim() ?? "";
  if (custom && typeName && custom.toLowerCase() !== typeName.toLowerCase()) {
    return `${typeName} · ${custom}`;
  }
  return custom || typeName;
}

export function matchesModelFilter(
  rel: Pick<Relation, "typeId">,
  relType: Pick<RelationType, "category"> | undefined,
  filter: string,
): boolean {
  if (!filter || filter === "all") return true;
  const cat = (relType?.category ?? "kustom").trim().toLowerCase() || "kustom";
  return cat === filter.trim().toLowerCase();
}

export type FlowLayoutKind = "lr" | "tb" | "grid";

export interface FlowEdgeInput {
  source: string;
  target: string;
  direction?: RelationDirection;
}

/**
 * Computes clean, cycle-safe coordinates for nodes in a project feature map or learning continuity flow.
 * - "lr": Left-to-Right progression (prerequisites/dependencies on the left -> dependents on the right)
 * - "tb": Top-to-Bottom hierarchy / roadmap
 * - "grid": Neat multi-column grid
 */
export function computeFlowLayout(
  nodeKeys: string[],
  edges: FlowEdgeInput[],
  kind: FlowLayoutKind = "lr",
): Map<string, { x: number; y: number }> {
  const result = new Map<string, { x: number; y: number }>();
  const unique = Array.from(new Set(nodeKeys));
  if (unique.length === 0) return result;

  if (kind === "grid") {
    const cols = Math.max(1, Math.ceil(Math.sqrt(unique.length)));
    const dx = 268;
    const dy = 136;
    const totalW = (cols - 1) * dx;
    const rows = Math.ceil(unique.length / cols);
    const totalH = (rows - 1) * dy;
    unique.forEach((key, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      result.set(key, {
        x: Math.round(col * dx - totalW / 2),
        y: Math.round(row * dy - totalH / 2),
      });
    });
    return result;
  }

  const valid = new Set(unique);
  const outAdj = new Map<string, string[]>();
  const inAdj = new Map<string, string[]>();
  for (const k of unique) {
    outAdj.set(k, []);
    inAdj.set(k, []);
  }
  for (const e of edges) {
    if (e.source === e.target || !valid.has(e.source) || !valid.has(e.target)) continue;
    outAdj.get(e.source)!.push(e.target);
    inAdj.get(e.target)!.push(e.source);
  }

  // Greedy cycle-breaking order (Eades-Lin-Smyth style): sources first, sinks last.
  const remaining = new Set(unique);
  const inDeg = new Map<string, number>();
  const outDeg = new Map<string, number>();
  for (const k of unique) {
    inDeg.set(k, inAdj.get(k)!.length);
    outDeg.set(k, outAdj.get(k)!.length);
  }
  const leftOrder: string[] = [];
  const rightOrder: string[] = [];

  const removeNode = (u: string) => {
    remaining.delete(u);
    for (const v of outAdj.get(u)!) {
      if (remaining.has(v)) inDeg.set(v, (inDeg.get(v) ?? 1) - 1);
    }
    for (const v of inAdj.get(u)!) {
      if (remaining.has(v)) outDeg.set(v, (outDeg.get(v) ?? 1) - 1);
    }
  };

  while (remaining.size > 0) {
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const u of Array.from(remaining)) {
        if ((outDeg.get(u) ?? 0) === 0 && (inDeg.get(u) ?? 0) > 0) {
          rightOrder.unshift(u);
          removeNode(u);
          progressed = true;
        }
      }
      for (const u of Array.from(remaining)) {
        if ((inDeg.get(u) ?? 0) === 0) {
          leftOrder.push(u);
          removeNode(u);
          progressed = true;
        }
      }
    }
    if (remaining.size > 0) {
      let best = "";
      let bestScore = -Infinity;
      for (const u of remaining) {
        const score = (outDeg.get(u) ?? 0) - (inDeg.get(u) ?? 0);
        if (score > bestScore) {
          bestScore = score;
          best = u;
        }
      }
      leftOrder.push(best);
      removeNode(best);
    }
  }

  const topo = [...leftOrder, ...rightOrder];
  const orderIdx = new Map(topo.map((k, i) => [k, i]));

  // Longest-path layer assignment on forward DAG arcs only
  const layer = new Map<string, number>();
  for (const u of topo) {
    let rank = 0;
    for (const p of inAdj.get(u)!) {
      if ((orderIdx.get(p) ?? 0) < (orderIdx.get(u) ?? 0)) {
        rank = Math.max(rank, (layer.get(p) ?? 0) + 1);
      }
    }
    layer.set(u, rank);
  }

  const buckets = new Map<number, string[]>();
  let maxLayer = 0;
  for (const u of topo) {
    const l = layer.get(u) ?? 0;
    maxLayer = Math.max(maxLayer, l);
    if (!buckets.has(l)) buckets.set(l, []);
    buckets.get(l)!.push(u);
  }

  // Barycenter sweep to reduce edge crossings within layers
  const posInLayer = new Map<string, number>();
  for (let l = 0; l <= maxLayer; l++) {
    const list = buckets.get(l) ?? [];
    list.forEach((k, idx) => posInLayer.set(k, idx));
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let l = 1; l <= maxLayer; l++) {
      const list = buckets.get(l);
      if (!list || list.length <= 1) continue;
      list.sort((a, b) => {
        const predsA = inAdj.get(a)!.filter((p) => (layer.get(p) ?? 0) < l);
        const predsB = inAdj.get(b)!.filter((p) => (layer.get(p) ?? 0) < l);
        const baryA =
          predsA.length > 0
            ? predsA.reduce((sum, p) => sum + (posInLayer.get(p) ?? 0), 0) / predsA.length
            : (posInLayer.get(a) ?? 0);
        const baryB =
          predsB.length > 0
            ? predsB.reduce((sum, p) => sum + (posInLayer.get(p) ?? 0), 0) / predsB.length
            : (posInLayer.get(b) ?? 0);
        return baryA - baryB;
      });
      list.forEach((k, idx) => posInLayer.set(k, idx));
    }
  }

  const layerGap = kind === "lr" ? 292 : 156;
  const siblingGap = kind === "lr" ? 128 : 254;
  const centerLayerOffset = (maxLayer * layerGap) / 2;

  for (let l = 0; l <= maxLayer; l++) {
    const list = buckets.get(l) ?? [];
    const span = (list.length - 1) * siblingGap;
    list.forEach((key, idx) => {
      const primary = l * layerGap - centerLayerOffset;
      const secondary = idx * siblingGap - span / 2;
      if (kind === "lr") {
        result.set(key, { x: Math.round(primary), y: Math.round(secondary) });
      } else {
        result.set(key, { x: Math.round(secondary), y: Math.round(primary) });
      }
    });
  }
  return result;
}

// ------------------------------------------------------------------ per-project graph scoping

/** True when `candidateId` is a strict descendant (sub-page / row) inside `projectId`. */
export function isUnderProject(pages: PageMeta[], candidateId: string, projectId: string): boolean {
  if (!candidateId || !projectId || candidateId === projectId) return false;
  return parentChain(pages, candidateId).some((anc) => anc.id === projectId);
}

/** Resolves the owning project/map scope for any page (never mixes unrelated root projects). */
export function rootProjectOf(pages: PageMeta[], pageId: string): PageMeta | null {
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const target = visible.find((p) => p.id === pageId);
  if (!target) return visible.find((p) => p.parentId === null) ?? visible[0] ?? null;
  if (target.kind === "map") return target;
  const chain = parentChain(visible, target.id);
  return chain[0] ?? target;
}

/**
 * Returns the pages belonging to a single project's Graph & Mapping Canvas:
 * - For a standalone `map` board: only pages explicitly placed on that board.
 * - For a project folder/page/database (`doc` or `db`): all visible sub-pages/rows under it,
 *   plus any extra linked page explicitly placed onto its canvas, and optionally the project root itself.
 */
export function projectScopePages(
  pages: PageMeta[],
  scopePageId: string,
  placedIds: ReadonlySet<string>,
  includeRoot = false,
): PageMeta[] {
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const scopeMeta = visible.find((p) => p.id === scopePageId);
  if (!scopeMeta) return [];
  if (scopeMeta.kind === "map") {
    return visible.filter((p) => p.id !== scopePageId && placedIds.has(p.id));
  }
  return visible.filter((p) => {
    if (p.id === scopePageId) return includeRoot;
    return isUnderProject(visible, p.id, scopePageId) || placedIds.has(p.id);
  });
}

export interface ProjectScopeEntry {
  page: PageMeta;
  depth: number;
  childCount: number;
}

/** Lists selectable project/folder/database/map scopes in tree order without global mixing. */
export function listProjectScopes(pages: PageMeta[]): ProjectScopeEntry[] {
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const childrenByParent = new Map<string | null, PageMeta[]>();
  for (const p of visible) {
    const key = p.parentId ?? null;
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key)!.push(p);
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
  }

  const countDescendants = (id: string): number => {
    let total = 0;
    for (const child of childrenByParent.get(id) ?? []) {
      total += 1 + countDescendants(child.id);
    }
    return total;
  };

  const out: ProjectScopeEntry[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const p of childrenByParent.get(parentId) ?? []) {
      const childCount = countDescendants(p.id);
      const isSelectable =
        depth === 0 || p.kind === "map" || p.kind === "db" || childCount > 0;
      if (isSelectable) {
        out.push({ page: p, depth, childCount });
      }
      if (childCount > 0) {
        walk(p.id, depth + 1);
      }
    }
  };
  walk(null, 0);
  return out;
}

// ------------------------------------------------------------------ database custom columns, dates, library & outline

/** Reads custom column names stored on a database page plus any ad-hoc keys on its rows. */
export function parseDbColumns(dbMeta: Pick<PageMeta, "props">, rows: Array<Pick<PageMeta, "props">>): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string) => {
    const clean = raw.trim().slice(0, 60);
    if (!clean || clean.startsWith("__")) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  };
  const encoded = dbMeta.props?.custom?.["__columns__"];
  if (encoded) {
    try {
      const parsed = JSON.parse(encoded) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string") add(item);
        }
      }
    } catch {
      /* ignore malformed columns metadata */
    }
  }
  for (const row of rows) {
    const custom = row.props?.custom;
    if (!custom) continue;
    for (const key of Object.keys(custom)) add(key);
  }
  return result;
}

const MONTHS_SHORT_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** Formats an ISO date ("YYYY-MM-DD") into compact Indonesian format ("30 Des 2026"). */
export function formatDueDateShort(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso.trim();
  const monthIdx = Number(m[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return iso.trim();
  return `${Number(m[3])} ${MONTHS_SHORT_ID[monthIdx]} ${m[1]}`;
}

/** Formats a millisecond timestamp as a compact Indonesian relative label for Library rows. */
export function formatRelativeTimeId(ts: number, nowMs = Date.now()): string {
  if (!Number.isFinite(ts) || ts <= 0) return "";
  const diff = Math.max(0, nowMs - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Baru saja";
  if (mins < 60) return `${mins} mnt lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days} hari lalu`;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getDate()} ${MONTHS_SHORT_ID[d.getMonth()]} ${d.getFullYear()}`;
}

export interface OutlineItem {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

/** Extracts H1–H3 headings from blocks for the floating Table of Contents (Outline). */
export function extractOutline(blocks: Array<Pick<Block, "id" | "type" | "content">>): OutlineItem[] {
  const out: OutlineItem[] = [];
  for (const b of blocks) {
    if (b.type !== "h1" && b.type !== "h2" && b.type !== "h3") continue;
    const text = b.content
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    const level = b.type === "h1" ? 1 : b.type === "h2" ? 2 : 3;
    out.push({ id: b.id, level, text });
  }
  return out;
}
