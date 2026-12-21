import { test } from "node:test";
import assert from "node:assert/strict";
import { canIndent, formatBytes, isIndentableType, isTextBlock, normalizeBlocks } from "../src/lib.ts";
import {
  blocksToMarkdown,
  databaseToMarkdown,
  inlineMarkdown,
  mapToMarkdown,
  markdownToBlocks,
  normalizeLang,
  pageToStandaloneHtml,
} from "../src/markdown.ts";
import { TEMPLATES } from "../src/templates.ts";
import type { PageMeta } from "../src/api.ts";

test("new block types are known, normalized and classified", () => {
  const fixed = normalizeBlocks([
    { id: "a", type: "toggle" as const, depth: 2 },
    { id: "b", type: "callout" as const, content: "Penting" },
    { id: "c", type: "table" as const, content: JSON.stringify({ rows: [["A", "B"]] }) },
    { id: "d", type: "date" as const, content: "18 Desember 2026" },
    { id: "e", type: "toggle" as const, depth: 9 },
    { id: "f", type: "todo" as const, checked: true },
  ]);
  assert.deepEqual(fixed.map((b) => b.type), ["toggle", "callout", "table", "date", "toggle", "todo"]);
  assert.equal(fixed[0].depth, 2);
  assert.equal(fixed[1].meta, JSON.stringify({ emoji: "💡" }));
  assert.equal(fixed[2].depth, 0);
  assert.equal(fixed[4].depth, 4);
  assert.equal(fixed[0].checked, false);
  assert.equal(fixed[5].checked, true);
  assert.equal(isTextBlock("toggle"), true);
  assert.equal(isTextBlock("callout"), true);
  assert.equal(isTextBlock("table"), false);
  assert.equal(isTextBlock("date"), false);
  assert.equal(isIndentableType("code"), false);
  assert.equal(isIndentableType("h2"), false);
  assert.equal(isIndentableType("paragraph"), true);
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(1024 * 1024 * 3), "3.0 MB");
});

test("indent under toggle or an indented block is allowed", () => {
  const blocks = [
    { type: "toggle", depth: 0 },
    { type: "paragraph", depth: 0 },
    { type: "toggle", depth: 0 },
    { type: "code", depth: 0 },
    { type: "divider", depth: 0 },
    { type: "paragraph", depth: 1 },
    { type: "paragraph", depth: 1 },
    { type: "h1", depth: 0 },
  ];
  assert.equal(canIndent(blocks, 1), true);
  assert.equal(canIndent(blocks, 3), false);
  assert.equal(canIndent(blocks, 4), false);
  assert.equal(canIndent(blocks, 5), false);
  assert.equal(canIndent(blocks, 6), true);
  assert.equal(canIndent(blocks, 7), false);
});

// Node has no DOM; this tiny parser covers the inline tags the converter handles.
class TestEl {
  nodeType = 1;
  tagName: string;
  attrs: Record<string, string>;
  childNodes: Array<TestEl | { nodeType: number; textContent: string }> = [];
  constructor(tagName: string, attrs: Record<string, string> = {}) {
    this.tagName = tagName;
    this.attrs = attrs;
  }
  getAttribute(name: string): string | null {
    return this.attrs[name] ?? null;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent ?? "").join("");
  }
}

function installMiniDom(): void {
  const g = globalThis as Record<string, unknown>;
  g.Node = { TEXT_NODE: 3, ELEMENT_NODE: 1 };
  g.DOMParser = class {
    parseFromString(html: string): { body: TestEl } {
      const body = new TestEl("BODY");
      const stack: TestEl[] = [body];
      const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(html))) {
        const top = stack[stack.length - 1];
        if (m[4] !== undefined) {
          const text = m[4].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
          top.childNodes.push({ nodeType: 3, textContent: text });
        } else if (m[1]) {
          if (stack.length > 1) stack.pop();
        } else {
          const attrs: Record<string, string> = {};
          for (const a of (m[3] ?? "").matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
          const el = new TestEl((m[2] ?? "").toUpperCase(), attrs);
          top.childNodes.push(el);
          stack.push(el);
        }
      }
      return { body };
    }
  };
}

test("inline markdown covers bold, italic, strike, code and links", () => {
  assert.equal(inlineMarkdown("**tebal** dan *miring*"), "<b>tebal</b> dan <i>miring</i>");
  assert.equal(inlineMarkdown("~~coret~~ dan `kode <x>`"), "<s>coret</s> dan <code>kode &lt;x&gt;</code>");
  assert.equal(inlineMarkdown("[Ennoia](https://contoh.id)"), '<a href="https://contoh.id">Ennoia</a>');
  assert.equal(
    inlineMarkdown("[Anak](page://abc-123)"),
    '<a href="page://abc-123" data-page="abc-123">Anak</a>',
  );
  assert.equal(inlineMarkdown("[jahat](javascript:alert(1))"), "[jahat](javascript:alert(1))");
  assert.equal(normalizeLang("JS"), "javascript");
  assert.equal(normalizeLang(""), "text");
  assert.equal(normalizeLang("rust"), "rust");
});

test("markdown imports to blocks and exports back", () => {
  const md = [
    "# Judul",
    "",
    "Paragraf dengan **tebal** dan [tautan](https://contoh.id).",
    "",
    "- [x] Selesai",
    "- [ ] Belum",
    "",
    "- Poin A",
    "  - Poin B",
    "",
    "1. Satu",
    "2. Dua",
    "",
    "> Kutipan",
    "",
    "---",
    "",
    "```js",
    "const x = 1;",
    "```",
  ].join("\n");
  const blocks = markdownToBlocks(md);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ["h1", "paragraph", "todo", "todo", "bulleted", "bulleted", "numbered", "numbered", "quote", "divider", "code"],
  );
  assert.equal(blocks[2].checked, true);
  assert.equal(blocks[3].checked, false);
  assert.equal(blocks[4].depth, 0);
  assert.equal(blocks[5].depth, 1);
  assert.equal(blocks[10].lang, "javascript");
  assert.equal(blocks[10].content, "const x = 1;");
  assert.match(blocks[1].content, /<b>tebal<\/b>/);
  assert.match(blocks[1].content, /<a href="https:\/\/contoh\.id">tautan<\/a>/);

  const pages = [{ id: "p1", title: "Anak" } as PageMeta];
  installMiniDom();
  const exported = blocksToMarkdown("Halaman", [
    { ...blocks[0] },
    { ...blocks[10] },
    { ...blocks[9], id: "div" },
    {
      id: "rich",
      type: "paragraph",
      content: '<b>Tebal</b> dan <a href="https://contoh.id">tautan</a> serta <a href="page://p1">Anak</a>',
      checked: false,
      depth: 0,
      refId: null,
      lang: "",
      collapsed: false,
      meta: "",
    },
    { id: "pg", type: "page", content: "", checked: false, depth: 0, refId: "p1", lang: "", collapsed: false, meta: "" },
    {
      id: "tb",
      type: "table",
      content: JSON.stringify({ rows: [["A", "B"], ["1", "2"]] }),
      checked: false,
      depth: 0,
      refId: null,
      lang: "",
      collapsed: false,
      meta: "",
    },
    {
      id: "im",
      type: "image",
      content: JSON.stringify({ stored: "x.png", name: "foto" }),
      checked: false,
      depth: 0,
      refId: null,
      lang: "",
      collapsed: false,
      meta: "",
    },
  ], pages);
  assert.match(exported, /^# Halaman\n/);
  assert.match(exported, /# Judul/);
  assert.match(exported, /```javascript\nconst x = 1;\n```/);
  assert.match(exported, /\n---\n/);
  assert.match(exported, /\*\*Tebal\*\* dan \[tautan\]\(https:\/\/contoh\.id\) serta \[\[Anak\]\]/);
  assert.match(exported, /\[📄 Anak\]\(page:\/\/p1\)/);
  assert.match(exported, /\| A \| B \|\n\| --- \| --- \|\n\| 1 \| 2 \|/);
  assert.match(exported, /!\[foto\]\(ennoia-image:\/\/x\.png\)/);
});

test("databaseToMarkdown writes a labeled markdown table and escapes cells", () => {
  const md = databaseToMarkdown("Rencana", [
    { title: "Riset | pasar", status: "jalan", priority: "tinggi", note: "baris satu\nbaris dua" },
    { title: "", status: "selesai", priority: "rendah", note: "ok" },
  ]);
  assert.match(md, /^# Rencana\n\n\| Judul \| Status \| Prioritas \| Catatan \|\n\| --- \| --- \| --- \| --- \|/);
  assert.match(md, /\| Riset \\\| pasar \| Dikerjakan \| Tinggi \| baris satu baris dua \|/);
  assert.match(md, /\| Tanpa judul \| Selesai \| Rendah \| ok \|/);
  const empty = databaseToMarkdown("", []);
  assert.match(empty, /^# Tanpa judul\n\n_\(belum ada baris\)_/);
});

test("every template builds valid normalized blocks with at least one block", () => {
  assert.ok(TEMPLATES.length >= 11, "includes doc and database templates");
  const ids = new Set<string>();
  for (const tpl of TEMPLATES) {
    const built = tpl.build();
    assert.ok(built.length >= 1, `${tpl.id} has blocks`);
    const normalized = normalizeBlocks(built);
    assert.equal(normalized.length, built.length, `${tpl.id} has no unknown block types`);
    for (const b of normalized) assert.ok(b.id && !ids.has(b.id), "unique block id");
    for (const b of normalized) ids.add(b.id);
    if (tpl.kind === "db") {
      assert.ok((tpl.rows?.length ?? 0) >= 1, `${tpl.id} database template has sample rows`);
    }
  }
  const proyek = TEMPLATES.find((t) => t.id === "proyek")!;
  assert.ok(proyek.build().some((b) => b.type === "table"));
  assert.ok(proyek.build().some((b) => b.type === "toggle"));
  assert.equal(proyek.icon, "🚀");
});

test("bookmark, equation, toc serialize to markdown and standalone HTML", () => {
  const blocks = normalizeBlocks([
    { id: "h1", type: "h1", content: "Bab 1" },
    { id: "t1", type: "toc", content: "" },
    { id: "eq1", type: "equation", content: "E = mc^2" },
    { id: "bm1", type: "bookmark", content: JSON.stringify({ url: "https://notion.so", title: "Notion" }) },
  ]);
  const md = blocksToMarkdown("Catatan Fisika", blocks, []);
  assert.match(md, /\$\$\nE = mc\^2\n\$\$/);
  assert.match(md, /\[🔖 Notion\]\(https:\/\/notion\.so\)/);
  const html = pageToStandaloneHtml("Catatan Fisika", "⚛️", blocks, []);
  assert.match(html, /<!doctype html>/);
  assert.match(html, /E = mc\^2/);
  assert.match(html, /https:\/\/notion\.so/);
});

test("mapToMarkdown serializes placed elements and continuity relations", () => {
  const md = mapToMarkdown(
    "Mapping Fitur Ennoia",
    [
      { key: "page:p1", title: "Auth Modul", icon: "🔐", kindLabel: "Halaman" },
      { key: "card:c1", title: "Dashboard UI", icon: "🧩", kindLabel: "Kartu", status: "jalan", note: "Sprint 2" },
    ],
    [
      {
        id: "r1",
        scopeId: "m1",
        sourceId: "c1",
        sourceKind: "card",
        targetId: "p1",
        targetKind: "page",
        typeId: "proj-depends",
        label: "Token JWT",
        direction: "forward",
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    [
      {
        id: "proj-depends",
        name: "Bergantung pada",
        category: "project",
        direction: "forward",
        lineStyle: "solid",
        color: "#ea580c",
        position: 1,
      },
    ],
  );
  assert.match(md, /^# Mapping Fitur Ennoia\n/);
  assert.match(md, /🔐 Auth Modul\*\* _\(Halaman\)_/);
  assert.match(md, /🧩 Dashboard UI\*\* _\(Kartu\)_ \[Dikerjakan\] — Sprint 2/);
  assert.match(md, /\*\*Dashboard UI\*\* → _\(Bergantung pada · Token JWT\)_ → \*\*Auth Modul\*\*/);
});
