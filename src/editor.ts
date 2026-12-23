import katex from "katex";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import cpp from "highlight.js/lib/languages/cpp";
import css from "highlight.js/lib/languages/css";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import type { Block, BlockType, Page, PageMeta } from "./api.ts";
import {
  CALLOUT_EMOJIS,
  CODE_LANGS,
  TEXT_PLACEHOLDERS,
  type CommandId,
  type SlashCommand,
  basename,
  canIndent,
  escapeHtml,
  filterCommands,
  formatBytes,
  isIndentableType,
  isListType,
  isPageVisible,
  isTextBlock,
  markdownShortcut,
  mentionQuery,
  newBlock as makeBlock,
  normalizeBlocks,
  normalizeNbsp,
  numberedValue,
  sanitizeHtml,
  slashQuery,
  uid,
} from "./lib.ts";
import { markdownToBlocks, withFreshIds } from "./markdown.ts";

hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("python", python);
hljs.registerLanguage("rust", rust);
hljs.registerLanguage("html", xml);
hljs.registerLanguage("css", css);
hljs.registerLanguage("json", json);
hljs.registerLanguage("bash", bash);
hljs.registerLanguage("sql", sql);
hljs.registerLanguage("java", java);
hljs.registerLanguage("cpp", cpp);
hljs.registerLanguage("go", go);
hljs.registerLanguage("markdown", markdown);

export interface PickedImage {
  stored: string;
  name: string;
}

export interface PickedFile {
  stored: string;
  name: string;
  size: number;
}

export interface EditorHost {
  getPages(): PageMeta[];
  openPage(id: string): void;
  createSubpage(parentId: string): Promise<Page>;
  openExternal(url: string): void;
  onChange(): void;
  onError(message: string): void;
  onFindChange(count: number, index: number): void;
  pickImage(): Promise<PickedImage | null>;
  pickFile(): Promise<PickedFile | null>;
  saveImageFile(file: File): Promise<PickedImage | null>;
  saveDroppedFile(file: File): Promise<PickedFile | null>;
  imageSrc(stored: string): Promise<string>;
  openFile(stored: string): void;
  copyText(text: string): Promise<boolean> | boolean;
  /** Optional hook to render a child database (`kind === "db"`) live inline inside a page. */
  renderInlineDb?(dbPage: PageMeta, container: HTMLElement): void;
  /** Optional hook to read selected text aloud (Voice English). */
  onSpeak?(text: string): void;
}

type CaretPlace = "start" | "end";

interface SlashState {
  open: boolean;
  blockId: string | null;
  query: string;
  items: SlashCommand[];
  active: number;
}

interface MentionState {
  open: boolean;
  blockId: string | null;
  query: string;
  items: PageMeta[];
  active: number;
}

interface FindMatch {
  blockId: string;
  start: number;
  end: number;
}

const BLOCK_MENU_ITEMS: Array<{ action: string; label: string }> = [
  { action: "insert-below", label: "Sisipkan blok di bawah" },
  { action: "duplicate", label: "Duplikat" },
  { action: "copy", label: "Salin blok" },
  { action: "paste", label: "Tempel di bawah" },
  { action: "move-up", label: "Pindah ke atas" },
  { action: "move-down", label: "Pindah ke bawah" },
  { action: "delete", label: "Hapus" },
];

const TURN_INTO: Array<{ type: BlockType; label: string }> = [
  { type: "paragraph", label: "¶ Teks" },
  { type: "h1", label: "H1 Judul 1" },
  { type: "h2", label: "H2 Judul 2" },
  { type: "h3", label: "H3 Judul 3" },
  { type: "bulleted", label: "• Daftar poin" },
  { type: "numbered", label: "1. Daftar nomor" },
  { type: "todo", label: "☑ To-do" },
  { type: "toggle", label: "▸ Toggle" },
  { type: "callout", label: "💡 Callout" },
  { type: "quote", label: "❝ Kutipan" },
  { type: "code", label: "</> Kode" },
];

const CLIPBOARD_KEY = "ennoia.clipBlocks";
const TEXT_TYPES = new Set<string>(["paragraph", "h1", "h2", "h3", "bulleted", "numbered", "todo", "quote", "toggle", "callout"]);

function elementOf(node: Node): HTMLElement | null {
  return node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
}

function textElOf(node: Node): HTMLElement | null {
  return (elementOf(node)?.closest(".block-text") as HTMLElement | null) ?? null;
}

function caretRange(): Range | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  return sel.getRangeAt(0);
}

function caretAtStart(el: HTMLElement): boolean {
  const sel = window.getSelection();
  const range = caretRange();
  if (!sel || !sel.isCollapsed || !range) return false;
  const before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  return normalizeNbsp(before.toString()).length === 0;
}

function caretAtEnd(el: HTMLElement): boolean {
  const sel = window.getSelection();
  const range = caretRange();
  if (!sel || !sel.isCollapsed || !range) return false;
  const after = document.createRange();
  after.selectNodeContents(el);
  after.setStart(range.endContainer, range.endOffset);
  return normalizeNbsp(after.toString()).length === 0;
}

function insertTextAtCaret(text: string): void {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

// Zero-width sentinel that keeps Chromium from placing typed text before a trailing newline in <pre>.
const ZWSP = "\u200b";

function readCode(el: HTMLElement): string {
  return normalizeNbsp(el.textContent ?? "").split(ZWSP).join("").replace(/\r\n?/g, "\n");
}

function isEmptyText(el: HTMLElement): boolean {
  return normalizeNbsp(el.textContent ?? "").trim() === "";
}

function textOffsetAtCaret(el: HTMLElement): number {
  const range = caretRange();
  if (!range) return 0;
  const before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  return before.toString().length;
}

/** Range covering characters [start, end) of the block's plain text. */
function rangeFromTextOffsets(el: HTMLElement, start: number, end: number): Range {
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let pos = 0;
  let started = false;
  let ended = false;
  let node = walker.nextNode();
  while (node) {
    const len = node.textContent?.length ?? 0;
    if (!started && start <= pos + len) {
      range.setStart(node, Math.max(0, start - pos));
      started = true;
    }
    if (started && end <= pos + len) {
      range.setEnd(node, Math.max(0, end - pos));
      ended = true;
      break;
    }
    pos += len;
    node = walker.nextNode();
  }
  if (!started) {
    range.selectNodeContents(el);
    range.collapse(false);
  } else if (!ended) {
    range.collapse(false);
  }
  return range;
}

function setCaret(range: Range): void {
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  sel.addRange(range);
}

function prefixEl(text: string, className: string): HTMLElement {
  const span = document.createElement("span");
  span.className = `block-prefix ${className}`;
  span.setAttribute("aria-hidden", "true");
  span.textContent = text;
  return span;
}

function renderKatexHtml(tex: string, displayMode: boolean): string {
  const clean = tex.trim();
  if (!clean) return "";
  try {
    return katex.renderToString(clean, { displayMode, throwOnError: false, strict: false });
  } catch {
    return `<code>${escapeHtml(clean)}</code>`;
  }
}

function renderCellMathHtml(raw: string): string {
  if (!raw.includes("$")) return escapeHtml(raw);
  return raw.replace(/\$\$([^$\n]+)\$\$|\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/g, (_full, dTex: string | undefined, iTex: string | undefined) => {
    const tex = (dTex ?? iTex ?? "").trim();
    if (!tex) return _full;
    return `<span class="tbl-math">${renderKatexHtml(tex, false)}</span>`;
  });
}

function hydrateMathIn(root: HTMLElement): void {
  for (const span of Array.from(root.querySelectorAll<HTMLElement>("span.math-inline[data-tex]"))) {
    const tex = span.getAttribute("data-tex") ?? "";
    span.contentEditable = "false";
    span.title = "Klik untuk ubah rumus LaTeX";
    span.innerHTML = renderKatexHtml(tex, false) || escapeHtml(tex);
  }
}

function parseJson<T>(raw: string): T | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as T) : null;
  } catch {
    return null;
  }
}

interface ImageData {
  stored?: string;
  name?: string;
}

interface FileData {
  stored?: string;
  name?: string;
  size?: number;
}

function tableRows(content: string): string[][] {
  const parsed = parseJson<{ rows?: unknown }>(content);
  if (parsed && Array.isArray(parsed.rows)) {
    const rows = parsed.rows
      .filter((r): r is unknown[] => Array.isArray(r))
      .map((r) => r.map((c) => String(c ?? "")));
    if (rows.length > 0) {
      const width = Math.max(1, ...rows.map((r) => r.length));
      for (const row of rows) while (row.length < width) row.push("");
      return rows;
    }
  }
  return [
    ["", "", ""],
    ["", "", ""],
  ];
}

const BLOCK_BG_COLORS: Array<{ id: string; label: string; dot: string }> = [
  { id: "", label: "Default", dot: "transparent" },
  { id: "gray", label: "Abu", dot: "#9ca3af" },
  { id: "brown", label: "Cokelat", dot: "#a16207" },
  { id: "orange", label: "Oranye", dot: "#ea580c" },
  { id: "yellow", label: "Kuning", dot: "#eab308" },
  { id: "green", label: "Hijau", dot: "#16a34a" },
  { id: "blue", label: "Biru", dot: "#2563eb" },
  { id: "purple", label: "Ungu", dot: "#9333ea" },
  { id: "pink", label: "Merah muda", dot: "#db2777" },
  { id: "red", label: "Merah", dot: "#dc2626" },
];

function blockMetaObj(raw: string): Record<string, unknown> {
  return parseJson<Record<string, unknown>>(raw) ?? {};
}

function calloutEmoji(meta: string): string {
  return parseJson<{ emoji?: string }>(meta)?.emoji || "💡";
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatDateId(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  try {
    return new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  } catch {
    return iso;
  }
}

function htmlToPlain(html: string): string {
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, "\n"), "text/html");
  return doc.body.textContent ?? "";
}

export class Editor {
  blocks: Block[] = [];
  private pageId: string | null = null;
  private readonly host: EditorHost;
  private readonly blocksEl: HTMLElement;

  private readonly slashEl: HTMLElement;
  private slash: SlashState = { open: false, blockId: null, query: "", items: [], active: 0 };
  private readonly mentionEl: HTMLElement;
  private mention: MentionState = { open: false, blockId: null, query: "", items: [], active: 0 };

  private readonly menuEl: HTMLElement;
  private menuBlockId: string | null = null;
  private selected = new Set<string>();
  private selectionAnchor: string | null = null;

  private readonly barEl: HTMLElement;
  private activeTextEl: HTMLElement | null = null;
  private savedRange: Range | null = null;
  private keepBar = false;
  private barTimer: number | null = null;

  private readonly mathPopEl: HTMLElement;
  private editingEquationId: string | null = null;
  private editingMathSpan: HTMLElement | null = null;
  private mathInsertRange: Range | null = null;
  private mathInsertBlockEl: HTMLElement | null = null;

  private readOnly = false;
  private focusedCodeId: string | null = null;

  private undoStack: Block[][] = [];
  private redoStack: Block[][] = [];
  private typingTimer: number | null = null;

  private findQuery = "";
  private findMatches: FindMatch[] = [];
  private findIndex = 0;
  private findTimer: number | null = null;

  private dragIds: string[] = [];
  private dropTarget: { id: string | null; where: "before" | "after" | "end" } | null = null;

  constructor(blocksEl: HTMLElement, host: EditorHost) {
    this.blocksEl = blocksEl;
    this.host = host;

    this.slashEl = document.createElement("div");
    this.slashEl.className = "popover slash-menu";
    this.slashEl.hidden = true;
    document.body.appendChild(this.slashEl);

    this.mentionEl = document.createElement("div");
    this.mentionEl.className = "popover slash-menu mention-menu";
    this.mentionEl.hidden = true;
    document.body.appendChild(this.mentionEl);

    this.menuEl = document.createElement("div");
    this.menuEl.className = "popover block-menu";
    this.menuEl.hidden = true;
    document.body.appendChild(this.menuEl);

    this.barEl = document.createElement("div");
    this.barEl.className = "format-bar";
    this.barEl.hidden = true;
    this.barEl.innerHTML = `
      <button type="button" class="fb-btn" data-fmt="bold" title="Tebal (Ctrl+B)"><b>B</b></button>
      <button type="button" class="fb-btn" data-fmt="italic" title="Miring (Ctrl+I)"><i>I</i></button>
      <button type="button" class="fb-btn" data-fmt="underline" title="Garis bawah (Ctrl+U)"><u>U</u></button>
      <button type="button" class="fb-btn" data-fmt="strikeThrough" title="Coret"><s>S</s></button>
      <button type="button" class="fb-btn" data-fmt="code" title="Kode inline"><span class="fb-code">&lt;/&gt;</span></button>
      <button type="button" class="fb-btn" data-fmt="math" title="Persamaan inline LaTeX (Ctrl+Shift+E)"><span class="fb-math">√x</span></button>
      <button type="button" class="fb-btn" data-fmt="hiliteColor" title="Sorot kuning">🖍</button>
      <input type="color" class="fb-color" data-fmt="foreColor" value="#e11d48" title="Warna teks" aria-label="Warna teks" />
      <button type="button" class="fb-btn" data-fmt="link" title="Tautan (Ctrl+K)">🔗</button>
      <button type="button" class="fb-btn" data-fmt="speak" title="Bacakan teks terpilih (Voice English)">🔊</button>
      <div class="fb-link" hidden>
        <input type="text" class="fb-link-input" placeholder="Tempel tautan, lalu Enter" spellcheck="false" />
      </div>`;
    document.body.appendChild(this.barEl);

    this.mathPopEl = document.createElement("div");
    this.mathPopEl.className = "popover math-pop";
    this.mathPopEl.hidden = true;
    this.mathPopEl.innerHTML = `
      <div class="mp-preview"></div>
      <div class="mp-row">
        <input type="text" class="mp-input" placeholder="Tulis rumus LaTeX (mis. \\sqrt{ab} = \\sqrt{a}\\sqrt{b} atau i^2 = -1)" spellcheck="false" autocomplete="off" />
        <button type="button" class="mp-done" data-mp="done">Selesai ↵</button>
        <button type="button" class="mp-del" data-mp="del" title="Hapus persamaan">🗑</button>
      </div>
      <div class="mp-hint">Gunakan sintaks LaTeX: <code>\\frac{a}{b}</code>, <code>\\sqrt{x}</code>, <code>x^2</code>, <code>\\alpha</code>, <code>\\Rightarrow</code></div>`;
    document.body.appendChild(this.mathPopEl);
    this.wireMathPop();

    blocksEl.addEventListener("input", (e) => this.onInput(e));
    blocksEl.addEventListener("keydown", (e) => this.onKeyDown(e));
    blocksEl.addEventListener("click", (e) => this.onClick(e));
    blocksEl.addEventListener("paste", (e) => this.onPaste(e));
    blocksEl.addEventListener("mousedown", (e) => this.onBlocksMouseDown(e));
    blocksEl.addEventListener("change", (e) => this.onChangeEvent(e));
    blocksEl.addEventListener("mouseup", () => this.scheduleBar());
    blocksEl.addEventListener("keyup", () => this.scheduleBar());
    blocksEl.addEventListener("focusin", (e) => this.onFocusIn(e));
    blocksEl.addEventListener("focusout", (e) => this.onFocusOut(e));
    blocksEl.addEventListener("dragstart", (e) => this.onDragStart(e));
    blocksEl.addEventListener("dragover", (e) => this.onDragOver(e));
    blocksEl.addEventListener("dragleave", (e) => this.onDragLeave(e));
    blocksEl.addEventListener("drop", (e) => this.onDrop(e));
    blocksEl.addEventListener("dragend", () => this.clearDragState());

    document.addEventListener("selectionchange", () => {
      if (!this.keepBar) this.scheduleBar();
      if (this.slash.open || this.mention.open) this.schedulePopoverCheck();
    });
    document.addEventListener("mousedown", (e) => this.onDocMouseDown(e));
    document.addEventListener("keydown", (e) => this.onDocKeyDown(e));
    this.wireSlash();
    this.wireMention();
    this.wireMenu();
    this.wireBar();
  }

  // ---------------------------------------------------------------- loading

  load(page: Page): void {
    this.closeSlash();
    this.closeMention();
    this.closeMenu();
    this.hideBar();
    this.clearFind();
    this.clearTypingTimer();
    this.undoStack = [];
    this.redoStack = [];
    this.selected.clear();
    this.selectionAnchor = null;
    this.focusedCodeId = null;
    this.clearDragState();
    this.pageId = page.id;
    this.blocks = normalizeBlocks(page.blocks);
    this.render();
  }

  clear(): void {
    this.pageId = null;
    this.blocks = [];
    this.closeSlash();
    this.closeMention();
    this.closeMenu();
    this.hideBar();
    this.clearFind();
    this.clearTypingTimer();
    this.undoStack = [];
    this.redoStack = [];
    this.selected.clear();
    this.focusedCodeId = null;
    this.blocksEl.replaceChildren();
  }

  setReadOnly(on: boolean): void {
    if (this.readOnly === on) return;
    this.readOnly = on;
    this.closeSlash();
    this.closeMention();
    this.closeMenu();
    this.hideBar();
    this.selected.clear();
    if (on) this.focusedCodeId = null;
    this.blocksEl.classList.toggle("readonly", on);
    this.render();
  }

  focusFirst(): void {
    if (this.blocks.length) this.focusBlock(this.blocks[0].id, "start");
  }

  /** Focuses a trailing empty paragraph, or appends one first (click on empty space below blocks). */
  addParagraphAtEnd(): void {
    if (this.readOnly) return;
    const last = this.blocks[this.blocks.length - 1];
    if (last && last.type === "paragraph") {
      const el = this.textEl(last.id);
      if (el && isEmptyText(el)) {
        this.focusBlock(last.id, "start");
        return;
      }
    }
    this.beginStructural();
    const paragraph = makeBlock("paragraph");
    this.blocks.push(paragraph);
    this.render();
    this.focusAtEnd(paragraph.id);
    this.host.onChange();
  }

  /** Appends blocks (e.g. an AI answer) to the page; replaces a trailing empty paragraph. */
  appendBlocks(newBlocks: Block[]): boolean {
    if (this.readOnly || !this.pageId) return false;
    const prepared = normalizeBlocks(withFreshIds(newBlocks));
    this.beginStructural();
    const last = this.blocks[this.blocks.length - 1];
    if (last && last.type === "paragraph" && last.content.trim() === "" && !last.checked) this.blocks.pop();
    this.blocks.push(...prepared);
    if (this.blocks.length === 0) this.blocks.push(makeBlock("paragraph"));
    this.render();
    this.host.onChange();
    return true;
  }

  wordCount(): number {
    let words = 0;
    for (const b of this.blocks) {
      const text = this.blockPlainText(b);
      if (!text) continue;
      const matches = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
      if (matches) words += matches.length;
    }
    return words;
  }

  // ---------------------------------------------------------------- history

  /** Refreshes any live inline databases embedded inside this editor without re-rendering text blocks. */
  refreshInlineDatabases(): void {
    if (!this.host.renderInlineDb) return;
    const allPages = this.host.getPages();
    for (const box of Array.from(this.blocksEl.querySelectorAll<HTMLElement>("[data-inline-db]"))) {
      const dbId = box.dataset.inlineDb;
      const dbPage = allPages.find((p) => p.id === dbId);
      if (dbPage && dbPage.kind === "db" && !dbPage.trashed) {
        this.host.renderInlineDb(dbPage, box);
      }
    }
  }

  private clone(): Block[] {
    return this.blocks.map((b) => ({ ...b }));
  }

  private clearTypingTimer(): void {
    if (this.typingTimer !== null) {
      clearTimeout(this.typingTimer);
      this.typingTimer = null;
    }
  }

  /** Pushes the current state onto the undo stack right before a structural mutation. */
  private beginStructural(): void {
    if (this.readOnly) return;
    this.clearTypingTimer();
    this.undoStack.push(this.clone());
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Remembers the state before a typing burst (coalesces edits within 600 ms). */
  private beforeTypingHistory(): void {
    if (this.readOnly) return;
    if (this.typingTimer === null) {
      this.undoStack.push(this.clone());
      if (this.undoStack.length > 100) this.undoStack.shift();
      this.redoStack = [];
    } else {
      clearTimeout(this.typingTimer);
    }
    this.typingTimer = window.setTimeout(() => {
      this.typingTimer = null;
    }, 600);
  }

  undo(): void {
    if (this.readOnly) return;
    this.clearTypingTimer();
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.clone());
    this.blocks = prev;
    this.afterHistoryRestore();
  }

  redo(): void {
    if (this.readOnly) return;
    this.clearTypingTimer();
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.clone());
    this.blocks = next;
    this.afterHistoryRestore();
  }

  private afterHistoryRestore(): void {
    this.selected.clear();
    this.selectionAnchor = null;
    this.focusedCodeId = null;
    this.closeMenu();
    this.closeSlash();
    this.closeMention();
    this.render();
    this.host.onChange();
  }

  // ---------------------------------------------------------------- lookup

  private byId(id: string | undefined): Block | undefined {
    return id ? this.blocks.find((b) => b.id === id) : undefined;
  }

  private indexOf(id: string): number {
    return this.blocks.findIndex((b) => b.id === id);
  }

  private blockEl(id: string): HTMLElement | null {
    return this.blocksEl.querySelector<HTMLElement>(`.block[data-id="${CSS.escape(id)}"]`);
  }

  private textEl(id: string): HTMLElement | null {
    return this.blockEl(id)?.querySelector<HTMLElement>(".block-text") ?? null;
  }

  private hiddenIds(): Set<string> {
    const hidden = new Set<string>();
    const stack: number[] = [];
    for (const b of this.blocks) {
      while (stack.length && b.depth <= stack[stack.length - 1]) stack.pop();
      if (stack.length) hidden.add(b.id);
      if (b.type === "toggle" && b.collapsed) stack.push(b.depth);
    }
    return hidden;
  }

  private blockPlainText(block: Block): string {
    switch (block.type) {
      case "code":
        return block.content;
      case "table":
        return tableRows(block.content)
          .map((r) => r.join(" "))
          .join("\n")
          .trim();
      case "image":
        return parseJson<ImageData>(block.content)?.name ?? "";
      case "file":
        return parseJson<FileData>(block.content)?.name ?? "";
      case "date":
        return block.content;
      case "divider":
      case "page":
        return "";
      default:
        return htmlToPlain(block.content).trim();
    }
  }

  // ---------------------------------------------------------------- render

  render(): void {
    const hidden = this.hiddenIds();
    const frag = document.createDocumentFragment();
    this.blocks.forEach((block, index) => {
      if (!hidden.has(block.id)) frag.appendChild(this.buildBlock(block, index));
    });
    this.blocksEl.replaceChildren(frag);
    this.updateFind(false);
  }

  private refreshBlockEl(block: Block): void {
    const el = this.blockEl(block.id);
    if (!el) return;
    const idx = this.indexOf(block.id);
    if (idx < 0) return;
    const fresh = this.buildBlock(block, idx);
    el.replaceWith(fresh);
    this.updateFind(false);
  }

  private syncSelectedClasses(): void {
    for (const el of Array.from(this.blocksEl.querySelectorAll<HTMLElement>(".block"))) {
      el.classList.toggle("selected", this.selected.has(el.dataset.id ?? ""));
    }
  }

  private fillCode(text: HTMLElement, block: Block): void {
    const lang = block.lang || "text";
    if (lang === "text" || this.focusedCodeId === block.id || !hljs.getLanguage(lang)) {
      text.textContent = block.content;
      delete text.dataset.hl;
      return;
    }
    try {
      const res = hljs.highlight(block.content, { language: lang, ignoreIllegals: true });
      text.innerHTML = res.value;
      text.dataset.hl = "1";
    } catch {
      text.textContent = block.content;
      delete text.dataset.hl;
    }
  }

  private buildBlock(block: Block, index: number): HTMLElement {
    const el = document.createElement("div");
    el.className = "block" + (this.selected.has(block.id) ? " selected" : "");
    el.dataset.id = block.id;
    el.dataset.type = block.type;
    el.dataset.depth = String(block.depth);
    const metaObj = blockMetaObj(block.meta);
    if (typeof metaObj.bg === "string" && metaObj.bg) el.dataset.bg = metaObj.bg;
    if (typeof metaObj.fg === "string" && metaObj.fg) el.dataset.fg = metaObj.fg;
    if (block.type === "todo" && block.checked) el.classList.add("checked");

    const handle = document.createElement("div");
    handle.className = "block-handle";
    if (!this.readOnly) {
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "handle-add-btn";
      addBtn.dataset.act = "handle-add";
      addBtn.title = "Tambah blok di bawah";
      addBtn.setAttribute("aria-label", "Tambah blok di bawah");
      addBtn.textContent = "＋";
      handle.appendChild(addBtn);
    }
    const handleBtn = document.createElement("button");
    handleBtn.type = "button";
    handleBtn.className = "handle-btn";
    handleBtn.title = "Tarik untuk pindah · Klik untuk opsi blok";
    handleBtn.setAttribute("aria-label", "Opsi blok");
    handleBtn.textContent = "⋮⋮";
    if (!this.readOnly) handleBtn.draggable = true;
    handle.appendChild(handleBtn);
    el.appendChild(handle);

    const body = document.createElement("div");
    body.className = "block-body";
    el.appendChild(body);

    if (block.type === "divider") {
      const hr = document.createElement("hr");
      hr.className = "block-hr";
      body.appendChild(hr);
      return el;
    }

    if (block.type === "page") {
      const ref = this.host.getPages().find((p) => p.id === block.refId);
      if (ref && ref.kind === "db" && !ref.trashed && this.host.renderInlineDb) {
        el.classList.add("is-inline-db");
        const wrap = document.createElement("div");
        wrap.className = "inline-db-wrap";
        wrap.dataset.inlineDb = ref.id;
        this.host.renderInlineDb(ref, wrap);
        body.appendChild(wrap);
        return el;
      }
      const link = document.createElement("button");
      link.type = "button";
      link.className = "page-link";
      if (!ref) {
        link.classList.add("missing");
        link.textContent = "Halaman tidak ditemukan";
      } else {
        const icon = document.createElement("span");
        icon.className = "page-link-icon";
        icon.textContent = ref.icon || "📄";
        const title = document.createElement("span");
        title.className = "page-link-title";
        title.textContent = ref.title.trim() || "Tanpa judul";
        link.append(icon, title);
      }
      body.appendChild(link);
      return el;
    }

    if (block.type === "image") {
      this.buildImage(body, block);
      return el;
    }

    if (block.type === "file") {
      this.buildFile(body, block);
      return el;
    }

    if (block.type === "table") {
      this.buildTable(body, block);
      return el;
    }

    if (block.type === "date") {
      this.buildDate(body, block);
      return el;
    }

    if (block.type === "bookmark") {
      this.buildBookmark(body, block);
      return el;
    }

    if (block.type === "equation") {
      this.buildEquation(body, block);
      return el;
    }

    if (block.type === "toc") {
      this.buildToc(body);
      return el;
    }

    if (block.type === "bulleted") {
      body.appendChild(prefixEl("•", "prefix-bullet"));
    } else if (block.type === "numbered") {
      body.appendChild(prefixEl(`${numberedValue(this.blocks, index)}.`, "prefix-number"));
    } else if (block.type === "todo") {
      const cb = document.createElement("button");
      cb.type = "button";
      cb.className = "checkbox" + (block.checked ? " checked" : "");
      cb.dataset.act = "toggle-todo";
      cb.setAttribute("role", "checkbox");
      cb.setAttribute("aria-checked", String(block.checked));
      cb.setAttribute("aria-label", "Tandai tugas");
      cb.textContent = block.checked ? "✓" : "";
      body.appendChild(cb);
    } else if (block.type === "toggle") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toggle-btn" + (block.collapsed ? "" : " open");
      btn.dataset.act = "toggle-toggle";
      btn.setAttribute("aria-expanded", String(!block.collapsed));
      btn.setAttribute("aria-label", block.collapsed ? "Buka isi toggle" : "Tutup isi toggle");
      btn.textContent = "▸";
      body.appendChild(btn);
    } else if (block.type === "callout") {
      const emojiBtn = document.createElement("button");
      emojiBtn.type = "button";
      emojiBtn.className = "callout-emoji";
      emojiBtn.dataset.act = "callout-emoji";
      emojiBtn.title = "Ganti ikon";
      emojiBtn.setAttribute("aria-label", "Ganti ikon callout");
      emojiBtn.textContent = calloutEmoji(block.meta);
      body.appendChild(emojiBtn);
    }

    const textTarget = block.type === "code" ? this.buildCode(body, block) : document.createElement("div");
    if (block.type !== "code") {
      textTarget.className = "block-text";
      textTarget.contentEditable = this.readOnly ? "false" : "true";
      textTarget.spellcheck = true;
      textTarget.dataset.placeholder = TEXT_PLACEHOLDERS[block.type] ?? "";
      textTarget.innerHTML = sanitizeHtml(block.content);
      if (!textTarget.textContent && !textTarget.querySelector("br") && !textTarget.querySelector(".math-inline")) {
        textTarget.innerHTML = "";
      }
      hydrateMathIn(textTarget);
      textTarget.dataset.empty = String(isEmptyText(textTarget));
      body.appendChild(textTarget);
    }
    return el;
  }

  private buildCode(body: HTMLElement, block: Block): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "code-wrap";
    const head = document.createElement("div");
    head.className = "code-head";

    const select = document.createElement("select");
    select.className = "code-lang";
    select.setAttribute("aria-label", "Bahasa kode");
    select.disabled = this.readOnly;
    const langs = [...CODE_LANGS];
    const current = block.lang || "text";
    if (!langs.some((l) => l.id === current)) langs.push({ id: current, label: current });
    for (const lang of langs) {
      const opt = document.createElement("option");
      opt.value = lang.id;
      opt.textContent = lang.label;
      select.appendChild(opt);
    }
    select.value = current;

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "code-copy";
    copy.dataset.act = "copy-code";
    copy.title = "Salin kode";
    copy.textContent = "Salin";

    head.append(select, copy);

    const pre = document.createElement("pre");
    pre.className = "block-text block-code";
    pre.contentEditable = this.readOnly ? "false" : "true";
    pre.spellcheck = false;
    pre.dataset.placeholder = TEXT_PLACEHOLDERS.code;
    this.fillCode(pre, block);
    pre.dataset.empty = String(isEmptyText(pre));

    wrap.append(head, pre);
    body.appendChild(wrap);
    return pre;
  }

  private buildImage(body: HTMLElement, block: Block): void {
    const data = parseJson<ImageData>(block.content) ?? {};
    const figure = document.createElement("figure");
    figure.className = "block-image";
    const img = document.createElement("img");
    img.alt = data.name || "Gambar";
    img.draggable = false;
    const caption = document.createElement("figcaption");
    caption.textContent = data.name || "";
    figure.append(img, caption);
    body.appendChild(figure);
    if (!data.stored) {
      img.replaceWith(this.imageMissingEl("Gambar tidak ditemukan"));
      return;
    }
    this.host
      .imageSrc(data.stored)
      .then((url) => {
        if (!img.isConnected) return;
        img.src = url;
        img.classList.add("loaded");
        figure.classList.add("has-image");
      })
      .catch(() => {
        if (img.isConnected) img.replaceWith(this.imageMissingEl("Gambar tidak dapat dimuat"));
      });
  }

  private imageMissingEl(message: string): HTMLElement {
    const missing = document.createElement("div");
    missing.className = "image-missing";
    missing.textContent = `🖼 ${message}`;
    return missing;
  }

  private buildFile(body: HTMLElement, block: Block): void {
    const data = parseJson<FileData>(block.content) ?? {};
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "file-card";
    btn.dataset.act = "open-file";
    btn.dataset.stored = data.stored ?? "";
    const ico = document.createElement("span");
    ico.className = "file-ico";
    ico.textContent = "📎";
    const name = document.createElement("span");
    name.className = "file-name";
    name.textContent = data.name || "Berkas";
    const size = document.createElement("span");
    size.className = "file-size";
    size.textContent = formatBytes(data.size ?? 0);
    btn.append(ico, name, size);
    btn.title = "Buka lampiran";
    body.appendChild(btn);
  }

  private buildTable(body: HTMLElement, block: Block): void {
    const rows = tableRows(block.content);
    const wrap = document.createElement("div");
    wrap.className = "table-wrap";
    const table = document.createElement("table");
    table.className = "block-table";
    const tbody = document.createElement("tbody");
    rows.forEach((row, r) => {
      const tr = document.createElement("tr");
      row.forEach((cell, c) => {
        const td = document.createElement("td");
        td.className = "tbl-cell";
        td.contentEditable = this.readOnly ? "false" : "true";
        td.dataset.row = String(r);
        td.dataset.col = String(c);
        td.dataset.raw = cell;
        if (cell.includes("$")) td.innerHTML = renderCellMathHtml(cell);
        else td.textContent = cell;
        tr.appendChild(td);
      });
      const act = document.createElement("td");
      act.className = "tbl-act";
      const del = document.createElement("button");
      del.type = "button";
      del.dataset.act = "tbl-del-row";
      del.dataset.row = String(r);
      del.title = "Hapus baris";
      del.setAttribute("aria-label", "Hapus baris");
      del.textContent = "✕";
      act.appendChild(del);
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);

    const bar = document.createElement("div");
    bar.className = "table-bar";
    const buttons: Array<[string, string]> = [
      ["tbl-add-row", "+ Baris"],
      ["tbl-add-col", "+ Kolom"],
      ["tbl-del-col", "− Kolom"],
    ];
    for (const [act, label] of buttons) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "table-btn";
      b.dataset.act = act;
      b.textContent = label;
      bar.appendChild(b);
    }
    wrap.appendChild(bar);
    body.appendChild(wrap);
  }

  private buildDate(body: HTMLElement, block: Block): void {
    const iso = parseJson<{ date?: string }>(block.meta)?.date ?? todayIso();
    const wrap = document.createElement("div");
    wrap.className = "date-wrap";
    const input = document.createElement("input");
    input.type = "date";
    input.className = "date-input";
    input.value = iso;
    input.disabled = this.readOnly;
    input.setAttribute("aria-label", "Tanggal");
    const label = document.createElement("span");
    label.className = "date-label";
    label.textContent = `📅 ${formatDateId(iso)}`;
    wrap.append(input, label);
    body.appendChild(wrap);
  }

  private buildBookmark(body: HTMLElement, block: Block): void {
    const data = parseJson<{ url?: string; title?: string; editing?: boolean }>(block.content) ?? {};
    const url = (data.url ?? "").trim();
    const wrap = document.createElement("div");
    wrap.className = "bm-card";
    if (!url || data.editing) {
      if (this.readOnly) {
        wrap.innerHTML = `<div class="bm-empty">🔖 Bookmark kosong</div>`;
      } else {
        wrap.innerHTML = `<form class="bm-form" data-bm-form>
          <span class="bm-form-ico">🔖</span>
          <input type="url" class="bm-input" name="url" placeholder="Tempel URL (https://…)" value="${escapeHtml(url)}" required spellcheck="false" />
          <input type="text" class="bm-input bm-title-in" name="title" placeholder="Judul (opsional)" value="${escapeHtml(data.title ?? "")}" spellcheck="false" />
          <button type="submit" class="bm-save-btn">Simpan</button>
        </form>`;
      }
      body.appendChild(wrap);
      return;
    }
    let host = url;
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* ignore */ }
    const title = (data.title ?? "").trim() || host;
    wrap.innerHTML = `<a class="bm-link" href="${escapeHtml(url)}">
        <div class="bm-info">
          <div class="bm-title">${escapeHtml(title)}</div>
          <div class="bm-url">🔗 ${escapeHtml(url)}</div>
        </div>
        <div class="bm-domain">${escapeHtml(host)}</div>
      </a>
      ${this.readOnly ? "" : `<button type="button" class="bm-edit-btn" data-act="bm-edit" title="Ubah bookmark">✎</button>`}`;
    body.appendChild(wrap);
  }

  private buildEquation(body: HTMLElement, block: Block): void {
    const expr = block.content.trim();
    const editing = !this.readOnly && this.editingEquationId === block.id;
    const wrap = document.createElement("div");
    wrap.className = "eq-card" + (editing ? " editing" : "") + (!expr ? " empty" : "");

    const preview = document.createElement("div");
    preview.className = "eq-render";
    preview.dataset.act = "eq-edit";
    if (expr) {
      preview.innerHTML = renderKatexHtml(expr, true);
    } else {
      preview.innerHTML = `<span class="eq-placeholder">∑ Klik untuk menulis persamaan LaTeX (mis. x^2 + 1 = 0 \\Rightarrow x^2 = -1)</span>`;
    }
    wrap.appendChild(preview);

    if (editing) {
      const editorBox = document.createElement("div");
      editorBox.className = "eq-editor";
      const ta = document.createElement("textarea");
      ta.className = "eq-input";
      ta.rows = Math.min(5, Math.max(2, (block.content.match(/\n/g)?.length ?? 0) + 1));
      ta.dataset.eqInput = "1";
      ta.value = block.content;
      ta.placeholder = "Tulis rumus LaTeX (mis. i^2 = -1, \\qquad i = \\sqrt{-1})";
      ta.spellcheck = false;
      const bar = document.createElement("div");
      bar.className = "eq-editor-bar";
      bar.innerHTML = `<span class="eq-hint">Enter simpan · Shift+Enter baris baru · Esc tutup</span><button type="button" class="eq-done-btn" data-act="eq-done">Selesai ↵</button>`;
      editorBox.append(ta, bar);
      wrap.appendChild(editorBox);
    }
    body.appendChild(wrap);
  }

  private buildToc(body: HTMLElement): void {
    const wrap = document.createElement("div");
    wrap.className = "toc-card";
    const headings = this.blocks.filter((b) => b.type === "h1" || b.type === "h2" || b.type === "h3");
    if (headings.length === 0) {
      wrap.innerHTML = `<div class="toc-head">📑 Daftar Isi</div><div class="toc-empty">Tambahkan Judul 1 / 2 / 3 di halaman untuk mengisi daftar isi otomatis.</div>`;
    } else {
      wrap.innerHTML = `<div class="toc-head">📑 Daftar Isi</div><div class="toc-list">${headings
        .map((h) => {
          const lvl = h.type === "h1" ? 1 : h.type === "h2" ? 2 : 3;
          const txt = htmlToPlain(h.content).trim() || "Tanpa judul";
          return `<button type="button" class="toc-item toc-l${lvl}" data-act="toc-jump" data-jump-id="${h.id}">${escapeHtml(txt)}</button>`;
        })
        .join("")}</div>`;
    }
    body.appendChild(wrap);
  }

  // ---------------------------------------------------------------- caret

  private focusBlock(id: string, where: CaretPlace): void {
    const el = this.textEl(id);
    if (!el) return;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(where === "start");
    setCaret(range);
  }

  private focusAtEnd(id: string): void {
    this.focusBlock(id, "end");
  }

  /** Inserts a newline in a code block with a caret sentinel so typing continues on the new line. */
  private insertCodeNewline(): void {
    const sel = window.getSelection();
    const range = caretRange();
    if (!sel || !range) return;
    range.deleteContents();
    const newline = document.createTextNode("\n");
    range.insertNode(newline);
    const isZwspOnly = (node: Node | null): node is Text =>
      node !== null &&
      node.nodeType === Node.TEXT_NODE &&
      (node.textContent ?? "").length > 0 &&
      (node.textContent ?? "").split(ZWSP).join("") === "";
    const next = newline.nextSibling;
    let zwsp: Text;
    if (isZwspOnly(next)) {
      zwsp = next;
    } else {
      zwsp = document.createTextNode(ZWSP);
      const after = document.createRange();
      after.setStartAfter(newline);
      after.collapse(true);
      after.insertNode(zwsp);
    }
    const caret = document.createRange();
    caret.setStart(zwsp, 0);
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
  }

  private addCodeSentinel(): void {
    const sel = window.getSelection();
    const range = caretRange();
    if (!sel || !range || !range.collapsed) return;
    const zwsp = document.createTextNode(ZWSP);
    const insert = range.cloneRange();
    insert.insertNode(zwsp);
    const caret = document.createRange();
    caret.setStart(zwsp, 0);
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
  }

  private neighborEditable(index: number, dir: 1 | -1): Block | null {
    const hidden = this.hiddenIds();
    for (let i = index + dir; i >= 0 && i < this.blocks.length; i += dir) {
      const b = this.blocks[i];
      if (hidden.has(b.id)) continue;
      if (isTextBlock(b.type)) return b;
    }
    return null;
  }

  // ---------------------------------------------------------------- editing

  private syncBlock(block: Block, el: HTMLElement): void {
    if (block.type === "code") block.content = readCode(el);
    else block.content = sanitizeHtml(el.innerHTML);
    el.dataset.empty = String(isEmptyText(el));
    this.host.onChange();
  }

  private onInput(e: Event): void {
    const target = e.target as HTMLElement;
    if (this.readOnly || target.closest(".inline-db-wrap")) return;

    if (target.dataset.eqInput) {
      const blockEl = target.closest<HTMLElement>(".block");
      const block = this.byId(blockEl?.dataset.id);
      if (!block || !blockEl) return;
      this.beforeTypingHistory();
      block.content = (target as HTMLTextAreaElement).value;
      const preview = blockEl.querySelector<HTMLElement>(".eq-render");
      if (preview) {
        const expr = block.content.trim();
        preview.innerHTML = expr
          ? renderKatexHtml(expr, true)
          : `<span class="eq-placeholder">∑ Klik untuk menulis persamaan LaTeX</span>`;
      }
      this.host.onChange();
      return;
    }

    if (target.classList.contains("tbl-cell")) {
      const blockEl = target.closest<HTMLElement>(".block");
      const block = this.byId(blockEl?.dataset.id);
      if (!block || !blockEl) return;
      target.dataset.raw = target.textContent ?? "";
      this.beforeTypingHistory();
      const table = blockEl.querySelector<HTMLTableElement>("table.block-table");
      if (!table) return;
      const rows = Array.from(table.rows).map((tr) =>
        Array.from(tr.querySelectorAll<HTMLTableCellElement>("td.tbl-cell")).map(
          (td) => td.dataset.raw ?? td.textContent ?? "",
        ),
      );
      block.content = JSON.stringify({ rows });
      this.host.onChange();
      return;
    }

    if (!target.classList.contains("block-text")) return;
    const blockEl = target.closest<HTMLElement>(".block");
    const block = this.byId(blockEl?.dataset.id);
    if (!block) return;
    this.beforeTypingHistory();
    this.syncBlock(block, target);
    if (block.type === "code") return;

    const input = e as InputEvent;
    if (input.inputType === "insertText" || input.inputType === "insertCompositionText") {
      if (normalizeNbsp(target.textContent ?? "").endsWith(" ")) {
        const shortcut = markdownShortcut(target.textContent ?? "");
        if (shortcut) {
          this.closeSlash();
          this.closeMention();
          this.applyShortcut(block.id, shortcut);
          return;
        }
      }
      if (this.tryConvertInlineMathAtCaret(block, target)) return;
    }
    this.updateSlash(block, target);
  }

  private applyShortcut(blockId: string, type: BlockType): void {
    const block = this.byId(blockId);
    if (!block) return;
    const index = this.indexOf(blockId);
    this.beginStructural();
    if (type === "divider") {
      const divider = makeBlock("divider");
      const paragraph = makeBlock("paragraph");
      this.blocks.splice(index, 1, divider, paragraph);
      this.render();
      this.focusBlock(paragraph.id, "start");
    } else if (type === "equation") {
      block.type = "equation";
      block.content = "";
      block.depth = 0;
      block.checked = false;
      block.collapsed = false;
      block.meta = "";
      this.editingEquationId = block.id;
      this.render();
      this.blockEl(block.id)?.querySelector<HTMLTextAreaElement>("[data-eq-input]")?.focus();
    } else {
      block.type = type;
      block.content = "";
      block.depth = 0;
      block.checked = false;
      block.collapsed = false;
      if (type === "code") block.lang = "text";
      if (type === "callout") block.meta = JSON.stringify({ emoji: "💡" });
      this.render();
      this.focusBlock(block.id, type === "code" ? "start" : "end");
    }
    this.host.onChange();
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.isComposing || e.keyCode === 229) return;
    const rawTarget = e.target as HTMLElement | null;
    if (rawTarget?.closest(".inline-db-wrap")) return;

    if (rawTarget?.dataset?.eqInput) {
      if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        const blockEl = rawTarget.closest<HTMLElement>(".block");
        const block = this.byId(blockEl?.dataset.id);
        this.editingEquationId = null;
        if (block) this.refreshBlockEl(block);
      }
      return;
    }

    // Ctrl+Shift+E -> Notion inline equation shortcut
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "e" && !this.readOnly) {
      const textEl = rawTarget?.closest<HTMLElement>(".block-text");
      if (textEl && !textEl.classList.contains("block-code")) {
        e.preventDefault();
        this.triggerInlineMathShortcut(textEl);
        return;
      }
    }

    if (this.slash.open) {
      const count = this.slash.items.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (count > 0) {
          const delta = e.key === "ArrowDown" ? 1 : -1;
          this.slash.active = (this.slash.active + delta + count) % count;
          this.renderSlashItems();
        }
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && count > 0) {
        e.preventDefault();
        void this.chooseSlashIndex(this.slash.active);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        this.closeSlash();
        return;
      }
    }

    if (this.mention.open) {
      const count = this.mention.items.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (count > 0) {
          const delta = e.key === "ArrowDown" ? 1 : -1;
          this.mention.active = (this.mention.active + delta + count) % count;
          this.renderMentionItems();
        }
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && count > 0) {
        e.preventDefault();
        this.chooseMentionIndex(this.mention.active);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        this.closeMention();
        return;
      }
    }

    const target = e.target as HTMLElement;
    if (!target.classList.contains("block-text")) return;
    const blockEl = target.closest<HTMLElement>(".block");
    const block = this.byId(blockEl?.dataset.id);
    if (!block) return;
    if (this.readOnly) {
      if (e.key === "Escape") this.hideBar();
      return;
    }
    const index = this.indexOf(block.id);
    const textEl = target;

    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      this.keepBar = false;
      this.updateBar();
      if (!this.barEl.hidden) this.showLinkRow();
      return;
    }

    if (e.key === "Enter") {
      if (block.type === "code") {
        e.preventDefault();
        if (mod) {
          this.insertParagraphAfter(index);
        } else {
          this.insertCodeNewline();
          this.syncBlock(block, textEl);
        }
        return;
      }
      if (e.shiftKey) return; // browser inserts <br>, input event syncs it
      e.preventDefault();
      this.handleEnter(block);
      return;
    }

    if (e.key === "Backspace") {
      const sel = window.getSelection();
      if (sel && sel.isCollapsed && caretAtStart(textEl)) {
        e.preventDefault();
        this.handleBackspace(block);
      }
      return;
    }

    if (e.key === "Tab") {
      if (block.type === "code") {
        e.preventDefault();
        insertTextAtCaret("  ");
        this.syncBlock(block, textEl);
        return;
      }
      if (isIndentableType(block.type) || isListType(block.type)) {
        e.preventDefault();
        this.handleIndent(block, e.shiftKey ? -1 : 1);
      }
      return;
    }

    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey && !e.altKey && !mod) {
      const sel = window.getSelection();
      if (!sel || !sel.isCollapsed) return;
      if (e.key === "ArrowUp" && caretAtStart(textEl)) {
        const prev = this.neighborEditable(index, -1);
        if (prev) {
          e.preventDefault();
          this.focusAtEnd(prev.id);
        }
      } else if (e.key === "ArrowDown" && caretAtEnd(textEl)) {
        const next = this.neighborEditable(index, 1);
        if (next) {
          e.preventDefault();
          this.focusBlock(next.id, "start");
        } else if (block.type === "code") {
          e.preventDefault();
          this.insertParagraphAfter(index);
        }
      }
      return;
    }

    if (e.key === "Escape") {
      this.hideBar();
      this.closeMenu();
      this.closeSlash();
      this.closeMention();
      textEl.blur();
    }
  }

  private insertParagraphAfter(index: number): void {
    if (this.readOnly) return;
    this.beginStructural();
    const paragraph = makeBlock("paragraph");
    this.blocks.splice(index + 1, 0, paragraph);
    this.render();
    this.focusBlock(paragraph.id, "start");
    this.host.onChange();
  }

  private handleEnter(block: Block): void {
    const index = this.indexOf(block.id);
    const textEl = this.textEl(block.id);
    if (!textEl) return;

    if (isEmptyText(textEl)) {
      if (isIndentableType(block.type) && block.depth > 0) {
        this.beginStructural();
        block.depth--;
        this.render();
        this.focusBlock(block.id, "start");
        this.host.onChange();
        return;
      }
      if (block.type !== "paragraph") {
        this.beginStructural();
        block.type = "paragraph";
        block.content = "";
        block.depth = 0;
        block.checked = false;
        block.collapsed = false;
        this.render();
        this.focusBlock(block.id, "start");
        this.host.onChange();
        return;
      }
      this.insertParagraphAfter(index);
      return;
    }

    const range = caretRange();
    if (!range) return;
    this.beginStructural();
    const after = document.createRange();
    after.selectNodeContents(textEl);
    after.setStart(range.endContainer, range.endOffset);
    const fragment = after.extractContents();
    const holder = document.createElement("div");
    holder.appendChild(fragment);
    const afterHtml = sanitizeHtml(holder.innerHTML);
    block.content = sanitizeHtml(textEl.innerHTML);

    if (block.type === "toggle") {
      block.collapsed = false;
      const next = makeBlock("paragraph");
      next.content = afterHtml;
      next.depth = block.depth < 4 ? block.depth + 1 : block.depth;
      this.blocks.splice(index + 1, 0, next);
      this.render();
      this.focusBlock(next.id, "start");
      this.host.onChange();
      return;
    }

    const keepType = isListType(block.type);
    const next: Block = makeBlock(keepType ? block.type : "paragraph");
    next.content = afterHtml;
    next.depth = keepType ? block.depth : 0;
    this.blocks.splice(index + 1, 0, next);
    this.render();
    this.focusBlock(next.id, "start");
    this.host.onChange();
  }

  private handleBackspace(block: Block): void {
    if (this.readOnly) return;
    const index = this.indexOf(block.id);
    if (isIndentableType(block.type) && block.depth > 0) {
      this.beginStructural();
      block.depth--;
      this.render();
      this.focusBlock(block.id, "start");
      this.host.onChange();
      return;
    }
    if (block.type !== "paragraph") {
      this.beginStructural();
      block.type = "paragraph";
      block.depth = 0;
      block.checked = false;
      block.collapsed = false;
      block.meta = "";
      this.render();
      this.focusBlock(block.id, "start");
      this.host.onChange();
      return;
    }
    if (index === 0) return;
    const hidden = this.hiddenIds();
    const prev = this.blocks[index - 1];
    if (hidden.has(prev.id)) return;
    const textEl = this.textEl(block.id);
    const empty = !textEl || isEmptyText(textEl);

    if (prev.type === "divider") {
      this.beginStructural();
      this.blocks.splice(index - 1, 1);
      this.render();
      this.focusBlock(block.id, "start");
      this.host.onChange();
      return;
    }
    if (prev.type === "page" || prev.type === "image" || prev.type === "file" || prev.type === "table" || prev.type === "date") return;
    if (prev.type === "code") {
      if (empty) {
        this.beginStructural();
        this.blocks.splice(index, 1);
        this.render();
        this.focusAtEnd(prev.id);
        this.host.onChange();
      }
      return;
    }
    this.beginStructural();
    prev.content = (prev.content || "") + (block.content || "");
    this.blocks.splice(index, 1);
    this.render();
    this.focusAtEnd(prev.id);
    this.host.onChange();
  }

  private handleIndent(block: Block, direction: 1 | -1): void {
    if (this.readOnly) return;
    const index = this.indexOf(block.id);
    if (direction > 0) {
      if (!canIndent(this.blocks, index)) return;
      this.beginStructural();
      block.depth++;
      const prev = this.blocks[index - 1];
      if (prev?.type === "toggle" && prev.collapsed) {
        prev.collapsed = false;
        this.render();
        this.focusAtEnd(block.id);
      } else {
        this.applyDepthToDom();
      }
    } else {
      if (block.depth === 0) return;
      this.beginStructural();
      block.depth--;
      this.applyDepthToDom();
    }
    this.host.onChange();
  }

  /** Updates indentation and numbers without re-rendering, so the caret stays put. */
  private applyDepthToDom(): void {
    this.blocks.forEach((block, index) => {
      const el = this.blockEl(block.id);
      if (!el) return;
      el.dataset.depth = String(block.depth);
      if (block.type === "numbered") {
        const prefix = el.querySelector<HTMLElement>(".prefix-number");
        if (prefix) prefix.textContent = `${numberedValue(this.blocks, index)}.`;
      }
    });
  }

  // ---------------------------------------------------------------- clicks & inputs

  private onBlocksMouseDown(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const pre = target.closest<HTMLElement>("pre.block-code");
    if (!pre || pre.dataset.hl !== "1" || this.readOnly) return;
    const blockEl = pre.closest<HTMLElement>(".block");
    const block = this.byId(blockEl?.dataset.id);
    if (!block) return;
    e.preventDefault();
    this.focusedCodeId = block.id;
    pre.textContent = block.content;
    delete pre.dataset.hl;
    pre.dataset.empty = String(isEmptyText(pre));
    pre.focus();
    if (typeof document.caretRangeFromPoint === "function") {
      const range = document.caretRangeFromPoint(e.clientX, e.clientY);
      if (range && pre.contains(range.startContainer)) {
        setCaret(range);
        return;
      }
    }
    const range = document.createRange();
    range.selectNodeContents(pre);
    range.collapse(false);
    setCaret(range);
  }

  private onFocusIn(e: FocusEvent): void {
    const target = e.target as HTMLElement;
    if (target.classList?.contains("tbl-cell") && !this.readOnly) {
      const raw = target.dataset.raw ?? target.textContent ?? "";
      if (target.querySelector(".tbl-math")) {
        target.textContent = raw;
      }
    }
  }

  private onFocusOut(e: FocusEvent): void {
    const target = e.target as HTMLElement;
    if (target.classList?.contains("tbl-cell")) {
      const raw = target.textContent ?? "";
      target.dataset.raw = raw;
      if (raw.includes("$")) target.innerHTML = renderCellMathHtml(raw);
      return;
    }
    if (target.dataset?.eqInput) {
      const blockEl = target.closest<HTMLElement>(".block");
      const block = this.byId(blockEl?.dataset.id);
      const next = e.relatedTarget as Node | null;
      if (next && blockEl?.contains(next)) return;
      if (block && this.editingEquationId === block.id) {
        this.editingEquationId = null;
        this.refreshBlockEl(block);
      }
      return;
    }
    const pre = target.closest?.("pre.block-code") as HTMLElement | null;
    if (!pre) return;
    const blockEl = pre.closest<HTMLElement>(".block");
    const block = this.byId(blockEl?.dataset.id);
    if (!block) return;
    const next = e.relatedTarget as Node | null;
    if (next && blockEl?.contains(next)) return;
    if (this.focusedCodeId === block.id) {
      this.focusedCodeId = null;
      this.refreshBlockEl(block);
    }
  }

  private onChangeEvent(e: Event): void {
    const target = e.target as HTMLElement;
    if (target instanceof HTMLSelectElement && target.classList.contains("code-lang")) {
      const blockEl = target.closest<HTMLElement>(".block");
      const block = this.byId(blockEl?.dataset.id);
      if (!block || this.readOnly) return;
      this.beginStructural();
      block.lang = target.value || "text";
      this.focusedCodeId = null;
      this.refreshBlockEl(block);
      this.host.onChange();
      return;
    }
    if (target instanceof HTMLInputElement && target.classList.contains("date-input")) {
      const blockEl = target.closest<HTMLElement>(".block");
      const block = this.byId(blockEl?.dataset.id);
      if (!block || this.readOnly) return;
      const iso = target.value || todayIso();
      this.beginStructural();
      block.meta = JSON.stringify({ date: iso });
      block.content = formatDateId(iso);
      const label = blockEl?.querySelector<HTMLElement>(".date-label");
      if (label) label.textContent = `📅 ${block.content}`;
      this.host.onChange();
    }
  }

  private onClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (target.closest(".inline-db-wrap")) return;
    const blockEl = target.closest<HTMLElement>(".block");
    const block = this.byId(blockEl?.dataset.id);
    if (!block || !blockEl) return;
    this.closeSlash();
    this.closeMention();

    const handleAdd = target.closest<HTMLElement>('[data-act="handle-add"]');
    if (handleAdd) {
      if (this.readOnly) return;
      e.preventDefault();
      e.stopPropagation();
      const idx = this.indexOf(block.id);
      if (idx >= 0) this.insertParagraphAfter(idx);
      return;
    }

    const mathSpan = target.closest<HTMLElement>("span.math-inline[data-tex]");
    if (mathSpan && !this.readOnly) {
      e.preventDefault();
      e.stopPropagation();
      this.openMathPopForSpan(mathSpan, blockEl);
      return;
    }

    const eqEdit = target.closest<HTMLElement>('[data-act="eq-edit"]');
    if (eqEdit && !this.readOnly && block.type === "equation") {
      e.preventDefault();
      if (this.editingEquationId !== block.id) {
        this.editingEquationId = block.id;
        this.refreshBlockEl(block);
        const ta = this.blockEl(block.id)?.querySelector<HTMLTextAreaElement>("[data-eq-input]");
        ta?.focus();
        ta?.setSelectionRange(ta.value.length, ta.value.length);
      }
      return;
    }

    const eqDone = target.closest<HTMLElement>('[data-act="eq-done"]');
    if (eqDone && block.type === "equation") {
      e.preventDefault();
      this.editingEquationId = null;
      this.refreshBlockEl(block);
      return;
    }

    const tocJump = target.closest<HTMLElement>('[data-act="toc-jump"]');
    if (tocJump?.dataset.jumpId) {
      e.preventDefault();
      const el = this.blockEl(tocJump.dataset.jumpId);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const bmEdit = target.closest<HTMLElement>('[data-act="bm-edit"]');
    if (bmEdit && !this.readOnly) {
      e.preventDefault();
      const data = parseJson<{ url?: string; title?: string }>(block.content) ?? {};
      block.content = JSON.stringify({ ...data, editing: true });
      this.render();
      this.blockEl(block.id)?.querySelector<HTMLInputElement>("input[name='url']")?.focus();
      return;
    }

    const bmSave = target.closest<HTMLElement>(".bm-save-btn");
    if (bmSave && !this.readOnly) {
      e.preventDefault();
      const form = bmSave.closest<HTMLFormElement>("[data-bm-form]");
      const urlIn = form?.querySelector<HTMLInputElement>("input[name='url']");
      const titleIn = form?.querySelector<HTMLInputElement>("input[name='title']");
      let rawUrl = urlIn?.value.trim() ?? "";
      if (!rawUrl) return;
      if (!/^https?:\/\//i.test(rawUrl)) rawUrl = `https://${rawUrl}`;
      this.beginStructural();
      block.content = JSON.stringify({ url: rawUrl, title: titleIn?.value.trim() ?? "" });
      this.render();
      this.host.onChange();
      return;
    }

    const copyCode = target.closest<HTMLElement>('[data-act="copy-code"]');
    if (copyCode) {
      e.preventDefault();
      const ok = this.host.copyText(block.content);
      if (ok !== false) {
        copyCode.textContent = "Tersalin";
        window.setTimeout(() => {
          if (copyCode.isConnected) copyCode.textContent = "Salin";
        }, 1400);
      }
      return;
    }

    const toggleBtn = target.closest<HTMLElement>('[data-act="toggle-toggle"]');
    if (toggleBtn) {
      if (!this.readOnly) this.beginStructural();
      block.collapsed = !block.collapsed;
      this.render();
      const el = this.blockEl(block.id);
      if (el && !this.readOnly) this.focusAtEnd(block.id);
      if (!this.readOnly) this.host.onChange();
      return;
    }

    const calloutBtn = target.closest<HTMLElement>('[data-act="callout-emoji"]');
    if (calloutBtn) {
      if (this.readOnly) return;
      this.beginStructural();
      const current = calloutEmoji(block.meta);
      const next = CALLOUT_EMOJIS[(CALLOUT_EMOJIS.indexOf(current) + 1) % CALLOUT_EMOJIS.length];
      const metaObj = blockMetaObj(block.meta);
      metaObj.emoji = next;
      block.meta = JSON.stringify(metaObj);
      calloutBtn.textContent = next;
      this.host.onChange();
      return;
    }

    const tableAct = target.closest<HTMLElement>("[data-act^='tbl-']");
    if (tableAct) {
      if (this.readOnly) return;
      const act = tableAct.dataset.act;
      const rows = tableRows(block.content);
      if (act === "tbl-add-row") {
        rows.push(new Array(rows[0]?.length ?? 3).fill(""));
      } else if (act === "tbl-add-col") {
        for (const r of rows) r.push("");
      } else if (act === "tbl-del-row") {
        const r = Number(tableAct.dataset.row ?? -1);
        if (rows.length > 1 && r >= 0 && r < rows.length) rows.splice(r, 1);
        else if (r >= 0 && r < rows.length) rows[r] = rows[r].map(() => "");
      } else if (act === "tbl-del-col") {
        if ((rows[0]?.length ?? 0) > 1) for (const r of rows) r.pop();
      }
      this.beginStructural();
      block.content = JSON.stringify({ rows });
      this.render();
      this.host.onChange();
      return;
    }

    const openFile = target.closest<HTMLElement>('[data-act="open-file"]');
    if (openFile) {
      const stored = openFile.dataset.stored ?? "";
      if (stored) this.host.openFile(stored);
      return;
    }

    const link = target.closest<HTMLAnchorElement>("a[href]");
    if (link) {
      e.preventDefault();
      const pageId = link.dataset.page;
      if (pageId) {
        this.host.openPage(pageId);
        return;
      }
      const href = link.getAttribute("href") ?? "";
      if (e.ctrlKey || e.metaKey) {
        if (/^(https?:|mailto:)/i.test(href)) this.host.openExternal(href);
      } else if (typeof document.caretRangeFromPoint === "function") {
        const range = document.caretRangeFromPoint(e.clientX, e.clientY);
        if (range) setCaret(range);
      }
      return;
    }

    const checkbox = target.closest<HTMLElement>('[data-act="toggle-todo"]');
    if (checkbox) {
      if (this.readOnly) return;
      this.beginStructural();
      block.checked = !block.checked;
      blockEl.classList.toggle("checked", block.checked);
      checkbox.classList.toggle("checked", block.checked);
      checkbox.setAttribute("aria-checked", String(block.checked));
      checkbox.textContent = block.checked ? "✓" : "";
      this.host.onChange();
      return;
    }

    if (target.closest(".handle-btn")) {
      this.handleHandleClick(block, e.shiftKey);
      return;
    }

    if (target.closest(".page-link")) {
      if (block.refId) this.host.openPage(block.refId);
    }
  }

  private handleHandleClick(block: Block, shift: boolean): void {
    const prevAnchor = this.selectionAnchor;
    if (shift) {
      const a = prevAnchor ? this.indexOf(prevAnchor) : -1;
      const b = this.indexOf(block.id);
      if (a >= 0 && b >= 0) {
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) this.selected.add(this.blocks[i].id);
      } else {
        this.selected.add(block.id);
      }
      if (!this.selectionAnchor) this.selectionAnchor = block.id;
    } else {
      this.selected.clear();
      this.selected.add(block.id);
      this.selectionAnchor = block.id;
    }
    this.syncSelectedClasses();
    this.openMenu(block.id);
  }

  private onPaste(e: ClipboardEvent): void {
    const target = e.target as HTMLElement;
    if (this.readOnly || target.closest(".inline-db-wrap")) return;

    if (target.dataset.eqInput) {
      const blockEl = target.closest<HTMLElement>(".block");
      const block = this.byId(blockEl?.dataset.id);
      if (!block) return;
      this.beforeTypingHistory();
      block.content = (target as HTMLInputElement).value;
      this.host.onChange();
      return;
    }

    if (target.classList.contains("tbl-cell")) {
      const text = e.clipboardData?.getData("text/plain") ?? "";
      e.preventDefault();
      document.execCommand("insertText", false, text.replace(/\r\n?|\n/g, " "));
      return;
    }

    if (!target.classList.contains("block-text")) return;
    const blockEl = target.closest<HTMLElement>(".block");
    const block = this.byId(blockEl?.dataset.id);
    if (!block) return;
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length > 0) {
      e.preventDefault();
      void this.insertFilesAfter(block.id, files);
      return;
    }
    const raw = e.clipboardData?.getData("text/plain") ?? "";
    e.preventDefault();
    if (!raw) return;
    const text = raw.replace(/\r\n?/g, "\n");
    this.beforeTypingHistory();
    if (block.type === "code") {
      insertTextAtCaret(text);
      if (text.endsWith("\n")) this.addCodeSentinel();
    } else {
      document.execCommand("insertHTML", false, text.split("\n").map(escapeHtml).join("<br>"));
    }
    this.syncBlock(block, target);
    if (block.type !== "code") this.updateSlash(block, target);
  }

  private async insertFilesAfter(afterId: string | null, files: File[]): Promise<void> {
    const inserted: Block[] = [];
    for (const file of files) {
      if (file.type.startsWith("image/")) {
        const img = await this.host.saveImageFile(file);
        if (img) {
          inserted.push(makeBlock("image"));
          inserted[inserted.length - 1].content = JSON.stringify({ stored: img.stored, name: img.name });
          inserted[inserted.length - 1].meta = JSON.stringify({ size: file.size });
        }
      } else {
        const f = await this.host.saveDroppedFile(file);
        if (f) {
          inserted.push(makeBlock("file"));
          inserted[inserted.length - 1].content = JSON.stringify({ stored: f.stored, name: f.name, size: f.size });
        }
      }
    }
    if (inserted.length === 0) {
      this.host.onError("Gagal menyalin berkas");
      return;
    }
    this.beginStructural();
    const at = afterId ? this.indexOf(afterId) : this.blocks.length - 1;
    this.blocks.splice(Math.max(0, at) + 1, 0, ...inserted);
    this.render();
    this.host.onChange();
  }

  /** Adds files dropped outside the editor (e.g. on the empty area below blocks). */
  async addFiles(files: File[]): Promise<void> {
    if (this.readOnly || files.length === 0) return;
    const last = this.blocks[this.blocks.length - 1];
    await this.insertFilesAfter(last ? last.id : null, files);
  }

  // ---------------------------------------------------------------- drag & drop blocks

  private clearDragState(): void {
    this.dragIds = [];
    this.dropTarget = null;
    for (const el of Array.from(this.blocksEl.querySelectorAll(".drop-before, .drop-after, .dragging"))) {
      el.classList.remove("drop-before", "drop-after", "dragging");
    }
    this.blocksEl.classList.remove("drop-end");
  }

  private onDragStart(e: DragEvent): void {
    if (this.readOnly) return;
    const target = e.target as HTMLElement;
    const handle = target.closest<HTMLElement>(".handle-btn");
    if (!handle) return;
    const blockEl = handle.closest<HTMLElement>(".block");
    const id = blockEl?.dataset.id;
    if (!id || !e.dataTransfer) return;
    this.dragIds = this.selected.has(id) && this.selected.size > 1
      ? this.blocks.filter((b) => this.selected.has(b.id)).map((b) => b.id)
      : [id];
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
    for (const bid of this.dragIds) this.blockEl(bid)?.classList.add("dragging");
  }

  private onDragOver(e: DragEvent): void {
    if (this.readOnly || !e.dataTransfer) return;
    const hasFiles = Array.from(e.dataTransfer.types).includes("Files");
    if (hasFiles) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      this.markDropTarget(this.findBlockAt(e.target as HTMLElement), e.clientY);
      return;
    }
    if (this.dragIds.length === 0) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const blockEl = (e.target as HTMLElement).closest<HTMLElement>(".block");
    if (blockEl && !this.dragIds.includes(blockEl.dataset.id ?? "")) {
      this.markDropTarget(blockEl, e.clientY);
    } else {
      this.dropTarget = { id: null, where: "end" };
      this.blocksEl.classList.add("drop-end");
    }
    // drop on a dragged block itself is ignored; allow end only when target is empty space
    if (blockEl && this.dragIds.includes(blockEl.dataset.id ?? "")) {
      this.dropTarget = null;
      for (const el of Array.from(this.blocksEl.querySelectorAll(".drop-before, .drop-after"))) {
        el.classList.remove("drop-before", "drop-after");
      }
    }
  }

  private findBlockAt(target: HTMLElement): HTMLElement | null {
    return target.closest<HTMLElement>(".block");
  }

  private markDropTarget(blockEl: HTMLElement | null, clientY: number): void {
    for (const el of Array.from(this.blocksEl.querySelectorAll(".drop-before, .drop-after"))) {
      el.classList.remove("drop-before", "drop-after");
    }
    this.blocksEl.classList.remove("drop-end");
    if (!blockEl) {
      this.dropTarget = { id: null, where: "end" };
      this.blocksEl.classList.add("drop-end");
      return;
    }
    const rect = blockEl.getBoundingClientRect();
    const after = clientY > rect.top + rect.height / 2;
    blockEl.classList.add(after ? "drop-after" : "drop-before");
    this.dropTarget = { id: blockEl.dataset.id ?? null, where: after ? "after" : "before" };
  }

  private onDragLeave(e: DragEvent): void {
    if (!this.blocksEl.contains(e.relatedTarget as Node | null) && !this.blocksEl.contains(e.target as Node)) {
      if (!this.dragIds.length) this.clearDropClasses();
    }
  }

  private clearDropClasses(): void {
    this.dropTarget = null;
    for (const el of Array.from(this.blocksEl.querySelectorAll(".drop-before, .drop-after"))) {
      el.classList.remove("drop-before", "drop-after");
    }
    this.blocksEl.classList.remove("drop-end");
  }

  private onDrop(e: DragEvent): void {
    if (this.readOnly || !e.dataTransfer) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files ?? []);
    const target = this.dropTarget;
    this.clearDropClasses();
    if (files.length > 0) {
      this.clearDragState();
      void this.insertFilesAfter(target?.where === "before" ? this.previousId(target.id) : target?.id ?? null, files);
      return;
    }
    if (this.dragIds.length === 0) return;
    const dragged = [...this.dragIds];
    this.dragIds = [];
    if (!target) return;
    if (target.id && dragged.includes(target.id)) return;
    this.beginStructural();
    const moving = dragged
      .map((id) => this.byId(id))
      .filter((b): b is Block => Boolean(b))
      .map((b) => ({ ...b }));
    this.blocks = this.blocks.filter((b) => !dragged.includes(b.id));
    let insertAt: number;
    if (!target.id) insertAt = this.blocks.length;
    else {
      const idx = this.blocks.findIndex((b) => b.id === target.id);
      if (idx < 0) insertAt = this.blocks.length;
      else insertAt = target.where === "after" ? idx + 1 : idx;
    }
    this.blocks.splice(insertAt, 0, ...moving);
    this.selected.clear();
    this.selectionAnchor = null;
    this.closeMenu();
    this.render();
    this.host.onChange();
  }

  private previousId(id: string | null): string | null {
    if (!id) return null;
    const idx = this.indexOf(id);
    if (idx <= 0) return null;
    return this.blocks[idx - 1]?.id ?? null;
  }

  // ---------------------------------------------------------------- popovers check on selection

  private schedulePopoverCheck(): void {
    window.setTimeout(() => {
      if (this.readOnly) return;
      const sel = window.getSelection();
      const range = caretRange();
      if (!sel || !sel.isCollapsed || !range) {
        this.closeSlash();
        this.closeMention();
        return;
      }
      const textEl = textElOf(range.startContainer);
      const blockEl = textEl?.closest<HTMLElement>(".block");
      const block = this.byId(blockEl?.dataset.id);
      if (!textEl || !block || block.type === "code" || !this.blocksEl.contains(textEl)) {
        this.closeSlash();
        this.closeMention();
        return;
      }
      this.updateSlash(block, textEl);
    }, 0);
  }

  // ---------------------------------------------------------------- slash menu

  private updateSlash(block: Block, textEl: HTMLElement): void {
    const sel = window.getSelection();
    const range = caretRange();
    if (!sel || !sel.isCollapsed || !range || !textEl.contains(range.startContainer)) {
      this.closeSlash();
      this.closeMention();
      return;
    }
    const before = document.createRange();
    before.selectNodeContents(textEl);
    before.setEnd(range.startContainer, range.startOffset);
    const beforeText = normalizeNbsp(before.toString());

    const mentionMatch = mentionQuery(beforeText);
    if (mentionMatch !== null) {
      this.closeSlash();
      const q = mentionMatch.toLowerCase();
      const items = this.host
        .getPages()
        .filter((p) => isPageVisible(this.host.getPages(), p) && p.id !== this.pageId)
        .filter((p) => (p.title.trim() || "Tanpa judul").toLowerCase().includes(q))
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.position - b.position)
        .slice(0, 8);
      if (items.length === 0) {
        this.closeMention();
        return;
      }
      const same = this.mention.open && this.mention.blockId === block.id && this.mention.query === mentionMatch;
      this.mention = {
        open: true,
        blockId: block.id,
        query: mentionMatch,
        items,
        active: same ? Math.min(this.mention.active, items.length - 1) : 0,
      };
      this.renderMentionItems();
      this.positionPopover(this.mentionEl, range);
      return;
    }
    this.closeMention();

    const query = slashQuery(beforeText);
    if (query === null) {
      this.closeSlash();
      return;
    }
    const sameCommand = this.slash.open && this.slash.blockId === block.id && this.slash.query === query;
    const items = filterCommands(query);
    this.slash = {
      open: true,
      blockId: block.id,
      query,
      items,
      active: sameCommand ? Math.min(this.slash.active, Math.max(items.length - 1, 0)) : 0,
    };
    this.renderSlashItems();
    this.positionPopover(this.slashEl, range);
  }

  private positionPopover(el: HTMLElement, range: Range | null): void {
    const caret = range?.getBoundingClientRect() ?? new DOMRect(0, 0, 0, 0);
    let anchor = caret;
    if ((caret.width === 0 && caret.height === 0 && caret.top === 0) || (caret.left === 0 && caret.top === 0)) {
      const blockEl = textElOf(range?.startContainer ?? document.body)?.closest<HTMLElement>(".block");
      const textEl = blockEl?.querySelector<HTMLElement>(".block-text");
      if (textEl) anchor = textEl.getBoundingClientRect();
    }
    el.hidden = false;
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    let left = anchor.left;
    let top = anchor.bottom + 6;
    if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
    left = Math.max(8, left);
    if (top + height > window.innerHeight - 8) top = Math.max(8, anchor.top - height - 6);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  private renderSlashItems(): void {
    if (this.slash.items.length === 0) {
      this.slashEl.innerHTML = `<div class="slash-empty">Tidak ada blok yang cocok</div>`;
      return;
    }
    this.slashEl.innerHTML = this.slash.items
      .map(
        (item, i) => `
        <button type="button" class="slash-item${i === this.slash.active ? " active" : ""}" data-index="${i}">
          <span class="slash-icon">${escapeHtml(item.icon)}</span>
          <span class="slash-text">
            <span class="slash-label">${escapeHtml(item.label)}</span>
            <span class="slash-hint">${escapeHtml(item.hint)}</span>
          </span>
        </button>`,
      )
      .join("");
  }

  private wireSlash(): void {
    this.slashEl.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement).closest(".slash-item")) e.preventDefault();
    });
    this.slashEl.addEventListener("click", (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>(".slash-item");
      if (!item) return;
      void this.chooseSlashIndex(Number(item.dataset.index));
    });
    this.slashEl.addEventListener("mousemove", (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>(".slash-item");
      if (!item) return;
      const idx = Number(item.dataset.index);
      if (idx !== this.slash.active) {
        this.slash.active = idx;
        this.renderSlashItems();
      }
    });
  }

  private closeSlash(): void {
    if (!this.slash.open) return;
    this.slash.open = false;
    this.slash.blockId = null;
    this.slash.items = [];
    this.slashEl.hidden = true;
  }

  private renderMentionItems(): void {
    this.mentionEl.innerHTML = this.mention.items
      .map(
        (page, i) => `
        <button type="button" class="slash-item${i === this.mention.active ? " active" : ""}" data-index="${i}">
          <span class="slash-icon">${escapeHtml(page.icon || "📄")}</span>
          <span class="slash-text">
            <span class="slash-label">${escapeHtml(page.title.trim() || "Tanpa judul")}</span>
            <span class="slash-hint">Sebut halaman ini</span>
          </span>
        </button>`,
      )
      .join("");
  }

  private wireMention(): void {
    this.mentionEl.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement).closest(".slash-item")) e.preventDefault();
    });
    this.mentionEl.addEventListener("click", (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>(".slash-item");
      if (!item) return;
      this.chooseMentionIndex(Number(item.dataset.index));
    });
  }

  private closeMention(): void {
    if (!this.mention.open) return;
    this.mention.open = false;
    this.mention.blockId = null;
    this.mention.items = [];
    this.mentionEl.hidden = true;
  }

  private chooseMentionIndex(index: number): void {
    const page = this.mention.items[index];
    const blockId = this.mention.blockId;
    const query = this.mention.query;
    this.closeMention();
    if (!page || !blockId) return;
    const block = this.byId(blockId);
    const textEl = this.textEl(blockId);
    if (!block || !textEl || this.readOnly) return;
    const caretOffset = textOffsetAtCaret(textEl);
    const deleteCount = 1 + query.length;
    if (caretOffset < deleteCount) return;
    this.beginStructural();
    const range = rangeFromTextOffsets(textEl, caretOffset - deleteCount, caretOffset);
    range.deleteContents();
    setCaret(range);
    textEl.focus();
    const label = `${page.icon || "📄"} ${page.title.trim() || "Tanpa judul"}`;
    const html = `<a href="page://${page.id}" data-page="${page.id}">${escapeHtml(label)}</a>&nbsp;`;
    document.execCommand("insertHTML", false, html);
    this.syncBlock(block, textEl);
  }

  private async chooseSlashIndex(index: number): Promise<void> {
    const item = this.slash.items[index];
    const blockId = this.slash.blockId;
    const query = this.slash.query;
    if (!item || !blockId) return;
    const block = this.byId(blockId);
    const textEl = this.textEl(blockId);
    this.closeSlash();
    if (!block || !textEl) return;

    const caretOffset = textOffsetAtCaret(textEl);
    const deleteCount = 1 + query.length;
    const sel = window.getSelection();
    if (sel && caretOffset >= deleteCount) {
      const range = rangeFromTextOffsets(textEl, caretOffset - deleteCount, caretOffset);
      range.deleteContents();
      setCaret(range);
    }
    block.content = block.type === "code" ? readCode(textEl) : sanitizeHtml(textEl.innerHTML);
    textEl.dataset.empty = String(isEmptyText(textEl));
    const remainingEmpty = isEmptyText(textEl);
    await this.applySlashCommand(block, item.id, remainingEmpty);
  }

  private async applySlashCommand(block: Block, command: CommandId, remainingEmpty: boolean): Promise<void> {
    const index = this.indexOf(block.id);
    if (index < 0 || this.readOnly) return;

    if (command === "delete") {
      this.beginStructural();
      if (this.blocks.length <= 1) {
        block.type = "paragraph";
        block.content = "";
        block.checked = false;
        block.depth = 0;
        block.meta = "";
      } else {
        this.blocks.splice(index, 1);
      }
      const target = this.blocks[Math.min(index, this.blocks.length - 1)];
      this.render();
      if (target) this.focusAtEnd(target.id);
      this.host.onChange();
      return;
    }

    if (command === "divider") {
      this.beginStructural();
      const divider = makeBlock("divider");
      const paragraph = makeBlock("paragraph");
      if (remainingEmpty) this.blocks.splice(index, 1, divider, paragraph);
      else this.blocks.splice(index + 1, 0, divider, paragraph);
      this.render();
      this.focusBlock(paragraph.id, "start");
      this.host.onChange();
      return;
    }

    if (command === "page") {
      if (!this.pageId) return;
      let page: Page;
      try {
        page = await this.host.createSubpage(this.pageId);
      } catch {
        this.host.onError("Gagal membuat sub-halaman");
        return;
      }
      this.beginStructural();
      const pageBlock = makeBlock("page");
      pageBlock.refId = page.id;
      const paragraph = makeBlock("paragraph");
      if (remainingEmpty) this.blocks.splice(index, 1, pageBlock, paragraph);
      else this.blocks.splice(index + 1, 0, pageBlock, paragraph);
      this.render();
      this.focusBlock(paragraph.id, "start");
      this.host.onChange();
      return;
    }

    if (command === "image" || command === "file") {
      const picked = command === "image" ? await this.host.pickImage() : await this.host.pickFile();
      if (!picked) {
        this.render();
        this.focusAtEnd(block.id);
        return;
      }
      this.beginStructural();
      const media = makeBlock(command);
      media.content = command === "image"
        ? JSON.stringify({ stored: (picked as PickedImage).stored, name: (picked as PickedImage).name })
        : JSON.stringify({ stored: (picked as PickedFile).stored, name: (picked as PickedFile).name, size: (picked as PickedFile).size });
      const paragraph = makeBlock("paragraph");
      if (remainingEmpty) this.blocks.splice(index, 1, media, paragraph);
      else this.blocks.splice(index + 1, 0, media, paragraph);
      this.render();
      this.focusBlock(paragraph.id, "start");
      this.host.onChange();
      return;
    }

    if (command === "date" || command === "table" || command === "bookmark" || command === "equation" || command === "toc") {
      this.beginStructural();
      const fresh: Block = remainingEmpty ? makeBlock(command) : block;
      fresh.type = command;
      if (command === "date") {
        fresh.content = formatDateId(todayIso());
        fresh.meta = JSON.stringify({ date: todayIso() });
      } else if (command === "table") {
        fresh.content = JSON.stringify({ rows: [["", "", ""], ["", "", ""]] });
        fresh.meta = "";
      } else if (command === "bookmark") {
        fresh.content = JSON.stringify({ url: "", title: "", editing: true });
        fresh.meta = "";
      } else if (command === "equation") {
        fresh.content = "";
        fresh.meta = "";
      } else {
        fresh.content = "";
        fresh.meta = "";
      }
      fresh.checked = false;
      fresh.collapsed = false;
      fresh.refId = null;
      fresh.lang = "";
      fresh.depth = 0;
      if (remainingEmpty) {
        const paragraph = makeBlock("paragraph");
        this.blocks.splice(index, 1, fresh, paragraph);
        if (command === "equation") this.editingEquationId = fresh.id;
        this.render();
        if (command === "bookmark") {
          this.blockEl(fresh.id)?.querySelector<HTMLInputElement>("input[name='url']")?.focus();
        } else if (command === "equation") {
          this.blockEl(fresh.id)?.querySelector<HTMLTextAreaElement>("[data-eq-input]")?.focus();
        } else {
          this.focusBlock(paragraph.id, "start");
        }
      } else {
        if (command === "equation") this.editingEquationId = fresh.id;
        this.render();
        if (command === "equation") {
          this.blockEl(fresh.id)?.querySelector<HTMLTextAreaElement>("[data-eq-input]")?.focus();
        }
      }
      this.host.onChange();
      return;
    }

    this.beginStructural();
    this.convertBlock(block, command, false);
    this.render();
    this.focusBlock(block.id, command === "code" ? "start" : "end");
    this.host.onChange();
  }

  /** Converts a text-ish block to another text-ish type in place. */
  private convertBlock(block: Block, target: BlockType, push = true): void {
    if (push) this.beginStructural();
    const wasText = TEXT_TYPES.has(block.type);
    const plain = this.blockPlainText(block);
    if (target === "code") {
      block.content = wasText ? htmlToPlain(block.content) : plain;
      block.lang = block.lang && block.type === "code" ? block.lang : "text";
    } else {
      block.content = wasText ? block.content : escapeHtml(plain);
      block.lang = "";
    }
    if (target === "callout") {
      if (!parseJson<{ emoji?: string }>(block.meta)?.emoji) block.meta = JSON.stringify({ emoji: "💡" });
    } else if (block.type === "callout") {
      block.meta = "";
    }
    if (target !== "toggle") block.collapsed = false;
    if (!isIndentableType(target)) block.depth = 0;
    block.checked = false;
    block.refId = null;
    block.type = target;
  }

  // ---------------------------------------------------------------- block menu

  private openMenu(blockId: string): void {
    this.closeSlash();
    this.closeMention();
    const btn = this.blockEl(blockId)?.querySelector<HTMLElement>(".handle-btn");
    if (!btn) return;
    this.menuBlockId = blockId;
    const count = this.selected.size > 1 ? this.selected.size : 1;
    const hasClip = Boolean(localStorage.getItem(CLIPBOARD_KEY));
    let html = "";
    if (count > 1) {
      html += `<div class="menu-label">${count} blok dipilih</div>`;
    }
    html += BLOCK_MENU_ITEMS.map((item) => {
      let disabled = false;
      if (count > 1 && (item.action === "insert-below" || item.action === "move-up" || item.action === "move-down")) disabled = true;
      if (item.action === "paste" && !hasClip) disabled = true;
      return `<button type="button" class="menu-item" data-action="${item.action}"${disabled ? " disabled" : ""}>${escapeHtml(item.label)}</button>`;
    }).join("");
    if (count === 1) {
      const curMeta = blockMetaObj(this.byId(blockId)?.meta ?? "");
      const curBg = typeof curMeta.bg === "string" ? curMeta.bg : "";
      const curFg = typeof curMeta.fg === "string" ? curMeta.fg : "";
      html += `<div class="menu-sep"></div><div class="menu-label">Warna latar blok</div><div class="menu-colors">`;
      html += BLOCK_BG_COLORS.map(
        (c) => `<button type="button" class="menu-color-dot${curBg === c.id ? " active" : ""}" data-action="set-bg" data-color="${c.id}" title="Latar ${c.label}" style="--dot:${c.dot}">${c.id === "" ? "∅" : ""}</button>`,
      ).join("");
      html += `</div><div class="menu-label">Warna teks blok</div><div class="menu-colors">`;
      html += BLOCK_BG_COLORS.map(
        (c) => `<button type="button" class="menu-color-dot fg${curFg === c.id ? " active" : ""}" data-action="set-fg" data-color="${c.id}" title="Teks ${c.label}" style="--dot:${c.dot}">A</button>`,
      ).join("");
      html += `</div><div class="menu-sep"></div><div class="menu-label">Ubah menjadi</div><div class="menu-turn">`;
      html += TURN_INTO.map((t) => `<button type="button" class="menu-item menu-turn-item" data-action="turn-into" data-type="${t.type}">${escapeHtml(t.label)}</button>`).join("");
      html += `</div>`;
    }
    this.menuEl.innerHTML = html;
    this.menuEl.hidden = false;
    const rect = btn.getBoundingClientRect();
    const width = this.menuEl.offsetWidth;
    const height = this.menuEl.offsetHeight;
    let left = rect.left;
    let top = rect.bottom + 4;
    if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
    if (top + height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - height - 8);
    this.menuEl.style.left = `${Math.max(8, left)}px`;
    this.menuEl.style.top = `${top}px`;
  }

  private closeMenu(): void {
    this.menuEl.hidden = true;
    this.menuBlockId = null;
  }

  private wireMenu(): void {
    this.menuEl.addEventListener("mousedown", (e) => e.preventDefault());
    this.menuEl.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
      if (!btn || btn.disabled) return;
      this.menuAction(btn.dataset.action ?? "", btn.dataset.type as BlockType | undefined, btn.dataset.color);
    });
  }

  private selectedIndices(): number[] {
    return this.blocks.map((b, i) => ({ b, i })).filter(({ b }) => this.selected.has(b.id)).map(({ i }) => i);
  }

  private menuAction(action: string, type?: BlockType, color?: string): void {
    const id = this.menuBlockId;
    this.closeMenu();
    const block = this.byId(id ?? undefined);
    if (!block || !id) return;
    const index = this.indexOf(id);
    const multi = this.selected.size > 1 && this.selected.has(id);
    const indices = multi ? this.selectedIndices() : [index];
    const clearSelection = () => {
      this.selected.clear();
      this.selectionAnchor = null;
    };

    if (action === "set-bg" || action === "set-fg") {
      this.beginStructural();
      const key = action === "set-bg" ? "bg" : "fg";
      for (const i of indices) {
        const b = this.blocks[i];
        const m = blockMetaObj(b.meta);
        if (color) m[key] = color;
        else delete m[key];
        b.meta = Object.keys(m).length > 0 ? JSON.stringify(m) : "";
      }
      this.render();
      this.host.onChange();
      return;
    }

    if (action === "insert-below") {
      clearSelection();
      this.insertParagraphAfter(index);
      return;
    }
    if (action === "copy") {
      const picked = indices.map((i) => ({ ...this.blocks[i] }));
      try {
        localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(picked));
      } catch {
        this.host.onError("Gagal menyalin blok");
        return;
      }
      this.host.onError(picked.length > 1 ? `${picked.length} blok disalin` : "Blok disalin");
      return;
    }
    if (action === "paste") {
      let pasted: Block[] = [];
      try {
        const raw = JSON.parse(localStorage.getItem(CLIPBOARD_KEY) ?? "[]") as Block[];
        pasted = normalizeBlocks(Array.isArray(raw) ? raw : []);
      } catch {
        pasted = [];
      }
      if (pasted.length === 0) return;
      const fresh = withFreshIds(pasted);
      const at = Math.max(...indices);
      this.beginStructural();
      this.blocks.splice(at + 1, 0, ...fresh);
      clearSelection();
      this.render();
      this.host.onChange();
      return;
    }
    if (action === "duplicate") {
      const clones = indices.map((i) => ({ ...this.blocks[i], id: uid() }));
      const at = Math.max(...indices);
      this.beginStructural();
      this.blocks.splice(at + 1, 0, ...clones);
      clearSelection();
      this.render();
      this.host.onChange();
      return;
    }
    if (action === "move-up" || action === "move-down") {
      if (multi) return;
      const other = action === "move-up" ? index - 1 : index + 1;
      if (other < 0 || other >= this.blocks.length) return;
      this.beginStructural();
      [this.blocks[index], this.blocks[other]] = [this.blocks[other], this.blocks[index]];
      clearSelection();
      this.render();
      this.host.onChange();
      return;
    }
    if (action === "delete") {
      this.beginStructural();
      const remove = new Set(indices);
      this.blocks = this.blocks.filter((_, i) => !remove.has(i));
      if (this.blocks.length === 0) this.blocks.push(makeBlock("paragraph"));
      const target = this.blocks[Math.min(Math.min(...indices), this.blocks.length - 1)];
      clearSelection();
      this.render();
      if (target) this.focusAtEnd(target.id);
      this.host.onChange();
      return;
    }
    if (action === "turn-into" && type) {
      if (multi || block.type === type) {
        clearSelection();
        return;
      }
      this.convertBlock(block, type, true);
      clearSelection();
      this.render();
      this.focusAtEnd(block.id);
      this.host.onChange();
    }
  }

  // ---------------------------------------------------------------- find & replace

  private clearFindHighlights(): void {
    const registry = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    if (registry) {
      registry.delete("ennoia-find");
      registry.delete("ennoia-find-active");
    }
  }

  private findableText(block: Block): string {
    if (block.type === "code") return block.content;
    if (TEXT_TYPES.has(block.type)) return htmlToPlain(block.content);
    return "";
  }

  private rangeForMatch(match: FindMatch): Range | null {
    const el = this.textEl(match.blockId);
    if (!el) return null;
    return rangeFromTextOffsets(el, match.start, match.end);
  }

  private updateFind(reset: boolean): void {
    const query = this.findQuery;
    this.clearFindHighlights();
    if (!query) {
      this.findMatches = [];
      this.findIndex = 0;
      this.host.onFindChange(0, -1);
      return;
    }
    const lower = query.toLowerCase();
    const hidden = this.hiddenIds();
    const matches: FindMatch[] = [];
    for (const block of this.blocks) {
      if (hidden.has(block.id)) continue;
      const text = this.findableText(block);
      if (!text) continue;
      const hay = text.toLowerCase();
      let from = 0;
      while (from <= hay.length - lower.length) {
        const at = hay.indexOf(lower, from);
        if (at < 0) break;
        matches.push({ blockId: block.id, start: at, end: at + lower.length });
        from = at + Math.max(1, lower.length);
      }
    }
    this.findMatches = matches;
    if (reset || this.findIndex >= matches.length || this.findIndex < 0) this.findIndex = 0;
    this.applyFindHighlights();
    this.host.onFindChange(matches.length, matches.length ? this.findIndex : -1);
  }

  private applyFindHighlights(): void {
    const HighlightCtor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
    const registry = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    if (!HighlightCtor || !registry) return;
    const ranges: Range[] = [];
    for (const match of this.findMatches) {
      const r = this.rangeForMatch(match);
      if (r) ranges.push(r);
    }
    if (ranges.length > 0) registry.set("ennoia-find", new HighlightCtor(...ranges));
    const active = this.findMatches[this.findIndex];
    const activeRange = active ? this.rangeForMatch(active) : null;
    if (activeRange) registry.set("ennoia-find-active", new HighlightCtor(activeRange));
  }

  private scrollToActiveMatch(): void {
    const active = this.findMatches[this.findIndex];
    if (!active) return;
    const el = this.blockEl(active.blockId);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  getFindInfo(): { count: number; index: number } {
    return { count: this.findMatches.length, index: this.findIndex };
  }

  setFindQuery(query: string): void {
    this.findQuery = query;
    this.findIndex = 0;
    this.updateFind(true);
    if (this.findMatches.length > 0) this.scrollToActiveMatch();
  }

  findStep(dir: 1 | -1): void {
    if (!this.findQuery) return;
    this.updateFind(false);
    if (this.findMatches.length === 0) return;
    this.findIndex = (this.findIndex + dir + this.findMatches.length) % this.findMatches.length;
    this.applyFindHighlights();
    this.host.onFindChange(this.findMatches.length, this.findIndex);
    this.scrollToActiveMatch();
  }

  /** Replaces the active match or every match; returns how many were replaced. */
  replaceMatches(replacement: string, all: boolean, advance = true): number {
    if (this.readOnly || !this.findQuery) return 0;
    this.updateFind(false);
    if (this.findMatches.length === 0) return 0;
    this.beginStructural();
    const byBlock = new Map<string, FindMatch[]>();
    const targets = all ? this.findMatches : [this.findMatches[this.findIndex]];
    for (const match of targets) {
      const list = byBlock.get(match.blockId) ?? [];
      list.push(match);
      byBlock.set(match.blockId, list);
    }
    let replaced = 0;
    const hidden = this.hiddenIds();
    for (const [blockId, matches] of byBlock) {
      const block = this.byId(blockId);
      if (!block) continue;
      if (block.type === "code") {
        let content = block.content;
        for (const m of [...matches].sort((a, b) => b.start - a.start)) {
          content = content.slice(0, m.start) + replacement + content.slice(m.end);
          replaced++;
        }
        block.content = content;
        continue;
      }
      const el = hidden.has(blockId) || !this.textEl(blockId) ? null : this.textEl(blockId);
      if (!el) continue;
      for (const m of [...matches].sort((a, b) => b.end - a.end)) {
        const range = rangeFromTextOffsets(el, m.start, m.end);
        range.deleteContents();
        range.insertNode(document.createTextNode(replacement));
        replaced++;
      }
      block.content = sanitizeHtml(el.innerHTML);
    }
    this.focusedCodeId = null;
    this.render();
    this.host.onChange();
    this.updateFind(true);
    if (advance && this.findMatches.length > 0) this.scrollToActiveMatch();
    return replaced;
  }

  clearFind(): void {
    this.findQuery = "";
    this.findMatches = [];
    this.findIndex = 0;
    this.clearFindHighlights();
    this.host?.onFindChange(0, -1);
  }

  // ---------------------------------------------------------------- doc-level handlers

  private onDocMouseDown(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (!target.closest(".block-menu") && !target.closest(".handle-btn")) {
      this.closeMenu();
      if (this.selected.size > 0) {
        this.selected.clear();
        this.selectionAnchor = null;
        this.syncSelectedClasses();
      }
    }
    if (!target.closest(".mention-menu") && !target.closest(".block-text")) this.closeMention();
    if (!target.closest(".format-bar") && !target.closest(".block-text") && !this.barEl.hidden) {
      this.hideBar();
    }
  }

  private onDocKeyDown(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      this.closeMenu();
      this.closeSlash();
      this.closeMention();
      if (!this.barEl.hidden) this.hideBar();
    }
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || this.readOnly || !this.pageId || this.blocksEl.offsetParent === null) return;
    const active = document.activeElement;
    const isSidePeek = Boolean(this.blocksEl.closest("#side-peek"));
    const inEditor =
      this.blocksEl.contains(active) ||
      (!isSidePeek && (!active || active === document.body));
    if (!inEditor) return;
    const key = e.key.toLowerCase();
    if (key === "z" && !e.shiftKey) {
      e.preventDefault();
      this.undo();
    } else if ((key === "z" && e.shiftKey) || key === "y") {
      e.preventDefault();
      this.redo();
    }
  }

  // ---------------------------------------------------------------- format bar

  private scheduleBar(): void {
    if (this.barTimer !== null) return;
    this.barTimer = window.setTimeout(() => {
      this.barTimer = null;
      this.updateBar();
    }, 0);
  }

  private updateBar(): void {
    if (this.keepBar) return;
    const sel = window.getSelection();
    const range = caretRange();
    if (!sel || !range || sel.isCollapsed) {
      this.hideBar();
      return;
    }
    const startText = textElOf(range.startContainer);
    const endText = textElOf(range.endContainer);
    if (
      !startText ||
      startText !== endText ||
      startText.classList.contains("block-code") ||
      !this.blocksEl.contains(startText) ||
      range.toString().trim() === "" ||
      this.readOnly
    ) {
      this.hideBar();
      return;
    }
    this.activeTextEl = startText;
    this.barEl.hidden = false;
    for (const btn of Array.from(this.barEl.querySelectorAll<HTMLElement>("button[data-fmt]"))) {
      const cmd = btn.dataset.fmt ?? "";
      let active = false;
      if (["bold", "italic", "underline", "strikeThrough"].includes(cmd)) {
        try {
          active = document.queryCommandState(cmd);
        } catch {
          active = false;
        }
      }
      btn.classList.toggle("active", active);
    }
    this.positionBar(range.getBoundingClientRect());
  }

  private positionBar(rect: DOMRect): void {
    const width = this.barEl.offsetWidth;
    const height = this.barEl.offsetHeight;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = rect.top - height - 8;
    if (top < 8) top = rect.bottom + 8;
    this.barEl.style.left = `${left}px`;
    this.barEl.style.top = `${top}px`;
  }

  private hideBar(): void {
    if (this.barEl.hidden) return;
    this.barEl.hidden = true;
    const linkRow = this.barEl.querySelector<HTMLElement>(".fb-link");
    if (linkRow) linkRow.hidden = true;
    this.keepBar = false;
    this.activeTextEl = null;
    this.savedRange = null;
  }

  private wireBar(): void {
    this.barEl.addEventListener("mousedown", (e) => {
      const target = e.target as HTMLElement;
      if (target.closest(".fb-btn")) e.preventDefault();
      if (target.closest(".fb-color")) {
        this.savedRange = caretRange()?.cloneRange() ?? null;
        this.keepBar = true;
      }
    });
    this.barEl.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("button[data-fmt]");
      if (btn) this.applyFormat(btn.dataset.fmt ?? "");
    });
    const colorInput = this.barEl.querySelector<HTMLInputElement>(".fb-color");
    colorInput?.addEventListener("input", () => {
      if (!this.savedRange) return;
      this.keepBar = false;
      if (!this.restoreSavedRange()) return;
      this.applyFormat("foreColor", colorInput.value);
    });
    const input = this.barEl.querySelector<HTMLInputElement>(".fb-link-input");
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.applyLink(input.value);
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.cancelLink();
      }
    });
  }

  private applyFormat(cmd: string, value?: string): void {
    if (this.readOnly) return;
    if (cmd === "link") {
      this.showLinkRow();
      return;
    }
    if (cmd === "math") {
      if (this.activeTextEl) {
        this.barEl.hidden = true;
        this.triggerInlineMathShortcut(this.activeTextEl);
      }
      return;
    }
    if (cmd === "speak") {
      const selected = window.getSelection()?.toString().trim() ?? "";
      if (selected) this.host.onSpeak?.(selected);
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    if (cmd === "code") {
      document.execCommand("insertHTML", false, `<code>${escapeHtml(sel.toString())}</code>`);
    } else if (cmd === "hiliteColor") {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("hiliteColor", false, value ?? "#fef08a");
    } else if (cmd === "foreColor") {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("foreColor", false, value ?? "#e11d48");
    } else {
      document.execCommand(cmd, false);
    }
    this.afterFormatChange();
  }

  private afterFormatChange(): void {
    const el = this.activeTextEl;
    const blockEl = el?.closest<HTMLElement>(".block");
    const block = this.byId(blockEl?.dataset.id);
    if (el && block) {
      block.content = sanitizeHtml(el.innerHTML);
      el.dataset.empty = String(isEmptyText(el));
      this.beforeTypingHistory();
      this.host.onChange();
    }
    const range = caretRange();
    if (range) this.positionBar(range.getBoundingClientRect());
  }

  private showLinkRow(): void {
    const range = caretRange();
    if (!range || range.collapsed || !this.activeTextEl) return;
    this.savedRange = range.cloneRange();
    this.keepBar = true;
    const row = this.barEl.querySelector<HTMLElement>(".fb-link");
    const input = this.barEl.querySelector<HTMLInputElement>(".fb-link-input");
    if (!row || !input) return;
    row.hidden = false;
    input.value = "";
    input.focus();
    this.positionBar(this.savedRange.getBoundingClientRect());
  }

  private restoreSavedRange(): HTMLElement | null {
    const el = this.activeTextEl;
    const range = this.savedRange;
    if (!el || !range) return null;
    el.focus();
    setCaret(range);
    return el;
  }

  private cancelLink(): void {
    const row = this.barEl.querySelector<HTMLElement>(".fb-link");
    if (row) row.hidden = true;
    this.keepBar = false;
    this.restoreSavedRange();
    this.updateBar();
  }

  private applyLink(raw: string): void {
    const row = this.barEl.querySelector<HTMLElement>(".fb-link");
    if (row) row.hidden = true;
    this.keepBar = false;
    let url = raw.trim();
    if (!url) {
      this.cancelLink();
      return;
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) {
      url = !url.includes("/") && url.includes("@") ? `mailto:${url}` : `https://${url}`;
    }
    if (!/^(https?:|mailto:)/i.test(url)) {
      this.host.onError("Tautan hanya mendukung http, https, atau mailto");
      this.restoreSavedRange();
      this.updateBar();
      return;
    }
    if (!this.restoreSavedRange()) return;
    document.execCommand("createLink", false, url);
    this.afterFormatChange();
    this.updateBar();
  }

  // ---------------------------------------------------------------- inline math popover & live $...$ conversion

  private makeMathSpan(tex: string): HTMLSpanElement {
    const span = document.createElement("span");
    span.className = "math-inline";
    span.contentEditable = "false";
    span.setAttribute("data-tex", tex);
    span.title = "Klik untuk ubah rumus LaTeX";
    span.innerHTML = renderKatexHtml(tex, false) || escapeHtml(tex);
    return span;
  }

  private tryConvertInlineMathAtCaret(block: Block, textEl: HTMLElement): boolean {
    const range = caretRange();
    if (!range || !range.collapsed || range.startContainer.nodeType !== Node.TEXT_NODE) return false;
    const node = range.startContainer as Text;
    if (!textEl.contains(node)) return false;
    const before = normalizeNbsp(node.data.slice(0, range.startOffset));
    // Trigger on "$$tex$$ " or "$tex$ " followed by a trailing space
    const m = /(?:\$\$([^$\n]+)\$\$|\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$) $/.exec(before);
    if (!m) return false;
    const tex = (m[1] ?? m[2] ?? "").trim();
    if (!tex) return false;
    const matchStart = range.startOffset - m[0].length;
    const afterText = node.data.slice(range.startOffset);
    const prefixText = node.data.slice(0, matchStart);
    this.beginStructural();

    const parent = node.parentNode;
    if (!parent) return false;
    const beforeNode = document.createTextNode(prefixText);
    const span = this.makeMathSpan(tex);
    const afterNode = document.createTextNode(`\u00a0${afterText}`);
    parent.insertBefore(beforeNode, node);
    parent.insertBefore(span, node);
    parent.insertBefore(afterNode, node);
    node.remove();

    const nextRange = document.createRange();
    nextRange.setStart(afterNode, 1);
    nextRange.collapse(true);
    setCaret(nextRange);

    this.syncBlock(block, textEl);
    return true;
  }

  private triggerInlineMathShortcut(textEl: HTMLElement): void {
    const blockEl = textEl.closest<HTMLElement>(".block");
    const block = this.byId(blockEl?.dataset.id);
    if (!blockEl || !block) return;
    const range = caretRange();
    if (!range || !textEl.contains(range.commonAncestorContainer)) return;

    if (!range.collapsed) {
      const selectedText = range.toString().trim().replace(/^\$+|\$+$/g, "").trim();
      if (selectedText) {
        this.beginStructural();
        range.deleteContents();
        const span = this.makeMathSpan(selectedText);
        const space = document.createTextNode("\u00a0");
        range.insertNode(space);
        range.insertNode(span);
        const nextRange = document.createRange();
        nextRange.setStartAfter(space);
        nextRange.collapse(true);
        setCaret(nextRange);
        this.syncBlock(block, textEl);
        return;
      }
    }
    this.openMathPopAtCaret(range.cloneRange(), blockEl);
  }

  private wireMathPop(): void {
    const input = this.mathPopEl.querySelector<HTMLInputElement>(".mp-input")!;
    const preview = this.mathPopEl.querySelector<HTMLElement>(".mp-preview")!;
    const updatePreview = () => {
      const tex = input.value.trim();
      preview.innerHTML = tex
        ? renderKatexHtml(tex, false)
        : `<span class="mp-empty">Pratinjau rumus muncul di sini</span>`;
    };
    input.addEventListener("input", updatePreview);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.commitMathPop();
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.closeMathPop();
      }
    });
    this.mathPopEl.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-mp]");
      if (!btn) return;
      if (btn.dataset.mp === "done") this.commitMathPop();
      else if (btn.dataset.mp === "del") this.deleteMathPop();
    });
    document.addEventListener("mousedown", (e) => {
      if (this.mathPopEl.hidden) return;
      const t = e.target as Node;
      if (!this.mathPopEl.contains(t) && t !== this.editingMathSpan) {
        this.commitMathPop();
      }
    });
  }

  private positionMathPop(anchorRect: DOMRect): void {
    this.mathPopEl.hidden = false;
    const width = this.mathPopEl.offsetWidth || 380;
    const height = this.mathPopEl.offsetHeight || 110;
    let left = anchorRect.left;
    let top = anchorRect.bottom + 6;
    if (left + width > window.innerWidth - 10) left = window.innerWidth - width - 10;
    if (top + height > window.innerHeight - 10) top = Math.max(10, anchorRect.top - height - 6);
    this.mathPopEl.style.left = `${Math.max(10, left)}px`;
    this.mathPopEl.style.top = `${top}px`;
  }

  private openMathPopForSpan(span: HTMLElement, blockEl: HTMLElement): void {
    this.editingMathSpan = span;
    this.mathInsertRange = null;
    this.mathInsertBlockEl = blockEl;
    const input = this.mathPopEl.querySelector<HTMLInputElement>(".mp-input")!;
    const preview = this.mathPopEl.querySelector<HTMLElement>(".mp-preview")!;
    const delBtn = this.mathPopEl.querySelector<HTMLElement>('[data-mp="del"]');
    if (delBtn) delBtn.hidden = false;
    const tex = span.getAttribute("data-tex") ?? "";
    input.value = tex;
    preview.innerHTML = tex ? renderKatexHtml(tex, false) : `<span class="mp-empty">Pratinjau rumus</span>`;
    this.positionMathPop(span.getBoundingClientRect());
    input.focus();
    input.select();
  }

  private openMathPopAtCaret(range: Range, blockEl: HTMLElement): void {
    this.editingMathSpan = null;
    this.mathInsertRange = range;
    this.mathInsertBlockEl = blockEl;
    const input = this.mathPopEl.querySelector<HTMLInputElement>(".mp-input")!;
    const preview = this.mathPopEl.querySelector<HTMLElement>(".mp-preview")!;
    const delBtn = this.mathPopEl.querySelector<HTMLElement>('[data-mp="del"]');
    if (delBtn) delBtn.hidden = true;
    input.value = "";
    preview.innerHTML = `<span class="mp-empty">Ketik rumus LaTeX, lalu tekan Enter</span>`;
    const rect = range.getBoundingClientRect();
    const fallback = blockEl.getBoundingClientRect();
    this.positionMathPop(rect.width || rect.height ? rect : fallback);
    input.focus();
  }

  private closeMathPop(): void {
    this.mathPopEl.hidden = true;
    this.editingMathSpan = null;
    this.mathInsertRange = null;
    this.mathInsertBlockEl = null;
  }

  private commitMathPop(): void {
    if (this.mathPopEl.hidden) return;
    const input = this.mathPopEl.querySelector<HTMLInputElement>(".mp-input")!;
    const tex = input.value.trim();
    const blockEl = this.mathInsertBlockEl;
    const block = this.byId(blockEl?.dataset.id);
    const textEl = blockEl?.querySelector<HTMLElement>(".block-text");

    if (this.editingMathSpan && block && textEl) {
      this.beginStructural();
      if (!tex) {
        this.editingMathSpan.remove();
      } else {
        this.editingMathSpan.setAttribute("data-tex", tex);
        this.editingMathSpan.innerHTML = renderKatexHtml(tex, false) || escapeHtml(tex);
      }
      this.syncBlock(block, textEl);
    } else if (this.mathInsertRange && tex && block && textEl) {
      this.beginStructural();
      textEl.focus();
      setCaret(this.mathInsertRange);
      const span = this.makeMathSpan(tex);
      const space = document.createTextNode("\u00a0");
      this.mathInsertRange.deleteContents();
      this.mathInsertRange.insertNode(space);
      this.mathInsertRange.insertNode(span);
      const next = document.createRange();
      next.setStartAfter(space);
      next.collapse(true);
      setCaret(next);
      this.syncBlock(block, textEl);
    }
    this.closeMathPop();
  }

  private deleteMathPop(): void {
    const blockEl = this.mathInsertBlockEl;
    const block = this.byId(blockEl?.dataset.id);
    const textEl = blockEl?.querySelector<HTMLElement>(".block-text");
    if (this.editingMathSpan && block && textEl) {
      this.beginStructural();
      this.editingMathSpan.remove();
      this.syncBlock(block, textEl);
    }
    this.closeMathPop();
  }
}

// Re-export for callers that only import the Editor module's types.
export type { Block, BlockType };
export { markdownToBlocks, basename };
