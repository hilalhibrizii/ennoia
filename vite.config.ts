import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defineConfig, type Plugin } from "vite";

function ennoiaWebPreviewPlugin(): Plugin {
  let db: DatabaseSync | null = null;
  let dbDir = "";

  function getDb(): DatabaseSync | null {
    if (db) return db;
    const appData = process.env.APPDATA || "";
    const candidate = path.join(appData, "com.ennoia.workspace", "ennoia.db");
    if (!fs.existsSync(candidate)) return null;
    dbDir = path.dirname(candidate);
    db = new DatabaseSync(candidate, { readOnly: true });
    return db;
  }

  function safeJson<T>(raw: unknown, fallback: T): T {
    try {
      return JSON.parse(String(raw ?? "")) as T;
    } catch {
      return fallback;
    }
  }

  function mapPageMeta(r: Record<string, unknown>) {
    return {
      id: String(r.id),
      parentId: r.parent_id ? String(r.parent_id) : null,
      title: String(r.title ?? ""),
      icon: String(r.icon ?? ""),
      cover: String(r.cover ?? ""),
      kind: String(r.kind ?? "doc"),
      props: safeJson(r.props, {}),
      sectionId: r.section_id ? String(r.section_id) : null,
      position: Number(r.position ?? 0),
      favorite: Boolean(r.favorite),
      locked: Boolean(r.locked),
      trashed: Boolean(r.trashed),
      createdAt: Number(r.created_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    };
  }

  function handleRpc(cmd: string, args: Record<string, unknown>): unknown {
    const conn = getDb();
    if (!conn) return null;

    if (cmd === "list_pages") {
      return conn
        .prepare(
          "SELECT id, parent_id, title, icon, cover, kind, props, section_id, position, favorite, locked, trashed, created_at, updated_at FROM pages ORDER BY position ASC",
        )
        .all()
        .map((r) => mapPageMeta(r as Record<string, unknown>));
    }
    if (cmd === "list_sections") {
      return conn
        .prepare("SELECT id, name, position, collapsed FROM sections ORDER BY position ASC")
        .all()
        .map((r) => ({
          id: String((r as Record<string, unknown>).id),
          name: String((r as Record<string, unknown>).name ?? ""),
          position: Number((r as Record<string, unknown>).position ?? 0),
          collapsed: Boolean((r as Record<string, unknown>).collapsed),
        }));
    }
    if (cmd === "get_page") {
      const id = String(args.id ?? "");
      const row = conn
        .prepare(
          "SELECT id, parent_id, title, icon, cover, kind, props, section_id, position, favorite, locked, trashed, created_at, updated_at FROM pages WHERE id = ?",
        )
        .get(id) as Record<string, unknown> | undefined;
      if (!row) return null;
      const blocks = conn
        .prepare(
          "SELECT id, type, content, checked, depth, ref_id, lang, collapsed, meta FROM blocks WHERE page_id = ? ORDER BY position ASC",
        )
        .all(id)
        .map((b) => {
          const br = b as Record<string, unknown>;
          return {
            id: String(br.id),
            type: String(br.type ?? "paragraph"),
            content: String(br.content ?? ""),
            checked: Boolean(br.checked),
            depth: Number(br.depth ?? 0),
            refId: br.ref_id ? String(br.ref_id) : null,
            lang: String(br.lang ?? ""),
            collapsed: Boolean(br.collapsed),
            meta: String(br.meta ?? ""),
          };
        });
      return { ...mapPageMeta(row), blocks };
    }
    if (cmd === "search_pages") {
      const q = String(args.query ?? "").trim().toLowerCase();
      if (!q) return [];
      const like = `%${q}%`;
      const rows = conn
        .prepare(
          `SELECT DISTINCT p.id, p.parent_id, p.title, p.icon, p.cover, p.kind, p.props, p.section_id, p.position, p.favorite, p.locked, p.trashed, p.created_at, p.updated_at,
                  COALESCE((SELECT b.plain FROM blocks b WHERE b.page_id = p.id AND lower(b.plain) LIKE ? LIMIT 1), '') AS snippet
           FROM pages p
           WHERE p.trashed = 0 AND (lower(p.title) LIKE ? OR EXISTS (SELECT 1 FROM blocks b WHERE b.page_id = p.id AND lower(b.plain) LIKE ?))
           ORDER BY p.updated_at DESC LIMIT 40`,
        )
        .all(like, like, like) as Record<string, unknown>[];
      return rows.map((r) => {
        const meta = mapPageMeta(r);
        const inTitle = meta.title.toLowerCase().includes(q);
        return { page: meta, snippet: String(r.snippet ?? "").slice(0, 140), inTitle };
      });
    }
    if (cmd === "list_comments") {
      const pageId = String(args.pageId ?? "");
      return conn
        .prepare("SELECT id, page_id, author, body, resolved, created_at FROM page_comments WHERE page_id = ? ORDER BY created_at ASC")
        .all(pageId)
        .map((r) => {
          const cr = r as Record<string, unknown>;
          return {
            id: String(cr.id),
            pageId: String(cr.page_id),
            author: String(cr.author ?? "Anda"),
            body: String(cr.body ?? ""),
            resolved: Boolean(cr.resolved),
            createdAt: Number(cr.created_at ?? 0),
          };
        });
    }
    if (cmd === "list_versions") return [];
    if (cmd === "list_page_relations") {
      const pageId = String(args.pageId ?? "");
      const relationTypes = conn.prepare("SELECT * FROM relation_types ORDER BY position ASC").all().map((r) => {
        const rt = r as Record<string, unknown>;
        return {
          id: String(rt.id),
          name: String(rt.name ?? ""),
          category: String(rt.category ?? "umum"),
          direction: String(rt.direction ?? "forward"),
          lineStyle: String(rt.line_style ?? "solid"),
          color: String(rt.color ?? "#6366f1"),
          position: Number(rt.position ?? 0),
        };
      });
      const relations = conn
        .prepare("SELECT * FROM relations WHERE source_id = ? OR target_id = ?")
        .all(pageId, pageId)
        .map((r) => {
          const rl = r as Record<string, unknown>;
          return {
            id: String(rl.id),
            scopeId: String(rl.scope_id ?? "__global__"),
            sourceId: String(rl.source_id),
            sourceKind: String(rl.source_kind ?? "page"),
            targetId: String(rl.target_id),
            targetKind: String(rl.target_kind ?? "page"),
            typeId: String(rl.type_id),
            label: String(rl.label ?? ""),
            direction: String(rl.direction ?? ""),
            createdAt: Number(rl.created_at ?? 0),
            updatedAt: Number(rl.updated_at ?? 0),
          };
        });
      return { relationTypes, relations, autoLinks: [] };
    }
    if (cmd === "get_graph_snapshot") {
      const scopeId = String(args.scopeId ?? "__global__");
      const cfg = conn.prepare("SELECT * FROM map_configs WHERE scope_id = ?").get(scopeId) as Record<string, unknown> | undefined;
      const relationTypes = conn.prepare("SELECT * FROM relation_types ORDER BY position ASC").all().map((r) => {
        const rt = r as Record<string, unknown>;
        return {
          id: String(rt.id),
          name: String(rt.name ?? ""),
          category: String(rt.category ?? "umum"),
          direction: String(rt.direction ?? "forward"),
          lineStyle: String(rt.line_style ?? "solid"),
          color: String(rt.color ?? "#6366f1"),
          position: Number(rt.position ?? 0),
        };
      });
      const relations = conn.prepare("SELECT * FROM relations").all().map((r) => {
        const rl = r as Record<string, unknown>;
        return {
          id: String(rl.id),
          scopeId: String(rl.scope_id ?? "__global__"),
          sourceId: String(rl.source_id),
          sourceKind: String(rl.source_kind ?? "page"),
          targetId: String(rl.target_id),
          targetKind: String(rl.target_kind ?? "page"),
          typeId: String(rl.type_id),
          label: String(rl.label ?? ""),
          direction: String(rl.direction ?? ""),
          createdAt: Number(rl.created_at ?? 0),
          updatedAt: Number(rl.updated_at ?? 0),
        };
      });
      const placements = conn.prepare("SELECT * FROM map_placements WHERE scope_id = ?").all(scopeId).map((r) => {
        const pl = r as Record<string, unknown>;
        return {
          scopeId: String(pl.scope_id),
          nodeId: String(pl.node_id),
          x: Number(pl.x ?? 0),
          y: Number(pl.y ?? 0),
          pinned: Boolean(pl.pinned),
        };
      });
      const cards = conn.prepare("SELECT * FROM map_cards WHERE scope_id = ?").all(scopeId).map((r) => {
        const c = r as Record<string, unknown>;
        return {
          id: String(c.id),
          scopeId: String(c.scope_id),
          title: String(c.title ?? ""),
          icon: String(c.icon ?? "🧩"),
          note: String(c.note ?? ""),
          status: String(c.status ?? ""),
          color: String(c.color ?? ""),
          x: Number(c.x ?? 0),
          y: Number(c.y ?? 0),
          width: Number(c.width ?? 220),
          createdAt: Number(c.created_at ?? 0),
          updatedAt: Number(c.updated_at ?? 0),
        };
      });
      return {
        scopeId,
        config: {
          scopeId,
          mode: cfg?.mode === "canvas" ? "canvas" : "graph",
          modelFilter: String(cfg?.model_filter ?? "all"),
          showMentions: cfg ? Boolean(cfg.show_mentions) : true,
          showHierarchy: cfg ? Boolean(cfg.show_hierarchy) : true,
        },
        relationTypes,
        relations,
        autoLinks: [],
        placements,
        cards,
      };
    }
    if (cmd === "image_abs_path") {
      const name = path.basename(String(args.name ?? ""));
      return `/__ennoia_preview_img/${encodeURIComponent(name)}`;
    }
    // No-op safe responses for write actions during read-only preview
    if (cmd.startsWith("set_") || cmd.startsWith("save_") || cmd === "rename_page") return true;
    return null;
  }

  const PREVIEW_HTML = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Ennoia Android — Live Preview</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      background: #0f0f10;
      color: #e6e5e2;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 16px;
      gap: 14px;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: center;
      background: #1a1a1c;
      border: 1px solid rgba(255,255,255,0.08);
      padding: 8px 14px;
      border-radius: 999px;
      font-size: 13px;
    }
    .bar strong { color: #fff; margin-right: 4px; }
    .bar button, .bar a {
      height: 30px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.1);
      background: #252528;
      color: #ddd;
      font: inherit;
      font-size: 12.5px;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
    }
    .bar button.active { background: #3b82f6; border-color: #3b82f6; color: #fff; }
    .phone {
      width: 390px;
      height: 820px;
      max-height: calc(100vh - 82px);
      background: #191919;
      border-radius: 38px;
      border: 8px solid #2b2b2f;
      box-shadow: 0 28px 80px rgba(0,0,0,0.7);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      transition: width 180ms ease, height 180ms ease;
    }
    .statusbar {
      height: 28px;
      flex: none;
      background: #191919;
      color: #cfceca;
      font-size: 12px;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 20px;
      user-select: none;
    }
    iframe {
      flex: 1;
      width: 100%;
      border: none;
      background: #191919;
    }
    .navbar {
      height: 36px;
      flex: none;
      background: #191919;
      border-top: 1px solid rgba(255,255,255,0.05);
      display: flex;
      align-items: center;
      justify-content: space-evenly;
    }
    .navbar button {
      border: none;
      background: transparent;
      color: #888;
      font-size: 15px;
      width: 64px;
      height: 32px;
      border-radius: 8px;
      cursor: pointer;
    }
    .navbar button:hover { background: rgba(255,255,255,0.07); color: #fff; }
    .hs-wrap {
      flex: 1;
      display: none;
      flex-direction: column;
      background: radial-gradient(circle at 20% 10%, #242426 0%, #141416 55%, #0e0e10 100%);
      overflow-y: auto;
      padding: 14px 14px 18px;
      gap: 12px;
      scrollbar-width: none;
    }
    .hs-wrap::-webkit-scrollbar { display: none; }
    .hs-wrap.show { display: flex; }
    .hs-clock { padding: 6px 4px 2px; }
    .hs-time { font-size: 40px; font-weight: 300; letter-spacing: -0.04em; color: #f3f2ef; line-height: 1; }
    .hs-date { font-size: 13px; color: #9c9b97; margin-top: 4px; }
    .hs-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .hsw {
      background: rgba(31, 31, 33, 0.92);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 22px;
      padding: 13px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.35);
    }
    .hsw.span2 { grid-column: span 2; }
    .hsw-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .hsw-brand { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: #ecebe8; }
    .hsw-e { width: 18px; height: 18px; border-radius: 5px; display: inline-flex; align-items: center; justify-content: center; overflow: hidden; }
    .hsw-e img { width: 18px; height: 18px; display: block; }
    .hsw-tag { font-size: 11px; color: #8c8b87; font-variant-numeric: tabular-nums; }
    .hsw-todo { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #e8e7e4; cursor: pointer; padding: 3px 0; }
    .hsw-todo input { accent-color: #10b981; width: 16px; height: 16px; cursor: pointer; }
    .hsw-todo.done span { text-decoration: line-through; color: #757470; }
    .hsw-bar { height: 6px; border-radius: 999px; background: #303033; overflow: hidden; }
    .hsw-bar span { display: block; height: 100%; background: #10b981; border-radius: 999px; }
    .hsw-next { display: flex; align-items: center; justify-content: space-between; background: #262629; border: 1px solid rgba(255,255,255,0.06); border-radius: 11px; padding: 8px 10px; font-size: 12.5px; color: #ecebe8; cursor: pointer; }
    .hsw-num { font-size: 28px; font-weight: 700; letter-spacing: -0.03em; color: #f3f2ef; font-variant-numeric: tabular-nums; line-height: 1.05; }
    .hsw-sub { font-size: 11.5px; color: #8e8d89; }
    .hsw-btn { margin-top: auto; height: 30px; border-radius: 10px; border: none; background: #ecebe8; color: #191919; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
    .hsw-dots { display: flex; gap: 4px; margin-top: 2px; }
    .hsw-dots span { width: 16px; height: 16px; border-radius: 999px; background: #2a2a2d; color: #888; font-size: 9px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; }
    .hsw-dots span.ok { background: rgba(16,185,129,0.22); color: #10b981; }
    .hsw-dots span.now { background: #ecebe8; color: #191919; }
    .hsw-up { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #e6e5e2; padding: 4px 0; }
    .hsw-up b { font-size: 11px; background: #28282b; color: #aaa9a4; padding: 2px 7px; border-radius: 6px; font-weight: 500; }
    .hsw-quick { display: flex; gap: 8px; }
    .hsw-qbtn { flex: 1; height: 38px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.07); background: #262629; color: #e8e7e4; font: inherit; font-size: 12.5px; cursor: pointer; }
    .hs-dock { margin-top: auto; display: flex; justify-content: space-around; padding: 10px 6px 2px; }
    .hs-app { width: 46px; height: 46px; border-radius: 14px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.08); color: #ddd; font-size: 18px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
    .hs-app.ennoia { background: transparent; border: none; padding: 0; }
    .hs-app.ennoia img { width: 46px; height: 46px; border-radius: 14px; display: block; box-shadow: 0 6px 18px rgba(0,0,0,0.45); }
    .hsw-fc { background: #262629; border: 1px solid rgba(255,255,255,0.07); border-radius: 12px; padding: 10px 11px; font-size: 12.5px; color: #ecebe8; line-height: 1.4; cursor: pointer; }
    .hsw-fc small { display: block; font-size: 10.5px; color: #8c8b87; margin-bottom: 4px; }
    .hsw-fc.flip { border-color: rgba(16,185,129,0.4); }
    .hsw-fc.flip small { color: #10b981; }
  </style>
</head>
<body>
  <div class="bar">
    <img src="/ennoia-logo.svg" alt="Ennoia" style="width:22px;height:22px;border-radius:6px;" />
    <strong>Ennoia Android</strong>
    <button type="button" data-mode="app" class="active">📱 Dalam Aplikasi</button>
    <button type="button" data-mode="widgets">🧩 Home Screen Widget</button>
    <button type="button" data-sz="360,780">360×780</button>
    <button type="button" data-sz="390,844" class="active">390×844</button>
    <button type="button" data-sz="412,915">412×915</button>
    <button type="button" id="reload">↻ Muat ulang</button>
    <a href="/" target="_blank">Tab penuh ↗</a>
  </div>
  <div class="phone" id="phone">
    <div class="statusbar"><span>13:40</span><span>5G · 92%</span></div>
    <iframe id="frame" src="/"></iframe>
    <div id="hs-wrap" class="hs-wrap">
      <div class="hs-clock">
        <div class="hs-time">13:40</div>
        <div class="hs-date">Sabtu, 19 Desember · Android Home Screen</div>
      </div>
      <div class="hs-grid">
        <div class="hsw span2">
          <div class="hsw-head"><span class="hsw-brand"><span class="hsw-e"><img src="/ennoia-logo.svg" alt="" /></span>To-Do Hari Ini</span><span class="hsw-tag">4×2</span></div>
          <label class="hsw-todo"><input type="checkbox" /><span>Selesaikan Sesi 1 Modul Quantum Computing</span></label>
          <label class="hsw-todo"><input type="checkbox" /><span>Latihan kuis & notasi Dirac</span></label>
          <label class="hsw-todo done"><input type="checkbox" checked /><span>Sinkronkan catatan Laptop ↔ Android</span></label>
        </div>
        <div class="hsw span2">
          <div class="hsw-head"><span class="hsw-brand"><span class="hsw-e"><img src="/ennoia-logo.svg" alt="" /></span>Flashcard Harian</span><span class="hsw-tag">4×2 · Tap balik</span></div>
          <div class="hsw-fc" id="hs-fc" data-q="Apa yang dilakukan gerbang Hadamard (H) pada |0⟩?" data-a="Membawa |0⟩ ke superposisi seimbang |+⟩ = (|0⟩ + |1⟩)/√2 (50% |0⟩, 50% |1⟩)."><small>Pertanyaan · Modul 6</small><span>Apa yang dilakukan gerbang Hadamard (H) pada |0⟩?</span></div>
        </div>
        <div class="hsw">
          <div class="hsw-head"><span class="hsw-brand">Fokus</span><span class="hsw-tag">2×2</span></div>
          <div class="hsw-num" id="hs-timer">25:00</div>
          <div class="hsw-sub">Pomodoro Belajar</div>
          <button type="button" class="hsw-btn" id="hs-timer-btn">Mulai</button>
        </div>
        <div class="hsw">
          <div class="hsw-head"><span class="hsw-brand">Target</span><span class="hsw-tag">2×2</span></div>
          <div class="hsw-num">H-11</div>
          <div class="hsw-sub">Modul 3 Dirac</div>
          <div class="hsw-dots"><span class="ok">S</span><span class="ok">S</span><span class="ok">R</span><span class="ok">K</span><span class="ok">J</span><span class="now">S</span><span>M</span></div>
        </div>
        <div class="hsw span2">
          <div class="hsw-head"><span class="hsw-brand"><span class="hsw-e"><img src="/ennoia-logo.svg" alt="" /></span>Roadmap Quantum Computing</span><span class="hsw-tag">4×2 · 14 modul</span></div>
          <div class="hsw-bar"><span style="width:14%"></span></div>
          <div class="hsw-next" data-open-app><span>Lanjutkan: 1. Orientasi & Setup</span><span>→</span></div>
        </div>
        <div class="hsw span2">
          <div class="hsw-head"><span class="hsw-brand"><span class="hsw-e"><img src="/ennoia-logo.svg" alt="" /></span>Aksi Cepat</span><span class="hsw-tag">4×1</span></div>
          <div class="hsw-quick">
            <button type="button" class="hsw-qbtn" data-open-app>＋ Catatan</button>
            <button type="button" class="hsw-qbtn" data-open-app>＋ Tugas</button>
            <button type="button" class="hsw-qbtn" data-open-app>Graph</button>
          </div>
        </div>
      </div>
      <div class="hs-dock">
        <div class="hs-app" title="Telepon">☎</div>
        <div class="hs-app" title="Browser">◎</div>
        <div class="hs-app ennoia" data-open-app title="Buka Ennoia"><img src="/ennoia-logo.svg" alt="Ennoia" /></div>
        <div class="hs-app" title="Kamera">◯</div>
      </div>
    </div>
    <div class="navbar">
      <button type="button" id="nav-back" title="Tombol Back Android">◁</button>
      <button type="button" id="nav-home" title="Kembali ke Home Screen">○</button>
      <button type="button" disabled>□</button>
    </div>
  </div>
  <script>
    const phone = document.getElementById("phone");
    const frame = document.getElementById("frame");
    const hsWrap = document.getElementById("hs-wrap");
    function setMode(mode) {
      document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
      frame.style.display = mode === "app" ? "block" : "none";
      hsWrap.classList.toggle("show", mode === "widgets");
    }
    document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
    document.querySelectorAll("[data-open-app]").forEach((el) => el.addEventListener("click", () => setMode("app")));
    document.querySelectorAll(".hsw-todo input").forEach((cb) => {
      cb.addEventListener("change", () => cb.closest(".hsw-todo").classList.toggle("done", cb.checked));
    });
    const hsFc = document.getElementById("hs-fc");
    if (hsFc) {
      hsFc.addEventListener("click", () => {
        const flipped = hsFc.classList.toggle("flip");
        hsFc.innerHTML = flipped
          ? "<small>Jawaban · Modul 6</small><span>" + hsFc.dataset.a + "</span>"
          : "<small>Pertanyaan · Modul 6</small><span>" + hsFc.dataset.q + "</span>";
      });
    }
    let hsSec = 25 * 60, hsRun = null;
    const hsTimerEl = document.getElementById("hs-timer");
    const hsBtn = document.getElementById("hs-timer-btn");
    hsBtn.addEventListener("click", () => {
      if (hsRun) { clearInterval(hsRun); hsRun = null; hsBtn.textContent = "Mulai"; return; }
      hsBtn.textContent = "Jeda";
      hsRun = setInterval(() => {
        hsSec = Math.max(0, hsSec - 1);
        hsTimerEl.textContent = String(Math.floor(hsSec / 60)).padStart(2, "0") + ":" + String(hsSec % 60).padStart(2, "0");
        if (hsSec === 0) { clearInterval(hsRun); hsRun = null; hsBtn.textContent = "Mulai"; }
      }, 1000);
    });
    document.querySelectorAll("[data-sz]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-sz]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const [w, h] = btn.dataset.sz.split(",");
        phone.style.width = w + "px";
        phone.style.height = h + "px";
      });
    });
    document.getElementById("reload").addEventListener("click", () => frame.contentWindow.location.reload());
    document.getElementById("nav-back").addEventListener("click", () => {
      try { frame.contentWindow.__ennoiaHandleBack && frame.contentWindow.__ennoiaHandleBack(); } catch {}
    });
    document.getElementById("nav-home").addEventListener("click", () => setMode("widgets"));
  </script>
</body>
</html>`;

  return {
    name: "ennoia-web-preview",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url || "";
        if (url === "/preview-android" || url === "/preview-android/") {
          res.statusCode = 200;
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(PREVIEW_HTML);
          return;
        }
        if (url.startsWith("/__ennoia_preview_img/")) {
          const name = path.basename(decodeURIComponent(url.slice("/__ennoia_preview_img/".length)));
          getDb();
          const imgPath = path.join(dbDir, "images", name);
          if (dbDir && fs.existsSync(imgPath)) {
            res.statusCode = 200;
            res.end(fs.readFileSync(imgPath));
            return;
          }
          res.statusCode = 404;
          res.end();
          return;
        }
        if (url === "/__ennoia_preview_rpc" && req.method === "POST") {
          let body = "";
          req.on("data", (chunk) => { body += String(chunk); });
          req.on("end", () => {
            try {
              const { cmd, args } = JSON.parse(body || "{}") as { cmd: string; args?: Record<string, unknown> };
              const result = handleRpc(cmd, args || {});
              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: true, result }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: false, error: String(e) }));
            }
          });
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  clearScreen: false,
  plugins: [ennoiaWebPreviewPlugin()],
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: { target: "es2022" },
});
