import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canIndent,
  computeFlowLayout,
  directionSymbol,
  effectiveDirection,
  effectiveRelationLabel,
  extractOutline,
  filterCommands,
  formatDueDateShort,
  formatRelativeTimeId,
  isPageVisible,
  isUnderProject,
  listProjectScopes,
  markdownShortcut,
  matchesModelFilter,
  normalizeBlocks,
  normalizeNbsp,
  normalizePriority,
  normalizeStatus,
  numberedValue,
  parentChain,
  parseDbColumns,
  priorityLabel,
  projectScopePages,
  rootProjectOf,
  ROW_PRIORITIES,
  ROW_STATUSES,
  slashQuery,
  SLASH_COMMANDS,
  sortRows,
  statusLabel,
} from "../src/lib.ts";
import type { PageMeta } from "../src/api.ts";

test("markdown shortcuts trigger only on exact typed prefix", () => {
  assert.equal(markdownShortcut("# "), "h1");
  assert.equal(markdownShortcut("## "), "h2");
  assert.equal(markdownShortcut("### "), "h3");
  assert.equal(markdownShortcut("- "), "bulleted");
  assert.equal(markdownShortcut("*\u00a0"), "bulleted");
  assert.equal(markdownShortcut("1. "), "numbered");
  assert.equal(markdownShortcut("[] "), "todo");
  assert.equal(markdownShortcut("[ ] "), "todo");
  assert.equal(markdownShortcut("> "), "quote");
  assert.equal(markdownShortcut("``` "), "code");
  assert.equal(markdownShortcut("--- "), "divider");
  assert.equal(markdownShortcut("# judul"), null);
  assert.equal(markdownShortcut("teks # "), null);
  assert.equal(markdownShortcut("#"), null);
});

test("slash query detection", () => {
  assert.equal(slashQuery("/"), "");
  assert.equal(slashQuery("/ju"), "ju");
  assert.equal(slashQuery("lihat /daftar"), "daftar");
  assert.equal(slashQuery("halo /"), "");
  assert.equal(slashQuery("a/b"), null);
  assert.equal(slashQuery("https://contoh.id"), null);
  assert.equal(slashQuery("/kode"), "kode");
  assert.equal(slashQuery("teks biasa"), null);
  assert.equal(slashQuery("/dua kata"), null);
});

test("slash commands filter by label and keywords, best match first", () => {
  const headings = filterCommands("");
  assert.equal(headings.length, SLASH_COMMANDS.length);
  const judul = filterCommands("judul").map((c) => c.id);
  assert.deepEqual(judul.slice(0, 3), ["h1", "h2", "h3"]);
  const code = filterCommands("kode").map((c) => c.id);
  assert.equal(code[0], "code");
  assert.deepEqual(filterCommands("zzz"), []);
  assert.equal(filterCommands("tugas")[0].id, "todo");
  assert.equal(filterCommands("halaman")[0].id, "page");
});

test("numbered list values account for nested children", () => {
  const blocks = [
    { type: "numbered", depth: 0 },
    { type: "numbered", depth: 0 },
    { type: "numbered", depth: 1 },
    { type: "numbered", depth: 1 },
    { type: "numbered", depth: 0 },
    { type: "paragraph", depth: 0 },
    { type: "numbered", depth: 0 },
  ];
  assert.equal(numberedValue(blocks, 0), 1);
  assert.equal(numberedValue(blocks, 1), 2);
  assert.equal(numberedValue(blocks, 2), 1);
  assert.equal(numberedValue(blocks, 3), 2);
  assert.equal(numberedValue(blocks, 4), 3);
  assert.equal(numberedValue(blocks, 6), 1);
});

test("indent rules only allow list items under a list item within max depth", () => {
  const blocks = [
    { type: "paragraph", depth: 0 },
    { type: "bulleted", depth: 0 },
    { type: "todo", depth: 4 },
    { type: "todo", depth: 1 },
  ];
  assert.equal(canIndent(blocks, 0), false);
  assert.equal(canIndent(blocks, 1), false);
  assert.equal(canIndent(blocks, 2), false);
  assert.equal(canIndent(blocks, 3), true);
  assert.equal(canIndent([{ type: "bulleted", depth: 0 }, { type: "paragraph", depth: 0 }], 1), false);
});

test("normalizeBlocks repairs unknown types and empty pages", () => {
  const fixed = normalizeBlocks([
    { id: "a", type: "aneh" as never, depth: 9, checked: true },
    { id: "b", type: "todo", depth: 99, checked: true },
    { id: "c", type: "h1", depth: 3 },
  ]);
  assert.equal(fixed[0].type, "paragraph");
  assert.equal(fixed[0].depth, 0);
  assert.equal(fixed[0].checked, false);
  assert.equal(fixed[1].depth, 4);
  assert.equal(fixed[1].checked, true);
  assert.equal(fixed[2].depth, 0);
  assert.equal(normalizeBlocks([]).length, 1);
  assert.equal(normalizeNbsp("a\u00a0b"), "a b");
});

function meta(partial: Partial<PageMeta> & { id: string }): PageMeta {
  return {
    parentId: null,
    title: "",
    icon: "",
    position: 0,
    favorite: false,
    trashed: false,
    createdAt: 0,
    updatedAt: 0,
    cover: "",
    locked: false,
    kind: "doc",
    props: { status: "", priority: "", note: "" },
    ...partial,
  };
}

test("page tree helpers: parent chain and trash visibility", () => {
  const pages = [
    meta({ id: "root" }),
    meta({ id: "child", parentId: "root" }),
    meta({ id: "grand", parentId: "child" }),
    meta({ id: "trashed", parentId: "root", trashed: true }),
    meta({ id: "under-trashed", parentId: "trashed" }),
  ];
  assert.deepEqual(parentChain(pages, "grand").map((p) => p.id), ["root", "child"]);
  assert.deepEqual(parentChain(pages, "root"), []);
  assert.equal(isPageVisible(pages, pages[2]), true);
  assert.equal(isPageVisible(pages, pages[4]), false);
  // a stale copy of the page (e.g. the open page object) must reflect the list's trashed flag
  assert.equal(isPageVisible(pages, meta({ id: "trashed" })), false);
  assert.equal(isPageVisible(pages, meta({ id: "under-trashed" })), false);
  // cycle guard
  const cyclic = [meta({ id: "a", parentId: "b" }), meta({ id: "b", parentId: "a" })];
  assert.equal(parentChain(cyclic, "a").length, 1);
});

test("database row props normalize labels and sort helpers", () => {
  assert.deepEqual(ROW_STATUSES.map((s) => s.id), ["belum", "jalan", "tertunda", "selesai"]);
  assert.deepEqual(ROW_PRIORITIES.map((p) => p.id), ["tinggi", "sedang", "rendah"]);
  assert.equal(normalizeStatus("jalan"), "jalan");
  assert.equal(normalizeStatus("aneh"), "belum");
  assert.equal(normalizeStatus(undefined), "belum");
  assert.equal(normalizePriority("tinggi"), "tinggi");
  assert.equal(normalizePriority(""), "sedang");
  assert.equal(statusLabel("selesai"), "Selesai");
  assert.equal(statusLabel(""), "Belum mulai");
  assert.equal(priorityLabel("rendah"), "Rendah");
  assert.equal(priorityLabel("x"), "Sedang");

  const rows = [
    meta({ id: "a", title: "Zebra", position: 2, updatedAt: 10, props: { status: "selesai", priority: "rendah", note: "" } }),
    meta({ id: "b", title: "", position: 1, updatedAt: 30, props: { status: "jalan", priority: "tinggi", note: "" } }),
    meta({ id: "c", title: "Apel", position: 3, updatedAt: 20, props: { status: "belum", priority: "sedang", note: "" } }),
  ];
  assert.deepEqual(sortRows(rows, "default").map((r) => r.id), ["b", "a", "c"]);
  assert.deepEqual(sortRows(rows, "title").map((r) => r.id), ["c", "b", "a"]);
  assert.deepEqual(sortRows(rows, "status").map((r) => r.id), ["c", "b", "a"]);
  assert.deepEqual(sortRows(rows, "priority").map((r) => r.id), ["b", "c", "a"]);
  assert.deepEqual(sortRows(rows, "updated").map((r) => r.id), ["b", "c", "a"]);
  // original order untouched
  assert.deepEqual(rows.map((r) => r.id), ["a", "b", "c"]);
});

test("continuity relation helpers and cycle-safe flow layout", () => {
  const learnType = { category: "pembelajaran", direction: "forward" as const, name: "Prasyarat → Lanjutan" };
  const projType = { category: "project", direction: "both" as const, name: "Integrasi" };

  assert.equal(effectiveDirection({ direction: "" }, learnType), "forward");
  assert.equal(effectiveDirection({ direction: "both" }, learnType), "both");
  assert.equal(directionSymbol("forward"), "→");
  assert.equal(directionSymbol("both"), "↔");
  assert.equal(directionSymbol("none"), "—");
  assert.equal(effectiveRelationLabel({ label: "JWT" }, learnType), "Prasyarat → Lanjutan · JWT");
  assert.equal(effectiveRelationLabel({ label: "" }, projType), "Integrasi");
  assert.equal(matchesModelFilter({ typeId: "t1" }, learnType, "all"), true);
  assert.equal(matchesModelFilter({ typeId: "t1" }, learnType, "pembelajaran"), true);
  assert.equal(matchesModelFilter({ typeId: "t1" }, learnType, "project"), false);
  assert.equal(matchesModelFilter({ typeId: "" }, undefined, "kustom"), true);

  // Left-to-right progression places prerequisites to the left of dependents
  const lr = computeFlowLayout(
    ["dasar", "menengah", "lanjut"],
    [
      { source: "dasar", target: "menengah" },
      { source: "menengah", target: "lanjut" },
    ],
    "lr",
  );
  assert.ok(lr.get("dasar")!.x < lr.get("menengah")!.x);
  assert.ok(lr.get("menengah")!.x < lr.get("lanjut")!.x);

  // Handles cyclic project dependencies cleanly without hanging
  const cyclic = computeFlowLayout(
    ["auth", "api", "ui"],
    [
      { source: "auth", target: "api" },
      { source: "api", target: "ui" },
      { source: "ui", target: "auth" },
    ],
    "tb",
  );
  assert.equal(cyclic.size, 3);
  for (const pt of cyclic.values()) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
  }
});

test("per-project graph scoping keeps projects strictly isolated", () => {
  const pages = [
    meta({ id: "welcome", title: "Selamat datang di Ennoia", position: 1 }),
    meta({ id: "tips", parentId: "welcome", title: "Pintasan & tips", position: 1 }),
    meta({ id: "proj-a", title: "Project Kasir", position: 2 }),
    meta({ id: "a-auth", parentId: "proj-a", title: "Auth", position: 1 }),
    meta({ id: "a-pay", parentId: "proj-a", title: "Pembayaran", position: 2 }),
    meta({ id: "a-receipt", parentId: "a-pay", title: "Struk", position: 1 }),
    meta({ id: "proj-b", title: "Belajar Rust", position: 3 }),
    meta({ id: "b-own", parentId: "proj-b", title: "Ownership", position: 1 }),
    meta({ id: "map-custom", title: "Peta Arsitektur", kind: "map", position: 4 }),
  ];

  assert.equal(rootProjectOf(pages, "a-receipt")?.id, "proj-a");
  assert.equal(rootProjectOf(pages, "map-custom")?.id, "map-custom");
  assert.equal(isUnderProject(pages, "a-receipt", "proj-a"), true);
  assert.equal(isUnderProject(pages, "b-own", "proj-a"), false);

  // Project A's graph ONLY contains Project A's sub-pages (never welcome or Project B)
  const projANodes = projectScopePages(pages, "proj-a", new Set(), false).map((p) => p.id);
  assert.deepEqual(projANodes, ["a-auth", "a-pay", "a-receipt"]);

  // Including project root adds proj-a itself and still excludes other projects
  const projAWithRoot = projectScopePages(pages, "proj-a", new Set(), true).map((p) => p.id);
  assert.deepEqual(projAWithRoot, ["proj-a", "a-auth", "a-pay", "a-receipt"]);

  // Standalone map board includes only explicitly placed pages
  const mapNodes = projectScopePages(pages, "map-custom", new Set(["a-auth"]), false).map((p) => p.id);
  assert.deepEqual(mapNodes, ["a-auth"]);

  const scopes = listProjectScopes(pages).map((s) => s.page.id);
  assert.ok(scopes.includes("proj-a"));
  assert.ok(scopes.includes("a-pay")); // sub-module with children is also selectable
  assert.ok(scopes.includes("proj-b"));
  assert.ok(scopes.includes("map-custom"));
  assert.ok(!scopes.includes("a-auth")); // leaf page doesn't clutter project dropdown
});

test("database custom columns, due dates, relative times, and outline extraction", () => {
  const db = meta({
    id: "db1",
    kind: "db",
    props: { status: "", priority: "", note: "", custom: { __columns__: JSON.stringify(["Estimasi jam", "Level"]) } },
  });
  const rows = [
    meta({
      id: "r1",
      parentId: "db1",
      props: { status: "jalan", priority: "tinggi", note: "", dueDate: "2026-12-30", custom: { Level: "Dasar", Tag: "Core" } },
    }),
  ];
  assert.deepEqual(parseDbColumns(db, rows), ["Estimasi jam", "Level", "Tag"]);
  assert.equal(formatDueDateShort("2026-12-30"), "30 Des 2026");
  assert.equal(formatDueDateShort(""), "");

  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTimeId(now - 20_000, now), "Baru saja");
  assert.equal(formatRelativeTimeId(now - 5 * 60_000, now), "5 mnt lalu");
  assert.equal(formatRelativeTimeId(now - 3 * 3600_000, now), "3 jam lalu");
  assert.equal(formatRelativeTimeId(now - 4 * 86400_000, now), "4 hari lalu");

  const outline = extractOutline([
    { id: "b1", type: "h1", content: "Bab <b>1</b>: Pengenalan" },
    { id: "b2", type: "paragraph", content: "Paragraf biasa" },
    { id: "b3", type: "h2", content: "Subbab &amp; Konsep" },
    { id: "b4", type: "h3", content: "   " },
  ]);
  assert.deepEqual(outline, [
    { id: "b1", level: 1, text: "Bab 1: Pengenalan" },
    { id: "b3", level: 2, text: "Subbab & Konsep" },
  ]);
});
