import "katex/dist/katex.min.css";
import "./styles.css";
import { openUrl } from "@tauri-apps/plugin-opener";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  api,
  fileToDataUrl,
  imageSrc,
  type Block,
  type Page,
  type PageComment,
  type PageMeta,
  type PageRelations,
  type RelationDirection,
  type RelationType,
  type RowProps,
  type SearchHit,
  type SidebarSection,
} from "./api.ts";
import { buildAllPagesContext } from "./ai.ts";
import { ChatPanel } from "./chat.ts";
import { Editor, type PickedFile, type PickedImage } from "./editor.ts";
import { RelationMapView } from "./graph.ts";
import { applyI18nToDom, getLang, LANGUAGES, setLang, t, type Lang } from "./i18n.ts";
import { ICONS } from "./icons.ts";
import {
  basename,
  categoryLabel,
  directionSymbol,
  effectiveDirection,
  effectiveRelationLabel,
  escapeHtml,
  extractOutline,
  formatDueDateShort,
  formatRelativeTimeId,
  GLOBAL_MAP_SCOPE,
  isPageVisible,
  isUnderProject,
  listProjectScopes,
  newBlock,
  normalizeBlocks,
  normalizePriority,
  normalizeStatus,
  parentChain,
  parseDbColumns,
  priorityLabel,
  projectScopePages,
  rootProjectOf,
  ROW_PRIORITIES,
  ROW_STATUSES,
  sortRows,
  statusLabel,
  uid,
} from "./lib.ts";
import {
  blocksToMarkdown,
  databaseToMarkdown,
  mapToMarkdown,
  markdownToBlocks,
  pageToStandaloneHtml,
  type MapMarkdownNode,
} from "./markdown.ts";
import { TEMPLATES, type DbTemplateRow } from "./templates.ts";
import { VoicePanel } from "./voice.ts";
import {
  getAuthSession,
  getE2eePassphrase,
  isCloudConfigured,
  setE2eePassphrase,
  signInEmail,
  signOutAccount,
  signUpEmail,
  subscribeCloudChanges,
  supabase,
  syncWithCloud,
  type SyncProgress,
} from "./sync.ts";
import type { RealtimeChannel, User } from "@supabase/supabase-js";

const NAV_GLOBAL_GRAPH = "__global_graph__";
const NAV_LIBRARY = "__library__";
const NAV_HOME = "__home__";
const LAST_PROJECT_SCOPE_KEY = "ennoia.lastProjectScope";
const PAGE_STYLE_KEY = "ennoia.pageStyle";
const RECENTS_COLLAPSED_KEY = "ennoia.recentsCollapsed";

const LAST_PAGE_KEY = "ennoia.lastPage";
const EXPANDED_KEY = "ennoia.expanded";
const THEME_KEY = "ennoia.theme";
const LIGHT_STYLE_KEY = "ennoia.lightStyle";
const DARK_STYLE_KEY = "ennoia.darkStyle";
const DARK_INIT_KEY = "ennoia.darkInitV2";
const ACCENT_KEY = "ennoia.accent";
const SIDE_KEY = "ennoia.sideCollapsed";

type ThemeMode = "light" | "dark" | "system";
type LightStyleId = "chalk" | "pure" | "sepia" | "mist";
type DarkStyleId = "obsidian" | "aurora" | "emerald" | "graphite" | "amoled";

const LIGHT_STYLES: Array<{ id: LightStyleId; label: string; bg: string; side: string; desc: string }> = [
  { id: "chalk", label: "Warm Chalk", bg: "#f3f2ee", side: "#eceae3", desc: "Kertas linen hangat" },
  { id: "pure", label: "Warm Pure", bg: "#faf9f6", side: "#f3f2ee", desc: "Terang bersih & lega" },
  { id: "sepia", label: "Sepia Paper", bg: "#f5efe6", side: "#ede5d8", desc: "Nyaman baca panjang" },
  { id: "mist", label: "Cool Mist", bg: "#f8f9fb", side: "#eff1f5", desc: "Putih netral sejuk" },
];

const DARK_STYLES: Array<{ id: DarkStyleId; label: string; bg: string; glow: string }> = [
  { id: "obsidian", label: "Obsidian Black", bg: "#121214", glow: "#22242a" },
  { id: "graphite", label: "Graphite Matte", bg: "#191919", glow: "#525252" },
  { id: "amoled", label: "Pitch OLED", bg: "#000000", glow: "#3f3f46" },
  { id: "emerald", label: "Emerald Nocturne", bg: "#091110", glow: "#10b981" },
  { id: "aurora", label: "Aurora Nebula", bg: "#0c0e1a", glow: "#a855f7" },
];

const THEME_MODES: Array<{ id: ThemeMode; label: string; icon: string }> = [
  { id: "light", label: "Terang", icon: "☀️" },
  { id: "dark", label: "Gelap", icon: "🌙" },
  { id: "system", label: "Sistem", icon: "💻" },
];

const ACCENTS: Array<{ id: string; label: string; color: string }> = [
  { id: "neutral", label: "Netral", color: "#525252" },
  { id: "blue", label: "Biru", color: "#2383e2" },
  { id: "green", label: "Hijau", color: "#047857" },
  { id: "orange", label: "Oranye", color: "#c2410c" },
  { id: "rose", label: "Mawar", color: "#be123c" },
  { id: "teal", label: "Teal", color: "#0f766e" },
];

const EMOJIS = [
  "📄", "📝", "📌", "📚", "💡", "🎯", "🚀", "🌟", "✅", "📅", "🗓️", "⏰",
  "🔖", "📁", "🗂️", "🧠", "💼", "🏠", "❤️", "🔥", "⚡", "🌱", "🌈", "☕",
  "🍀", "🎨", "🎵", "📷", "🛠️", "🧪", "🔍", "💬", "📣", "🧩", "🏆", "🎁",
  "✈️", "🌍", "🧭", "💰", "📈", "📉", "🕹️", "🐣", "🦊", "🐙", "🍎", "✨",
];

const app = document.getElementById("app") as HTMLElement;
app.innerHTML = `
  <aside id="sidebar">
    <div class="side-head notion-side-head">
      <div class="side-head-left">
        <span class="brand-mark notion-mark" title="ἔννοια — Ennoia">${ICONS.ennoiaLogo}</span>
        <span class="brand-wordmark">ἔννοια</span>
        <button id="sidebar-collapse" type="button" class="icon-btn sm" title="Sembunyikan sidebar (Ctrl+\\)" aria-label="Sembunyikan sidebar">${ICONS.sidebarToggle}</button>
      </div>
      <div class="side-head-actions">
        <button id="side-top-graph" type="button" class="icon-btn sm" title="Graph & Peta Relasi (Ctrl+G)" aria-label="Graph">${ICONS.graph}</button>
        <button id="side-compose-btn" type="button" class="icon-btn sm" title="Halaman baru (Ctrl+N)" aria-label="Halaman baru">${ICONS.compose}</button>
      </div>
    </div>
    <div class="side-search notion-search-wrap">
      <span class="side-search-ico">${ICONS.search}</span>
      <input id="search" type="text" data-i18n-placeholder="searchPlaceholder" placeholder="${t("searchPlaceholder")}" autocomplete="off" spellcheck="false" />
      <button id="search-kbd-btn" type="button" class="search-kbd-pill" title="Quick Search (Ctrl+K)">Ctrl+K</button>
    </div>
    <div class="side-home-row">
      <button id="home-btn" type="button" class="side-home-pill" title="Home">
        <span class="nav-svg">${ICONS.home}</span>
        <span data-i18n="home">${t("home")}</span>
      </button>
      <button id="side-quick-ai" type="button" class="icon-btn sm" title="Ask Ennoia AI" aria-label="Ask AI">${ICONS.chat}</button>
      <button id="side-quick-graph" type="button" class="icon-btn sm" title="Project Graph & Relation Map (Ctrl+G)" aria-label="Graph">${ICONS.graph}</button>
    </div>
    <div class="side-nav-stack">
      <button id="new-page" type="button" class="tree-row side-nav-btn" title="New page (Ctrl+N)">
        <span class="nav-svg">${ICONS.compose}</span>
        <span class="tree-title" data-i18n="newPage">${t("newPage")}</span>
      </button>
      <button id="side-ai-btn" type="button" class="tree-row side-nav-btn" title="Open Ennoia AI chat">
        <span class="nav-svg">${ICONS.chat}</span>
        <span class="tree-title" data-i18n="askAi">${t("askAi")}</span>
      </button>
      <button id="side-voice-btn" type="button" class="tree-row side-nav-btn" title="Voice English — listen & speaking practice" aria-expanded="false">
        <span class="nav-svg" aria-hidden="true">🎧</span>
        <span class="tree-title" data-i18n="voiceEnglish">${t("voiceEnglish")}</span>
      </button>
      <button id="library-btn" type="button" class="tree-row side-nav-btn" title="Library — Recents, Favorites, Databases & All pages">
        <span class="nav-svg">${ICONS.library}</span>
        <span class="tree-title" data-i18n="library">${t("library")}</span>
      </button>
      <button id="global-graph-btn" type="button" class="tree-row side-nav-btn" title="Graph & Relation Map (Ctrl+G)">
        <span class="nav-svg">${ICONS.graph}</span>
        <span class="tree-title" data-i18n="graphAndMap">${t("graphAndMap")}</span>
      </button>
    </div>
    <nav class="side-scroll" id="side-scroll">
      <div id="search-results" class="side-section" hidden></div>
      <div id="tree-wrap">
        <div id="upcoming-section" class="side-section" hidden>
          <div id="upcoming-head" class="side-sec-head" title="Toggle Upcoming">
            <span class="side-sec-name" data-i18n="upcomingAgenda">${t("upcomingAgenda")}</span>
          </div>
          <div id="upcoming-list"></div>
        </div>
        <div id="recents-section" class="side-section" hidden>
          <div id="recents-head" class="side-sec-head" title="Toggle Recents">
            <span class="side-sec-name" data-i18n="recents">${t("recents")}</span>
          </div>
          <div id="recents-list"></div>
        </div>
        <div id="fav-section" class="side-section" hidden>
          <div class="side-label" data-i18n="favorites">${t("favorites")}</div>
          <div id="fav-list"></div>
        </div>
        <div id="page-tree" class="side-sections-wrap"></div>
        <button id="side-customize-btn" type="button" class="side-customize-btn" data-i18n="customizeSidebar" title="Customize sidebar">${t("customizeSidebar")}</button>
      </div>
    </nav>
    <div id="side-customize-pop" class="popover side-customize-pop" hidden>
      <div class="menu-label" data-i18n="showInSidebar">${t("showInSidebar")}</div>
      <label class="style-toggle-row"><span data-i18n="upcomingAgenda">${t("upcomingAgenda")}</span><input id="cust-upcoming" type="checkbox" /></label>
      <label class="style-toggle-row"><span data-i18n="recents">${t("recents")}</span><input id="cust-recents" type="checkbox" /></label>
      <label class="style-toggle-row"><span data-i18n="favorites">${t("favorites")}</span><input id="cust-favs" type="checkbox" /></label>
    </div>
    <div class="side-foot notion-side-foot">
      <div id="trash-panel" class="trash-pop-box" hidden>
        <div class="side-label trash-label" data-i18n="trash">${t("trash")}</div>
        <div id="trash-list"></div>
      </div>
      <button id="side-settings-btn" type="button" class="side-settings-row" title="Settings (Ctrl+,)" aria-label="Settings">
        <span class="nav-svg">${ICONS.settings}</span>
        <span data-i18n="settings">${t("settings")}</span>
        <span class="kbd-hint">Ctrl+,</span>
      </button>
      <div class="side-foot-bar">
        <button id="app-menu-btn" type="button" class="workspace-pill" title="Menu Workspace, Templat, Ekspor, Cadangan & Tema" aria-label="Menu Ennoia" aria-expanded="false">
          <span class="ws-avatar">${ICONS.ennoiaLogo}</span>
          <span class="ws-label">Ennoia</span>
          <span class="ws-chev">${ICONS.chevronDown}</span>
        </button>
        <div class="side-foot-icons">
          <button id="trash-toggle" type="button" class="icon-btn sm trash-icon-btn" title="Sampah" aria-label="Sampah">${ICONS.trash}<span id="trash-count" class="trash-mini-count"></span></button>
          <button id="theme-toggle" type="button" class="icon-btn sm" title="Ganti tema (Ctrl+Shift+L)" aria-label="Ganti tema">${ICONS.moon}</button>
          <button id="side-help-btn" type="button" class="icon-btn sm" title="Pintasan Papan Tik (Ctrl+/)" aria-label="Pintasan Papan Tik">${ICONS.help}</button>
        </div>
      </div>
    </div>
    <div id="sidebar-resize" class="sidebar-resize" title="Tarik untuk ubah lebar sidebar"></div>
  </aside>
  <main id="main">
    <div id="tabbar" class="notion-tabbar">
      <div class="tabbar-nav">
        <button id="sidebar-expand" type="button" class="icon-btn sm" title="Tampilkan sidebar (Ctrl+\\)" aria-label="Tampilkan sidebar" hidden>${ICONS.sidebarToggle}</button>
        <button id="nav-back" type="button" class="icon-btn sm" title="Kembali (Ctrl+[)" aria-label="Kembali" disabled>${ICONS.chevronLeft}</button>
        <button id="nav-fwd" type="button" class="icon-btn sm" title="Maju (Ctrl+])" aria-label="Maju" disabled>${ICONS.chevronRight}</button>
      </div>
      <div id="tabs-strip" class="tabs-strip" role="tablist" aria-label="Tab terbuka"></div>
      <button id="tab-new" type="button" class="icon-btn sm tab-new-btn" title="Tab halaman baru (Ctrl+N)" aria-label="Halaman baru">${ICONS.plus}</button>
    </div>
    <header id="topbar" class="notion-topbar">
      <div class="topbar-left">
        <button id="mobile-menu-btn" type="button" class="icon-btn sm mobile-menu-btn" title="Kembali ke Beranda" aria-label="Kembali">${ICONS.arrowLeft}</button>
        <div id="breadcrumbs" class="breadcrumbs"></div>
      </div>
      <div class="topbar-actions">
        <span id="save-status" class="save-status"></span>
        <span id="word-count" class="word-count"></span>
        <button id="sync-btn" type="button" class="sync-pill-btn" title="Akun & Sinkronisasi Cloud (Laptop ↔ Android)">
          <span class="sync-dot"></span>
          <span id="sync-btn-label">Cloud</span>
        </button>
        <button id="width-toggle" type="button" class="icon-btn" title="Lebar halaman penuh / standar" aria-label="Ubah lebar halaman" aria-pressed="false">⬌</button>
        <button id="share-btn" type="button" class="topbar-share-btn" title="Bagikan, Salin Tautan, PDF & Publikasikan HTML" aria-label="Bagikan" aria-expanded="false">Bagikan</button>
        <button id="rel-toggle" type="button" class="icon-btn rel-top-btn" title="Relasi kesinambungan & Backlinks halaman ini" aria-label="Relasi halaman" aria-expanded="false">${ICONS.graph}<span id="rel-badge" class="rel-badge" hidden></span></button>
        <button id="fav-toggle" type="button" class="icon-btn" title="Favorit" aria-label="Favorit">${ICONS.star}</button>
        <button id="page-more-btn" type="button" class="icon-btn" title="Aksi halaman & tampilan" aria-label="Aksi halaman" aria-expanded="false">${ICONS.dots}</button>
        <!-- Compact internal action triggers kept accessible for keyboard & panel wiring -->
        <button id="find-toggle" type="button" class="icon-btn" hidden aria-label="Cari di halaman"></button>
        <button id="style-btn" type="button" class="icon-btn style-top-btn" hidden aria-label="Gaya halaman" aria-expanded="false">Aa</button>
        <button id="cover-btn" type="button" class="icon-btn" hidden aria-label="Ganti sampul"></button>
        <button id="lock-toggle" type="button" class="icon-btn" hidden aria-label="Kunci halaman" aria-pressed="false"></button>
        <button id="history-btn" type="button" class="icon-btn" hidden aria-label="Riwayat versi"></button>
        <button id="ai-toggle" type="button" class="icon-btn" hidden aria-label="Tanya Ennoia (AI)" aria-expanded="false"></button>
        <button id="trash-page" type="button" class="icon-btn" hidden aria-label="Pindahkan ke sampah"></button>
      </div>
    </header>
    <div id="share-popover" class="popover share-popover" hidden>
      <div class="share-tabs">
        <button type="button" class="share-tab active" data-share-tab="share">Bagikan</button>
        <button type="button" class="share-tab" data-share-tab="publish">Publikasikan Web</button>
      </div>
      <div id="share-pane-share" class="share-pane">
        <div class="share-owner">
          <span class="ws-avatar">E</span>
          <div class="share-owner-info">
            <div class="share-owner-name">Workspace Lokal Ennoia (Anda)</div>
            <div class="share-owner-sub">Tersimpan 100% offline di perangkat ini · Akses penuh</div>
          </div>
        </div>
        <div class="share-actions-grid">
          <button type="button" class="nm-item" data-share-act="copy-link">${ICONS.link}<span class="nm-label">Salin tautan halaman</span><span class="nm-kbd">Ctrl+L</span></button>
          <button type="button" class="nm-item" data-share-act="copy-md">${ICONS.copy}<span class="nm-label">Salin sebagai Markdown</span></button>
          <button type="button" class="nm-item" data-share-act="export-md">${ICONS.exportDoc}<span class="nm-label">Simpan berkas Markdown (.md)</span></button>
          <button type="button" class="nm-item" data-share-act="print-pdf">🖨️<span class="nm-label">Cetak / Simpan sebagai PDF</span></button>
        </div>
      </div>
      <div id="share-pane-publish" class="share-pane" hidden>
        <p class="share-pub-desc">Ekspor halaman ini menjadi berkas <b>HTML mandiri</b> dengan tampilan persis Notion (mendukung mode terang & gelap otomatis) yang bisa dibuka di browser mana saja atau diunggah ke web.</p>
        <button type="button" class="primary-btn small share-pub-btn" data-share-act="export-html">🌐 Ekspor Halaman Web (.html)</button>
      </div>
    </div>
    <div id="page-more-menu" class="popover notion-more-menu" hidden>
      <div class="nm-search-wrap">
        <span class="nm-search-ico">${ICONS.search}</span>
        <input id="nm-search" type="text" placeholder="Cari aksi…" autocomplete="off" spellcheck="false" />
      </div>
      <div id="nm-list" class="nm-list"></div>
      <div id="nm-foot" class="nm-foot"></div>
    </div>
    <div id="find-panel" class="find-panel" hidden>
      <input id="find-input" type="text" placeholder="Cari di halaman…" autocomplete="off" spellcheck="false" />
      <span id="find-count" class="find-count"></span>
      <button id="find-prev" type="button" class="fb-btn" title="Sebelumnya (Shift+Enter)" aria-label="Kecocokan sebelumnya">↑</button>
      <button id="find-next" type="button" class="fb-btn" title="Berikutnya (Enter)" aria-label="Kecocokan berikutnya">↓</button>
      <input id="replace-input" type="text" placeholder="Ganti dengan…" autocomplete="off" spellcheck="false" />
      <button id="replace-one" type="button" class="find-act" title="Ganti kecocokan ini">Ganti</button>
      <button id="replace-all" type="button" class="find-act" title="Ganti semua kecocokan">Semua</button>
      <button id="find-close" type="button" class="fb-btn" title="Tutup (Esc)" aria-label="Tutup pencarian">✕</button>
    </div>
    <div id="history-panel" class="history-panel" hidden>
      <div class="panel-head">
        <span class="panel-title">🕘 Riwayat versi</span>
        <button id="history-close" type="button" class="icon-btn sm" title="Tutup" aria-label="Tutup riwayat">✕</button>
      </div>
      <button id="snapshot-btn" type="button" class="primary-btn small">Simpan versi sekarang</button>
      <div id="history-list" class="history-list"></div>
    </div>
    <div id="rel-panel" class="history-panel rel-panel" hidden>
      <div class="panel-head">
        <span class="panel-title">🕸️ Relasi & Kesinambungan</span>
        <div class="rel-head-actions">
          <button id="rel-open-graph" type="button" class="rmap-mini-btn" title="Buka halaman ini di Graph">Lihat di Graph ↗</button>
          <button id="rel-close" type="button" class="icon-btn sm" title="Tutup" aria-label="Tutup panel relasi">✕</button>
        </div>
      </div>
      <div id="rel-panel-body" class="rel-panel-body"></div>
    </div>
    <div id="style-panel" class="history-panel style-panel" hidden>
      <div class="panel-head">
        <span class="panel-title">Aa Gaya Halaman</span>
        <button id="style-close" type="button" class="icon-btn sm" title="Tutup" aria-label="Tutup gaya halaman">✕</button>
      </div>
      <div class="style-font-row" role="group" aria-label="Jenis huruf">
        <button type="button" class="style-font-btn" data-pfont="sans"><span class="sf-sample sf-sans">Ag</span><span>Default</span></button>
        <button type="button" class="style-font-btn" data-pfont="serif"><span class="sf-sample sf-serif">Ag</span><span>Serif</span></button>
        <button type="button" class="style-font-btn" data-pfont="mono"><span class="sf-sample sf-mono">Ag</span><span>Mono</span></button>
      </div>
      <label class="style-toggle-row">
        <span>Teks kecil</span>
        <input id="style-small-text" type="checkbox" />
      </label>
      <label class="style-toggle-row">
        <span>Lebar penuh</span>
        <input id="style-full-width" type="checkbox" />
      </label>
      <label class="style-toggle-row">
        <span>Daftar isi (Outline)</span>
        <input id="style-outline" type="checkbox" />
      </label>
    </div>
    <div id="home-view" class="home-view" hidden></div>
    <div id="library-view" class="library-view" hidden>
      <div class="lib-inner">
        <div class="lib-head">
          <h1 class="lib-title">📚 Library</h1>
          <button id="lib-new-page" type="button" class="primary-btn small">＋ Halaman baru</button>
        </div>
        <div class="lib-bar">
          <div id="lib-tabs" class="lib-tabs" role="tablist">
            <button type="button" class="lib-tab active" data-lib-tab="recent">🕒 Terbaru</button>
            <button type="button" class="lib-tab" data-lib-tab="favorites">★ Favorit</button>
            <button type="button" class="lib-tab" data-lib-tab="databases">🗂️ Database</button>
            <button type="button" class="lib-tab" data-lib-tab="maps">🗺️ Peta</button>
            <button type="button" class="lib-tab" data-lib-tab="all">📄 Semua</button>
          </div>
          <input id="lib-search" type="text" class="rmap-filter lib-search" placeholder="Filter halaman…" autocomplete="off" spellcheck="false" />
        </div>
        <div class="lib-table-wrap">
          <table class="lib-table">
            <thead>
              <tr>
                <th>Nama halaman</th>
                <th>Grup / Sumber</th>
                <th>Jenis</th>
                <th>Terakhir diubah</th>
                <th></th>
              </tr>
            </thead>
            <tbody id="lib-rows"></tbody>
          </table>
          <div id="lib-empty" class="db-empty" hidden></div>
        </div>
      </div>
    </div>
    <div id="global-map-wrap" class="global-map-wrap" hidden>
      <div id="project-graph-bar" class="project-graph-bar">
        <div class="pbar-left">
          <span class="pbar-label">Project</span>
          <select id="project-scope-select" class="rmap-select pbar-select" aria-label="Pilih project"></select>
          <button id="project-open-page" type="button" class="rmap-btn" title="Buka halaman utama project ini">📄 Buka halaman ↗</button>
        </div>
        <div class="pbar-right">
          <button id="project-new-folder" type="button" class="rmap-btn primary" title="Buat halaman project baru beserta ruang graph terpisah">＋ Project baru</button>
          <button id="project-new-map" type="button" class="rmap-btn" title="Buat papan peta relasi khusus">🗺️ Peta baru</button>
        </div>
      </div>
      <div id="global-map-host" class="global-map-host"></div>
    </div>
    <div id="birthday-banner" class="bday-banner" hidden></div>
    <div id="page-scroll">
      <div id="page-cover" class="page-cover" hidden>
        <img id="page-cover-img" alt="Sampul halaman" />
        <div class="cover-actions">
          <button type="button" class="cover-btn" data-cover-act="change">Ganti sampul</button>
          <button type="button" class="cover-btn" data-cover-act="remove">Hapus sampul</button>
        </div>
      </div>
      <div id="page-inner">
        <div id="page-hover-bar" class="page-hover-bar">
          <button type="button" class="ph-btn" data-ph-act="icon">🙂 Ubah ikon</button>
          <button type="button" class="ph-btn" data-ph-act="cover">🖼️ Sampul</button>
          <button type="button" class="ph-btn" data-ph-act="comment">💬 Komentar</button>
        </div>
        <div id="page-head">
          <button id="page-icon" type="button" class="page-icon" title="Ubah ikon"></button>
          <textarea id="page-title" rows="1" placeholder="Tanpa judul" maxlength="200" spellcheck="false"></textarea>
          <div id="emoji-picker" class="popover emoji-picker" hidden></div>
        </div>
        <div id="page-comments" class="comments-box" hidden></div>
        <div id="page-view-tabs" class="page-view-tabs" hidden>
          <button type="button" class="pview-tab active" data-pview="content" id="pview-tab-content">📄 Isi halaman</button>
          <button type="button" class="pview-tab" data-pview="graph" id="pview-tab-graph">🕸️ Graph project<span id="pview-graph-count" class="pview-count" hidden></span></button>
        </div>
        <div id="db-view" class="db-view" hidden>
          <div class="db-toolbar">
            <div class="db-toolbar-left">
              <div class="rmap-seg db-view-seg" role="group" aria-label="Tampilan database">
                <button type="button" class="rmap-seg-btn active" data-db-view="table">⊞ Tabel</button>
                <button type="button" class="rmap-seg-btn" data-db-view="kanban">◫ Kanban</button>
                <button type="button" class="rmap-seg-btn" data-db-view="gallery">▦ Galeri</button>
                <button type="button" class="rmap-seg-btn" data-db-view="list">☰ Daftar</button>
                <button type="button" class="rmap-seg-btn" data-db-view="calendar">📅 Kalender</button>
                <button type="button" class="rmap-seg-btn" data-db-view="timeline">📊 Timeline</button>
              </div>
              <span id="db-count" class="db-count"></span>
            </div>
            <div class="db-toolbar-right">
              <input id="db-search" type="text" class="db-search-input" placeholder="Cari baris…" autocomplete="off" spellcheck="false" />
              <label class="db-tool" for="db-filter">Filter
                <select id="db-filter" class="db-select" aria-label="Filter status"></select>
              </label>
              <label class="db-tool" for="db-sort">Urutkan
                <select id="db-sort" class="db-select" aria-label="Urutkan baris"></select>
              </label>
              <button id="db-cols-btn" type="button" class="rmap-btn" title="Atur tampil/sembunyi kolom, urutan kolom, dan kepadatan baris">⚙ Kolom</button>
              <button id="db-add-prop" type="button" class="rmap-btn" title="Tambah kolom properti kustom (mis. Estimasi jam, Level, Tag)">＋ Properti</button>
              <button id="db-new-row" type="button" class="primary-btn small db-new-btn">＋ Baris baru</button>
            </div>
          </div>
          <div id="db-cols-pop" class="popover db-cols-pop" hidden></div>
          <form id="db-prop-form" class="db-prop-form" hidden>
            <input id="db-prop-name" type="text" class="rmap-input" placeholder="Nama properti baru (mis. Estimasi jam, Level, Tag…)" maxlength="60" autocomplete="off" />
            <button type="submit" class="rmap-btn primary">Tambah kolom</button>
            <button type="button" id="db-prop-cancel" class="rmap-btn">Batal</button>
          </form>
          <div id="db-lock-note" class="db-lock-note" hidden>🔒 Halaman terkunci — buka kunci untuk mengubah baris.</div>
          <div id="db-table-wrap" class="db-table-wrap">
            <table class="db-table">
              <thead id="db-thead"></thead>
              <tbody id="db-rows"></tbody>
            </table>
            <div id="db-empty" class="db-empty" hidden></div>
            <div id="db-summary" class="db-summary" hidden></div>
          </div>
          <div id="db-kanban" class="db-kanban" hidden></div>
          <div id="db-gallery" class="db-gallery" hidden></div>
          <div id="db-list" class="db-list" hidden></div>
          <div id="db-calendar" class="db-calendar" hidden></div>
          <div id="db-timeline" class="db-timeline" hidden></div>
        </div>
        <div id="map-view" class="map-view" hidden></div>
        <div id="blocks"></div>
        <div id="empty-starter" class="empty-starter" hidden>
          <div class="es-label">Mulai dengan</div>
          <div class="es-pills">
            <button type="button" class="es-pill primary" data-es="ai">${ICONS.sparkle}<span>Tanya AI</span></button>
            <button type="button" class="es-pill" data-es="db">${ICONS.database}<span>Database</span></button>
            <button type="button" class="es-pill" data-es="map">${ICONS.graph}<span>Peta Relasi</span></button>
            <button type="button" class="es-pill" data-es="tpl">${ICONS.template}<span>Templat</span></button>
            <button type="button" class="es-pill" data-es="import">${ICONS.importMd}<span>Impor Markdown</span></button>
          </div>
        </div>
        <div id="page-tail" title="Klik untuk menambah blok"></div>
      </div>
      <aside id="outline-box" class="outline-box" hidden aria-label="Daftar isi halaman"></aside>
    </div>
    <button id="fab-ai" type="button" class="fab-ai" title="Tanya Ennoia AI" aria-label="Tanya Ennoia AI">${ICONS.sparkle}</button>
    <div id="empty-state" hidden>
      <div class="empty-card">
        <div class="empty-icon">📄</div>
        <p>Belum ada halaman yang terbuka.</p>
        <button id="empty-new" type="button" class="primary-btn">＋ Halaman baru</button>
      </div>
    </div>
    <aside id="side-peek" class="side-peek" hidden aria-label="Side Peek">
      <div id="peek-resize" class="peek-resize" title="Tarik untuk ubah lebar Side Peek · Klik 2× untuk ubah ukuran cepat"></div>
      <header class="peek-topbar">
        <div class="peek-top-left">
          <button id="peek-close" type="button" class="icon-btn sm" title="Tutup Side Peek (Esc)" aria-label="Tutup Side Peek">${ICONS.chevronDoubleRight}</button>
          <button id="peek-expand" type="button" class="icon-btn sm" title="Buka sebagai halaman penuh" aria-label="Buka halaman penuh">${ICONS.expand}</button>
          <span id="peek-row-nav" class="peek-row-nav" hidden>
            <span class="peek-sep"></span>
            <button id="peek-prev" type="button" class="icon-btn sm" title="Baris sebelumnya (Alt+↑)" aria-label="Baris sebelumnya">${ICONS.arrowUp}</button>
            <button id="peek-next" type="button" class="icon-btn sm" title="Baris berikutnya (Alt+↓)" aria-label="Baris berikutnya">${ICONS.arrowDown}</button>
            <span id="peek-row-pos" class="peek-row-pos"></span>
          </span>
        </div>
        <div class="peek-top-right">
          <span id="peek-save-status" class="save-status"></span>
          <button id="peek-copy-link" type="button" class="icon-btn sm" title="Salin tautan halaman" aria-label="Salin tautan">${ICONS.link}</button>
          <button id="peek-fav" type="button" class="icon-btn sm" title="Favorit" aria-label="Favorit">${ICONS.star}</button>
          <button id="peek-lock" type="button" class="icon-btn sm" title="Kunci halaman" aria-label="Kunci halaman">${ICONS.unlock}</button>
          <button id="peek-trash" type="button" class="icon-btn sm" title="Pindahkan ke sampah" aria-label="Pindahkan ke sampah">${ICONS.trash}</button>
        </div>
      </header>
      <div id="peek-scroll" class="peek-scroll">
        <div class="peek-inner">
          <div class="peek-head">
            <span id="peek-icon" class="peek-icon">📄</span>
            <textarea id="peek-title" class="peek-title" rows="1" placeholder="Tanpa judul" maxlength="200" spellcheck="false"></textarea>
          </div>
          <div id="peek-props" class="peek-props" hidden></div>
          <div id="peek-comments" class="comments-box peek-comments"></div>
          <div id="peek-blocks"></div>
          <div id="peek-tail" class="peek-tail" title="Klik untuk menambah blok"></div>
        </div>
      </div>
    </aside>
  </main>
  <div id="quick-modal" class="quick-backdrop" hidden role="dialog" aria-modal="true" aria-label="Pencarian cepat">
    <div class="quick-card">
      <div class="quick-input-wrap">
        <span class="quick-icon">🔍</span>
        <input id="quick-input" type="text" placeholder="Cari halaman atau ketik perintah… (Enter buka · Alt+Enter Side Peek)" autocomplete="off" spellcheck="false" />
        <kbd class="quick-esc">Esc</kbd>
      </div>
      <div id="quick-list" class="quick-list"></div>
    </div>
  </div>
  <div id="move-modal" class="quick-backdrop" hidden role="dialog" aria-modal="true" aria-label="Pindahkan halaman">
    <div class="quick-card">
      <div class="quick-input-wrap">
        <span class="quick-icon">↪</span>
        <input id="move-input" type="text" placeholder="Pindahkan halaman ini ke grup atau halaman lain…" autocomplete="off" spellcheck="false" />
        <kbd class="quick-esc">Esc</kbd>
      </div>
      <div id="move-list" class="quick-list"></div>
    </div>
  </div>
  <div id="tpl-modal" class="quick-backdrop" hidden role="dialog" aria-modal="true" aria-label="Galeri Templat Notion">
    <div class="tpl-card">
      <div class="tpl-head">
        <div>
          <h2 class="tpl-title">📋 Galeri Templat</h2>
          <p class="tpl-sub">Pilih templat halaman atau database siap pakai ala Notion</p>
        </div>
        <button id="tpl-close" type="button" class="icon-btn sm" title="Tutup (Esc)">✕</button>
      </div>
      <div id="tpl-tabs" class="lib-tabs">
        <button type="button" class="lib-tab active" data-tpl-cat="all">✦ Semua</button>
        <button type="button" class="lib-tab" data-tpl-cat="dokumen">📄 Dokumen</button>
        <button type="button" class="lib-tab" data-tpl-cat="database">🗂️ Database</button>
      </div>
      <div id="tpl-grid" class="tpl-grid"></div>
    </div>
  </div>
  <div id="mobile-hub" class="m-hub" aria-label="Beranda Ennoia Android">
    <header class="m-topbar">
      <button id="m-avatar-btn" type="button" class="m-avatar-btn" aria-label="Ennoia · Akun & Pengaturan Workspace">
        <span id="m-avatar-letter" class="m-avatar-logo">${ICONS.ennoiaLogo}</span>
        <span id="m-avatar-dot" class="m-avatar-dot" hidden></span>
      </button>
      <nav class="m-nav-pills" aria-label="Navigasi utama">
        <button type="button" class="m-nav-pill active" data-mtab="home" aria-label="Beranda">${ICONS.home}</button>
        <button type="button" class="m-nav-pill" data-mtab="graph" aria-label="Graph & Peta Relasi">${ICONS.graph}</button>
        <button type="button" class="m-nav-pill" data-mtab="library" aria-label="Perpustakaan & Database">${ICONS.library}</button>
        <button type="button" class="m-nav-pill" data-mtab="cloud" aria-label="Sinkronisasi Cloud">
          ${ICONS.cloud}
          <span id="m-cloud-dot" class="m-cloud-dot" hidden></span>
        </button>
      </nav>
    </header>
    <div id="m-hub-scroll" class="m-hub-scroll"></div>
    <div class="m-dock" role="toolbar" aria-label="Aksi cepat">
      <button id="m-dock-search" type="button" class="m-dock-circle" aria-label="Cari halaman">${ICONS.search}</button>
      <button id="m-dock-bar" type="button" class="m-dock-bar" aria-label="Cari halaman atau modul">
        <span class="m-dock-bar-ico">${ICONS.search}</span>
        <span class="m-dock-bar-txt">Cari halaman atau modul…</span>
      </button>
      <button id="m-dock-new" type="button" class="m-dock-circle" aria-label="Buat halaman baru">${ICONS.compose}</button>
    </div>
  </div>
  <div id="mobile-search-sheet" class="m-search-sheet" hidden role="dialog" aria-modal="true" aria-label="Cari di Ennoia">
    <div class="m-search-head">
      <button id="m-search-back" type="button" class="m-ico-btn" aria-label="Tutup pencarian">${ICONS.arrowLeft}</button>
      <input id="m-search-input" type="search" class="m-search-input" placeholder="Cari halaman, modul, atau isi catatan…" autocomplete="off" spellcheck="false" />
      <button id="m-search-clear" type="button" class="m-ico-btn" aria-label="Hapus kata kunci" hidden>${ICONS.close}</button>
    </div>
    <div id="m-search-body" class="m-search-body"></div>
  </div>
  <div id="mobile-action-sheet" class="m-sheet-backdrop" hidden role="dialog" aria-modal="true" aria-label="Menu opsi">
    <div class="m-sheet-panel">
      <div class="m-sheet-handle" aria-hidden="true"></div>
      <div id="m-sheet-body" class="m-sheet-body"></div>
    </div>
  </div>
  <div id="mobile-backdrop" class="mobile-backdrop" hidden></div>
  <div id="onboarding-modal" class="onb-backdrop" hidden role="dialog" aria-modal="true" aria-label="Pengaturan Awal Ennoia">
    <div class="onb-card">
      <div class="onb-brand">
        <span class="onb-logo">${ICONS.ennoiaLogo}</span>
        <div>
          <h2 class="onb-title" id="onb-heading">ἔννοια — Selamat datang</h2>
          <p class="onb-sub" id="onb-sub">Pilih tampilan favoritmu dan kenalan singkat sebelum mulai.</p>
        </div>
      </div>
      <form id="onb-form" class="auth-form">
        <div>
          <div class="onb-sec-label" data-i18n="onbLangLabel">${t("onbLangLabel")}</div>
          <div class="theme-mode-row" role="group" aria-label="Language">
            ${LANGUAGES.map(
              (l) =>
                `<button type="button" class="theme-mode-btn" data-onb-lang="${l.id}" aria-pressed="${getLang() === l.id}"><span aria-hidden="true">${l.flag}</span>${l.native}</button>`,
            ).join("")}
          </div>
        </div>
        <div>
          <div class="onb-sec-label" data-i18n="onbThemeLabel">${t("onbThemeLabel")}</div>
          <div class="onb-theme-grid" role="group" aria-label="Choose theme">
            <button type="button" class="onb-theme-card" data-onb-theme="chalk">
              <span class="onb-preview p-chalk"><span class="p-side"></span><span class="p-body"><span class="p-line"></span><span class="p-line sm"></span></span></span>
              <span class="onb-t-name">Warm Chalk</span>
              <span class="onb-t-desc" data-i18n="themeChalkDesc">${t("themeChalkDesc")}</span>
            </button>
            <button type="button" class="onb-theme-card" data-onb-theme="light">
              <span class="onb-preview p-light"><span class="p-side"></span><span class="p-body"><span class="p-line"></span><span class="p-line sm"></span></span></span>
              <span class="onb-t-name">Warm Pure</span>
              <span class="onb-t-desc" data-i18n="themePureDesc">${t("themePureDesc")}</span>
            </button>
            <button type="button" class="onb-theme-card" data-onb-theme="dark">
              <span class="onb-preview p-dark"><span class="p-side"></span><span class="p-body"><span class="p-line"></span><span class="p-line sm"></span></span></span>
              <span class="onb-t-name">Obsidian</span>
              <span class="onb-t-desc" data-i18n="themeObsidianDesc">${t("themeObsidianDesc")}</span>
            </button>
            <button type="button" class="onb-theme-card" data-onb-theme="system">
              <span class="onb-preview p-sys"><span class="p-side"></span><span class="p-body"></span></span>
              <span class="onb-t-name" data-i18n="themeSystemName">${t("themeSystemName")}</span>
              <span class="onb-t-desc" data-i18n="themeSystemDesc">${t("themeSystemDesc")}</span>
            </button>
          </div>
        </div>
        <div>
          <div class="onb-sec-label" data-i18n="onbIdentityLabel">${t("onbIdentityLabel")}</div>
          <div class="onb-fields">
            <label class="onb-field">
              <span data-i18n="onbNameLabel">${t("onbNameLabel")}</span>
              <input id="onb-name" type="text" name="name" data-i18n-placeholder="onbNamePlaceholder" placeholder="${t("onbNamePlaceholder")}" maxlength="60" required autocomplete="off" />
            </label>
            <label class="onb-field">
              <span data-i18n="onbBirthdayLabel">${t("onbBirthdayLabel")}</span>
              <input id="onb-birthday" type="date" name="birthday" />
            </label>
          </div>
        </div>
        <div class="onb-privacy" data-i18n="onbPrivacy">${t("onbPrivacy")}</div>
        <div class="onb-actions">
          <button type="button" id="onb-cancel" class="bday-close" data-i18n="onbCancel" hidden>${t("onbCancel")}</button>
          <button type="submit" id="onb-submit" class="onb-submit">${t("onbStart")}</button>
        </div>
      </form>
    </div>
  </div>
  <div id="settings-modal" class="set-backdrop" hidden role="dialog" aria-modal="true" aria-label="Settings">
    <div class="set-dialog">
      <nav class="set-nav" aria-label="Settings Categories">
        <div class="set-nav-title" data-i18n="setNavTitle">${t("setNavTitle")}</div>
        <button type="button" class="set-tab active" data-set-tab="profile">👤 <span data-i18n="setTabProfile">${t("setTabProfile")}</span></button>
        <button type="button" class="set-tab" data-set-tab="appearance">🎨 <span data-i18n="setTabAppearance">${t("setTabAppearance")}</span></button>
        <button type="button" class="set-tab" data-set-tab="editor">📝 <span data-i18n="setTabEditor">${t("setTabEditor")}</span></button>
        <button type="button" class="set-tab" data-set-tab="cloud">☁️ <span data-i18n="setTabCloud">${t("setTabCloud")}</span></button>
        <button type="button" class="set-tab" data-set-tab="data">💾 <span data-i18n="setTabData">${t("setTabData")}</span></button>
        <button type="button" class="set-tab" data-set-tab="about">ℹ️ <span data-i18n="setTabAbout">${t("setTabAbout")}</span></button>
      </nav>
      <div class="set-content">
        <div class="set-head">
          <h2 id="set-title">${t("setTabProfile")}</h2>
          <button type="button" id="set-close" class="icon-btn sm" title="Close (Esc)" aria-label="Close settings">${ICONS.close}</button>
        </div>
        <div id="set-body" class="set-body"></div>
      </div>
    </div>
  </div>
  <div id="auth-modal" class="quick-backdrop" hidden role="dialog" aria-modal="true" aria-label="Akun & Sinkronisasi Cloud">
    <div class="auth-card">
      <div class="tpl-head">
        <div>
          <h2 class="tpl-title">☁️ Akun & Sinkronisasi Ennoia</h2>
          <p class="tpl-sub">Hubungkan Laptop & Android secara otomatis lewat Supabase Cloud</p>
        </div>
        <button id="auth-close" type="button" class="icon-btn sm" title="Tutup (Esc)">✕</button>
      </div>
      <div id="auth-body"></div>
    </div>
  </div>
  <div id="shortcuts-modal" class="shortcuts-backdrop" hidden role="dialog" aria-modal="true" aria-label="Pintasan Papan Tik">
    <div class="shortcuts-card">
      <div class="panel-head">
        <span class="panel-title">⌨️ Pintasan Papan Tik Ennoia</span>
        <button id="shortcuts-close" type="button" class="icon-btn sm" title="Tutup (Esc)" aria-label="Tutup">✕</button>
      </div>
      <div class="shortcuts-grid">
        <div class="sc-group">
          <div class="sc-title">Navigasi & Tampilan</div>
          <div class="sc-row"><span>Cari cepat / pindah halaman</span><kbd>Ctrl+K</kbd> / <kbd>Ctrl+P</kbd></div>
          <div class="sc-row"><span>Sembunyikan / tampilkan sidebar</span><kbd>Ctrl+\</kbd></div>
          <div class="sc-row"><span>Ganti tema Terang / Gelap</span><kbd>Ctrl+Shift+L</kbd></div>
          <div class="sc-row"><span>Kembali / Maju</span><kbd>Ctrl+[</kbd> / <kbd>Ctrl+]</kbd></div>
          <div class="sc-row"><span>Graph & Peta Relasi Project</span><kbd>Ctrl+G</kbd></div>
          <div class="sc-row"><span>Buka halaman di Side Peek</span><kbd>Alt+Klik</kbd></div>
          <div class="sc-row"><span>Tutup / buka Side Peek</span><kbd>Ctrl+Shift+P</kbd></div>
        </div>
        <div class="sc-group">
          <div class="sc-title">Halaman, Sampah & Editor</div>
          <div class="sc-row"><span>Halaman baru</span><kbd>Ctrl+N</kbd></div>
          <div class="sc-row"><span>Ganti nama langsung di sidebar</span><kbd>Klik 2× / F2</kbd></div>
          <div class="sc-row"><span>Konfirmasi hapus permanen (Yakin?)</span><kbd>Enter</kbd></div>
          <div class="sc-row"><span>Simpan semua sekarang</span><kbd>Ctrl+S</kbd></div>
          <div class="sc-row"><span>Cari & ganti di halaman</span><kbd>Ctrl+F</kbd></div>
          <div class="sc-row"><span>Undo / Redo</span><kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd></div>
          <div class="sc-row"><span>Menu blok / Sebut halaman</span><kbd>/</kbd> / <kbd>@</kbd></div>
          <div class="sc-row"><span>Buka daftar pintasan ini</span><kbd>Ctrl+/</kbd></div>
        </div>
      </div>
    </div>
  </div>
  <div id="toast" class="toast" hidden></div>
  <div id="app-menu" class="popover app-menu" hidden></div>
  <div id="page-ctx" class="popover ctx-menu" hidden></div>
`;

function $<T extends HTMLElement>(selector: string): T {
  return document.querySelector(selector) as T;
}

const sidebar = $("#sidebar");
const searchEl = $<HTMLInputElement>("#search");
const searchResults = $("#search-results");
const treeWrap = $("#tree-wrap");
const favSection = $("#fav-section");
const favList = $("#fav-list");
const pageTree = $("#page-tree");
const trashPanel = $("#trash-panel");
const trashList = $("#trash-list");
const trashCount = $("#trash-count");
const trashToggle = $<HTMLButtonElement>("#trash-toggle");
const themeToggle = $<HTMLButtonElement>("#theme-toggle");
const newPageBtn = $<HTMLButtonElement>("#new-page");
const breadcrumbs = $("#breadcrumbs");
const saveStatusEl = $("#save-status");
const wordCountEl = $("#word-count");
const aiToggle = $<HTMLButtonElement>("#ai-toggle");
const sideVoiceBtn = $<HTMLButtonElement>("#side-voice-btn");
const favToggle = $<HTMLButtonElement>("#fav-toggle");
const trashPageBtn = $<HTMLButtonElement>("#trash-page");
const pageScroll = $("#page-scroll");
const pageInner = $("#page-inner");
const pageIcon = $<HTMLButtonElement>("#page-icon");
const titleEl = $<HTMLTextAreaElement>("#page-title");
const emojiPicker = $("#emoji-picker");
const blocksEl = $("#blocks");
const pageTail = $("#page-tail");
const emptyState = $("#empty-state");
const emptyNew = $<HTMLButtonElement>("#empty-new");
const toastEl = $("#toast");
const appMenuBtn = $<HTMLButtonElement>("#app-menu-btn");
const appMenu = $("#app-menu");
const sidebarCollapseBtn = $<HTMLButtonElement>("#sidebar-collapse");
const sidebarExpandBtn = $<HTMLButtonElement>("#sidebar-expand");
const navBackBtn = $<HTMLButtonElement>("#nav-back");
const navFwdBtn = $<HTMLButtonElement>("#nav-fwd");
const findToggle = $<HTMLButtonElement>("#find-toggle");
const findPanel = $("#find-panel");
const findInput = $<HTMLInputElement>("#find-input");
const findCountEl = $("#find-count");
const findPrevBtn = $<HTMLButtonElement>("#find-prev");
const findNextBtn = $<HTMLButtonElement>("#find-next");
const replaceInput = $<HTMLInputElement>("#replace-input");
const replaceOneBtn = $<HTMLButtonElement>("#replace-one");
const replaceAllBtn = $<HTMLButtonElement>("#replace-all");
const coverBtn = $<HTMLButtonElement>("#cover-btn");
const pageCover = $("#page-cover");
const pageCoverImg = $<HTMLImageElement>("#page-cover-img");
const lockToggle = $<HTMLButtonElement>("#lock-toggle");
const historyBtn = $<HTMLButtonElement>("#history-btn");
const historyPanel = $("#history-panel");
const historyList = $("#history-list");
const pageCtx = $("#page-ctx");
const dbView = $("#db-view");
const dbTableWrapEl = $("#db-table-wrap");
const dbTheadEl = $("#db-thead");
const dbRowsEl = $("#db-rows");
const dbKanbanEl = $("#db-kanban");
const dbGalleryEl = $("#db-gallery");
const dbListEl = $("#db-list");
const dbCalendarEl = $("#db-calendar");
const dbTimelineEl = $("#db-timeline");
const dbSummaryEl = $("#db-summary");
const dbSearchEl = $<HTMLInputElement>("#db-search");
const dbEmptyEl = $("#db-empty");
const dbFilterEl = $<HTMLSelectElement>("#db-filter");
const dbSortEl = $<HTMLSelectElement>("#db-sort");
const dbCountEl = $("#db-count");
const dbColsBtn = $<HTMLButtonElement>("#db-cols-btn");
const dbColsPopEl = $("#db-cols-pop");
const dbAddPropBtn = $<HTMLButtonElement>("#db-add-prop");
const widthToggleBtn = $<HTMLButtonElement>("#width-toggle");
const dbPropFormEl = $<HTMLFormElement>("#db-prop-form");
const dbPropNameEl = $<HTMLInputElement>("#db-prop-name");
const dbNewRowBtn = $<HTMLButtonElement>("#db-new-row");
const dbLockNote = $("#db-lock-note");
const libraryBtn = $<HTMLButtonElement>("#library-btn");
const libraryViewEl = $("#library-view");
const homeBtn = $<HTMLButtonElement>("#home-btn");
const homeViewEl = $("#home-view");
const recentsSectionEl = $("#recents-section");
const recentsHeadEl = $("#recents-head");
const recentsListEl = $("#recents-list");
const upcomingSectionEl = $("#upcoming-section");
const upcomingHeadEl = $("#upcoming-head");
const upcomingListEl = $("#upcoming-list");
const sideCustomizeBtn = $<HTMLButtonElement>("#side-customize-btn");
const sideCustomizePopEl = $("#side-customize-pop");
const custUpcomingEl = $<HTMLInputElement>("#cust-upcoming");
const custRecentsEl = $<HTMLInputElement>("#cust-recents");
const custFavsEl = $<HTMLInputElement>("#cust-favs");
const shareBtn = $<HTMLButtonElement>("#share-btn");
const sharePopoverEl = $("#share-popover");
const sharePaneShareEl = $("#share-pane-share");
const sharePanePublishEl = $("#share-pane-publish");
const pageHoverBarEl = $("#page-hover-bar");
const pageCommentsEl = $("#page-comments");
const peekCommentsEl = $("#peek-comments");
const moveModalEl = $("#move-modal");
const moveInputEl = $<HTMLInputElement>("#move-input");
const moveListEl = $("#move-list");
const tplModalEl = $("#tpl-modal");
const tplTabsEl = $("#tpl-tabs");
const tplGridEl = $("#tpl-grid");
const tabsStripEl = $("#tabs-strip");
const tabNewBtn = $<HTMLButtonElement>("#tab-new");
const pageMoreBtn = $<HTMLButtonElement>("#page-more-btn");
const pageMoreMenuEl = $("#page-more-menu");
const nmSearchEl = $<HTMLInputElement>("#nm-search");
const nmListEl = $("#nm-list");
const nmFootEl = $("#nm-foot");
const emptyStarterEl = $("#empty-starter");
const fabAiBtn = $<HTMLButtonElement>("#fab-ai");
const libTabsEl = $("#lib-tabs");
const libSearchEl = $<HTMLInputElement>("#lib-search");
const libRowsEl = $("#lib-rows");
const libEmptyEl = $("#lib-empty");
const styleBtn = $<HTMLButtonElement>("#style-btn");
const stylePanelEl = $("#style-panel");
const styleSmallTextEl = $<HTMLInputElement>("#style-small-text");
const styleFullWidthEl = $<HTMLInputElement>("#style-full-width");
const styleOutlineEl = $<HTMLInputElement>("#style-outline");
const outlineBoxEl = $("#outline-box");
const quickModalEl = $("#quick-modal");
const quickInputEl = $<HTMLInputElement>("#quick-input");
const quickListEl = $("#quick-list");
const globalGraphBtn = $<HTMLButtonElement>("#global-graph-btn");
const globalMapWrap = $("#global-map-wrap");
const globalMapHost = $("#global-map-host");
const projectScopeSelectEl = $<HTMLSelectElement>("#project-scope-select");
const projectOpenPageBtn = $<HTMLButtonElement>("#project-open-page");
const projectNewFolderBtn = $<HTMLButtonElement>("#project-new-folder");
const projectNewMapBtn = $<HTMLButtonElement>("#project-new-map");
const pageViewTabsEl = $("#page-view-tabs");
const pviewTabContentBtn = $<HTMLButtonElement>("#pview-tab-content");
const pviewTabGraphBtn = $<HTMLButtonElement>("#pview-tab-graph");
const pviewGraphCountEl = $("#pview-graph-count");
const mapViewEl = $("#map-view");
const relToggleBtn = $<HTMLButtonElement>("#rel-toggle");
const relBadgeEl = $("#rel-badge");
const relPanelEl = $("#rel-panel");
const relPanelBodyEl = $("#rel-panel-body");
const sidePeekEl = $("#side-peek");
const sidebarResizeEl = $("#sidebar-resize");
const peekResizeEl = $("#peek-resize");
const peekCloseBtn = $<HTMLButtonElement>("#peek-close");
const peekExpandBtn = $<HTMLButtonElement>("#peek-expand");
const peekRowNavEl = $("#peek-row-nav");
const peekPrevBtn = $<HTMLButtonElement>("#peek-prev");
const peekNextBtn = $<HTMLButtonElement>("#peek-next");
const peekRowPosEl = $("#peek-row-pos");
const peekSaveStatusEl = $("#peek-save-status");
const peekCopyLinkBtn = $<HTMLButtonElement>("#peek-copy-link");
const peekFavBtn = $<HTMLButtonElement>("#peek-fav");
const peekLockBtn = $<HTMLButtonElement>("#peek-lock");
const peekTrashBtn = $<HTMLButtonElement>("#peek-trash");
const peekScrollEl = $("#peek-scroll");
const peekIconEl = $("#peek-icon");
const peekTitleEl = $<HTMLTextAreaElement>("#peek-title");
const peekPropsEl = $("#peek-props");
const peekBlocksEl = $("#peek-blocks");
const peekTailEl = $("#peek-tail");
const shortcutsModalEl = $("#shortcuts-modal");

// ------------------------------------------------------------------ state

let pages: PageMeta[] = [];
let sections: SidebarSection[] = [{ id: "pribadi", name: "Pribadi", position: 1, collapsed: false }];
let current: Page | null = null;
let peekPage: Page | null = null;
let renamingPageId: string | null = null;
let globalGraphOpen = false;
let libraryOpen = false;
let homeOpen = false;
let pageMoreOpen = false;
let sharePopOpen = false;
let customizePopOpen = false;
let pageCommentsOpen = false;
let currentComments: PageComment[] = [];
let peekComments: PageComment[] = [];
let tplCategory: "all" | "dokumen" | "database" = "all";
let recentsCollapsed = localStorage.getItem(RECENTS_COLLAPSED_KEY) === "1";
let upcomingCollapsed = localStorage.getItem("ennoia.upcomingCollapsed") === "1";

interface SidebarPrefs {
  showUpcoming: boolean;
  showRecents: boolean;
  showFavs: boolean;
}
function loadSidebarPrefs(): SidebarPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem("ennoia.sidebarPrefs") ?? "{}") as Partial<SidebarPrefs>;
    return {
      showUpcoming: raw.showUpcoming !== false,
      showRecents: raw.showRecents !== false,
      showFavs: raw.showFavs !== false,
    };
  } catch {
    return { showUpcoming: true, showRecents: true, showFavs: true };
  }
}
const sidebarPrefs = loadSidebarPrefs();
function saveSidebarPrefs(): void {
  localStorage.setItem("ennoia.sidebarPrefs", JSON.stringify(sidebarPrefs));
}
let openTabs: string[] = [];
let libraryTab: "recent" | "favorites" | "databases" | "maps" | "all" = "recent";
let libraryQuery = "";
let stylePanelOpen = false;
type DbViewMode = "table" | "kanban" | "gallery" | "list" | "calendar" | "timeline";
let dbViewMode: DbViewMode = "table";
let dbSearchQuery = "";
let dbCalYear = new Date().getFullYear();
let dbCalMonth = new Date().getMonth();
let activeProjectScopeId = "";
let pageTab: "content" | "graph" = "content";
let relPanelOpen = false;
let mapStatsText = "";
let expanded = loadExpanded();
let searchQuery = "";
let searchHits: SearchHit[] = [];
let searchTimer: number | null = null;
let searchSeq = 0;
let trashOpen = false;
let pendingDelete: { id: string; until: number } | null = null;
let purgeTimer: number | null = null;
let openingToken = 0;
let historyOpen = false;
let sideCollapsed = localStorage.getItem(SIDE_KEY) === "1";
let dbFilter = "all";
let dbSort = "default";

let navHistory: string[] = [];
let navIndex = -1;

function loadExpanded(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function persistExpanded(): void {
  localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]));
}

function metaOf(page: Page): PageMeta {
  const { blocks: _blocks, ...meta } = page;
  return meta;
}

function sortPages(list: PageMeta[]): PageMeta[] {
  return [...list].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
}

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "Tanpa judul";
}

// ------------------------------------------------------------------ toast & theme

let toastTimer: number | null = null;
function toast(message: string): void {
  toastEl.textContent = message;
  toastEl.hidden = false;
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

let themeMode: ThemeMode = "dark";
let lightStyleId: LightStyleId = "chalk";
let darkStyleId: DarkStyleId = "obsidian";
let accentId = "indigo";
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function storedTheme(): ThemeMode {
  if (!localStorage.getItem(DARK_INIT_KEY)) {
    localStorage.setItem(DARK_INIT_KEY, "1");
    localStorage.setItem(THEME_KEY, "dark");
    if (!localStorage.getItem(DARK_STYLE_KEY)) localStorage.setItem(DARK_STYLE_KEY, "obsidian");
    return "dark";
  }
  const raw = localStorage.getItem(THEME_KEY);
  return raw === "light" || raw === "dark" || raw === "system" ? raw : "dark";
}

function applyTheme(): void {
  const dark = themeMode === "dark" || (themeMode === "system" && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.lightStyle = lightStyleId;
  document.documentElement.dataset.darkStyle = darkStyleId;
  themeToggle.innerHTML = dark ? ICONS.sun : ICONS.moon;
  themeToggle.title =
    themeMode === "system" ? "Tema mengikuti sistem — klik untuk tema terang" : dark ? "Tema terang (Ctrl+Shift+L)" : "Tema gelap (Ctrl+Shift+L)";
  refreshMapThemes();
}

function applyAccent(): void {
  document.documentElement.dataset.accent = accentId;
  refreshMapThemes();
}

function setThemeMode(mode: ThemeMode): void {
  themeMode = mode;
  localStorage.setItem(THEME_KEY, mode);
  applyTheme();
}

function setLightStyle(id: string): void {
  const match = LIGHT_STYLES.find((l) => l.id === id);
  if (!match) return;
  lightStyleId = match.id;
  localStorage.setItem(LIGHT_STYLE_KEY, match.id);
  if (themeMode !== "light") {
    themeMode = "light";
    localStorage.setItem(THEME_KEY, "light");
  }
  applyTheme();
  toast(`Tema terang: ${match.label}`);
}

function setDarkStyle(id: string): void {
  const match = DARK_STYLES.find((d) => d.id === id);
  if (!match) return;
  darkStyleId = match.id;
  localStorage.setItem(DARK_STYLE_KEY, match.id);
  if (themeMode !== "dark") {
    themeMode = "dark";
    localStorage.setItem(THEME_KEY, "dark");
  }
  applyTheme();
  toast(`Tema gelap: ${match.label}`);
}

function setAccent(id: string): void {
  if (!ACCENTS.some((a) => a.id === id)) return;
  accentId = id;
  localStorage.setItem(ACCENT_KEY, id);
  applyAccent();
}

function initTheme(): void {
  themeMode = storedTheme();
  if (!localStorage.getItem("ennoia.darkInitV4")) {
    localStorage.setItem("ennoia.darkInitV4", "1");
    localStorage.setItem(DARK_STYLE_KEY, "obsidian");
    localStorage.setItem(ACCENT_KEY, "neutral");
  }
  const storedLight = localStorage.getItem(LIGHT_STYLE_KEY);
  lightStyleId = LIGHT_STYLES.some((l) => l.id === storedLight) ? (storedLight as LightStyleId) : "chalk";
  const storedStyle = localStorage.getItem(DARK_STYLE_KEY);
  darkStyleId = DARK_STYLES.some((d) => d.id === storedStyle) ? (storedStyle as DarkStyleId) : "obsidian";
  const storedAccent = localStorage.getItem(ACCENT_KEY) ?? "neutral";
  accentId = ACCENTS.some((a) => a.id === storedAccent) ? storedAccent : "neutral";
  applyTheme();
  applyAccent();
  darkQuery.addEventListener("change", () => {
    if (themeMode === "system") applyTheme();
  });
}

themeToggle.addEventListener("click", () => {
  setThemeMode(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

function applySidebarCollapsed(): void {
  app.classList.toggle("side-collapsed", sideCollapsed);
  sidebarExpandBtn.hidden = !sideCollapsed;
}

sidebarCollapseBtn.addEventListener("click", () => {
  sideCollapsed = true;
  localStorage.setItem(SIDE_KEY, "1");
  applySidebarCollapsed();
});
sidebarExpandBtn.addEventListener("click", () => {
  sideCollapsed = false;
  localStorage.setItem(SIDE_KEY, "0");
  applySidebarCollapsed();
});

// ------------------------------------------------------------------ saving

let pendingBlocks = false;
let pendingTitle = false;
let saveTimer: number | null = null;
let saveChain: Promise<void> = Promise.resolve();

function setSaveStatus(status: "saved" | "saving" | "error"): void {
  saveStatusEl.dataset.status = status;
  saveStatusEl.textContent = status === "saving" ? "Menyimpan…" : status === "saved" ? "Tersimpan" : "Gagal menyimpan";
}

function scheduleSave(): void {
  if (!current) return;
  setSaveStatus("saving");
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    void flushSave();
  }, 350);
}

function flushSave(): Promise<void> {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveChain = saveChain.then(performSave);
  return saveChain;
}

async function performSave(): Promise<void> {
  while (current && (pendingBlocks || pendingTitle)) {
    const pageId = current.id;
    const isSpecial = current.kind === "db" || current.kind === "map";
    const saveTitle = pendingTitle;
    const saveBlocks = pendingBlocks && !isSpecial;
    const title = current.title;
    const blocks = isSpecial ? [] : editor.blocks.map((b) => ({ ...b }));
    pendingTitle = false;
    pendingBlocks = false;
    setSaveStatus("saving");
    try {
      if (saveTitle) await api.renamePage(pageId, title);
      if (saveBlocks) await api.saveBlocks(pageId, blocks);
      if (!pendingBlocks && !pendingTitle) {
        setSaveStatus("saved");
        if (saveBlocks) void refreshRelBadge();
        scheduleAutoSync();
      }
    } catch {
      pendingTitle = pendingTitle || saveTitle;
      pendingBlocks = pendingBlocks || saveBlocks;
      setSaveStatus("error");
      toast("Gagal menyimpan perubahan");
      break;
    }
  }
}

function scheduleBlocksSave(): void {
  pendingBlocks = true;
  scheduleSave();
}

function updateWordCount(): void {
  if (globalGraphOpen) {
    wordCountEl.textContent = mapStatsText;
    return;
  }
  if (!current) {
    wordCountEl.textContent = "";
    return;
  }
  if (current.kind === "map" || pageTab === "graph") {
    wordCountEl.textContent = mapStatsText;
    return;
  }
  if (current.kind === "db") {
    wordCountEl.textContent = `${visibleRows(current.id).length} baris`;
    return;
  }
  wordCountEl.textContent = `${editor.wordCount()} kata`;
}

// ------------------------------------------------------------------ database view

function rowStatus(row: PageMeta): string {
  return normalizeStatus(row.props?.status);
}

function rowPriority(row: PageMeta): string {
  return normalizePriority(row.props?.priority);
}

function rowNote(row: PageMeta): string {
  return row.props?.note ?? "";
}

function rowDueDate(row: PageMeta): string {
  return row.props?.dueDate ?? "";
}

function rowCustom(row: PageMeta): Record<string, string> {
  return { ...(row.props?.custom ?? {}) };
}

function rowPropsFull(row: PageMeta): RowProps {
  return {
    status: rowStatus(row),
    priority: rowPriority(row),
    note: rowNote(row),
    dueDate: rowDueDate(row),
    custom: rowCustom(row),
  };
}

function dbCustomCols(db: PageMeta): string[] {
  return parseDbColumns(db, visibleRows(db.id));
}

function visibleRows(dbId: string): PageMeta[] {
  return sortPages(pages.filter((p) => p.parentId === dbId && isPageVisible(pages, p)));
}

function dbRowData(row: PageMeta): { title: string; status: string; priority: string; note: string } {
  return { title: row.title, status: rowStatus(row), priority: rowPriority(row), note: rowNote(row) };
}

/** Synthetic bullet blocks so AI context and search-like summaries include database rows. */
function dbBlocks(db: PageMeta): Block[] {
  return visibleRows(db.id).map((row) => {
    const note = rowNote(row).trim();
    const due = formatDueDateShort(rowDueDate(row));
    const extras = Object.entries(row.props?.custom ?? {})
      .filter(([k, v]) => !k.startsWith("__") && v.trim())
      .map(([k, v]) => `${k}: ${v.trim()}`)
      .join(", ");
    const line = `${row.title.trim() || "Tanpa judul"} — ${statusLabel(rowStatus(row))} — Prioritas ${priorityLabel(
      rowPriority(row),
    )}${due ? ` — Target ${due}` : ""}${extras ? ` — ${extras}` : ""}${note ? ` — ${note}` : ""}`;
    const block = newBlock("bulleted");
    block.content = escapeHtml(line);
    return block;
  });
}

function statusOptionsHtml(selected: string): string {
  return ROW_STATUSES.map(
    (s) => `<option value="${s.id}"${s.id === selected ? " selected" : ""}>${s.label}</option>`,
  ).join("");
}

function priorityOptionsHtml(selected: string): string {
  return ROW_PRIORITIES.map(
    (p) => `<option value="${p.id}"${p.id === selected ? " selected" : ""}>${p.label}</option>`,
  ).join("");
}

type PropKind = "number" | "select" | "date" | "text";

function propTypeOf(colName: string): PropKind {
  const n = colName.trim().toLowerCase();
  if (/estimasi|jam|skor|nilai|jumlah|harga|biaya|poin|durasi|menit|hari|minggu|persen|%|total|target\s*jam|count|score|hour/.test(n)) {
    return "number";
  }
  if (/tanggal|date|deadline|due|jadwal/.test(n)) return "date";
  if (/level|tingkat|kategori|category|tag|tipe|type|tahap|stage|jenis|topik|topic|bidang|kesulitan|difficulty|prioritas|priority|kelas|bahasa|sumber|source|platform|role|divisi|status/.test(n)) {
    return "select";
  }
  return "text";
}

function propIconSvg(colName: string): string {
  const k = propTypeOf(colName);
  if (k === "number") return ICONS.hash;
  if (k === "select") return ICONS.propSelect;
  if (k === "date") return ICONS.calendar;
  return ICONS.propText;
}

function pillTone(value: string): string {
  const v = value.trim().toLowerCase();
  if (!v) return "gray";
  if (/^(dasar|mudah|rendah|low|easy|pemula|beginner|aktif|active|selesai|done|lulus|ya|yes|a1|a2)$/.test(v)) return "green";
  if (/^(menengah|sedang|medium|intermediate|proses|jalan|in progress|review|b1|b2)$/.test(v)) return "amber";
  if (/^(lanjut|lanjutan|advanced|expert|c1|c2|pro|utama)$/.test(v)) return "purple";
  if (/^(sulit|tinggi|high|hard|urgent|penting|kritis|blokir|gagal)$/.test(v)) return "red";
  const tones = ["blue", "teal", "green", "amber", "purple", "pink", "brown"];
  let h = 0;
  for (let i = 0; i < v.length; i++) h = (h * 31 + v.charCodeAt(i)) >>> 0;
  return tones[h % tones.length];
}

interface DbLayoutPrefs {
  hiddenCols: string[];
  order: string[];
  widths: Record<string, number>;
  density: "compact" | "normal" | "spacious";
}

interface DbColDef {
  key: string;
  label: string;
  builtin: boolean;
  customName?: string;
}

function dbLayoutStorageKey(dbId: string): string {
  return `ennoia.dbLayout.${dbId}`;
}

function loadDbLayout(dbId: string): DbLayoutPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(dbLayoutStorageKey(dbId)) ?? "{}") as Partial<DbLayoutPrefs>;
    return {
      hiddenCols: Array.isArray(raw.hiddenCols) ? raw.hiddenCols.filter((x): x is string => typeof x === "string") : [],
      order: Array.isArray(raw.order) ? raw.order.filter((x): x is string => typeof x === "string") : [],
      widths: raw.widths && typeof raw.widths === "object" ? { ...raw.widths } : {},
      density: raw.density === "compact" || raw.density === "spacious" ? raw.density : "normal",
    };
  } catch {
    return { hiddenCols: [], order: [], widths: {}, density: "normal" };
  }
}

function saveDbLayout(dbId: string, prefs: DbLayoutPrefs): void {
  localStorage.setItem(dbLayoutStorageKey(dbId), JSON.stringify(prefs));
}

function allDbColDefs(customCols: string[], layout: DbLayoutPrefs): DbColDef[] {
  const base: DbColDef[] = [
    { key: "status", label: "Status", builtin: true },
    { key: "priority", label: "Prioritas", builtin: true },
    { key: "dueDate", label: "Tanggal target", builtin: true },
    { key: "note", label: "Catatan", builtin: true },
    ...customCols.map((c) => ({ key: `c:${c}`, label: c, builtin: false, customName: c })),
  ];
  const byKey = new Map(base.map((d) => [d.key, d]));
  const ordered: DbColDef[] = [];
  for (const k of layout.order) {
    const d = byKey.get(k);
    if (d) {
      ordered.push(d);
      byKey.delete(k);
    }
  }
  for (const d of byKey.values()) ordered.push(d);
  return ordered;
}

function colWidthStyle(key: string, layout: DbLayoutPrefs): string {
  const w = layout.widths[key];
  return typeof w === "number" && w >= 70 ? ` style="width:${w}px;min-width:${w}px"` : "";
}

function dbRowHtml(
  row: PageMeta,
  locked: boolean,
  visibleCols: DbColDef[],
  layout: DbLayoutPrefs,
): string {
  const status = rowStatus(row);
  const priority = rowPriority(row);
  const due = rowDueDate(row);
  const custom = row.props?.custom ?? {};
  const title = row.title.trim();
  const dis = locked ? " disabled" : "";
  const suffix = title ? ` ${escapeHtml(title)}` : "";
  const isPeekActive = peekPage?.id === row.id;

  const cellsHtml = visibleCols
    .map((col) => {
      const ws = colWidthStyle(col.key, layout);
      if (col.key === "status") {
        return `<td${ws}>
          <span class="db-chip-wrap has-dot status-${status}">
            <span class="st-dot" aria-hidden="true"></span>
            <select class="db-chip" data-db-field="status" aria-label="Status${suffix}"${dis}>${statusOptionsHtml(status)}</select>
          </span>
        </td>`;
      }
      if (col.key === "priority") {
        return `<td${ws}>
          <span class="db-chip-wrap prio-${priority}">
            <select class="db-chip" data-db-field="priority" aria-label="Prioritas${suffix}"${dis}>${priorityOptionsHtml(priority)}</select>
          </span>
        </td>`;
      }
      if (col.key === "dueDate") {
        return `<td${ws}>
          <input class="db-date-input" data-db-field="dueDate" type="date" value="${escapeHtml(due)}" aria-label="Tanggal target${suffix}"${dis} />
        </td>`;
      }
      if (col.key === "note") {
        return `<td${ws}>
          <input class="db-note-input" data-db-field="note" type="text" value="${escapeHtml(rowNote(row))}" placeholder="Tulis catatan…" maxlength="2000" spellcheck="false" aria-label="Catatan${suffix}"${dis} />
        </td>`;
      }
      const cName = col.customName ?? col.label;
      const val = (custom[cName] ?? "").trim();
      const kind = propTypeOf(cName);
      if (kind === "select") {
        const tone = val ? pillTone(val) : "";
        return `<td class="db-cell-select"${ws}>
          <input class="db-note-input db-select-pill${val ? ` tone-${tone}` : ""}" data-db-custom="${escapeHtml(cName)}" type="text" value="${escapeHtml(custom[cName] ?? "")}" placeholder="—" maxlength="500" spellcheck="false" aria-label="${escapeHtml(cName)}${suffix}"${dis} />
        </td>`;
      }
      return `<td${kind === "number" ? ' class="db-cell-num"' : ""}${ws}>
        <input class="db-note-input${kind === "number" ? " num" : ""}" data-db-custom="${escapeHtml(cName)}" type="text" value="${escapeHtml(custom[cName] ?? "")}" placeholder="—" maxlength="500" spellcheck="false" aria-label="${escapeHtml(cName)}${suffix}"${dis} />
      </td>`;
    })
    .join("");

  return `<tr class="db-row${isPeekActive ? " is-peek-active" : ""}" data-row-id="${row.id}">
    <td${colWidthStyle("title", layout)}>
      <div class="db-title-cell">
        <span class="db-row-icon" aria-hidden="true">${escapeHtml(row.icon || "📄")}</span>
        <input class="db-title-input" data-db-field="title" type="text" value="${escapeHtml(row.title)}" placeholder="Tanpa judul" maxlength="200" spellcheck="false" aria-label="Judul baris"${dis} />
        <button type="button" class="db-open-pill" data-db-open="${row.id}" title="Buka di Side Peek (Shift+Klik untuk halaman penuh)">${ICONS.sidePeek}<span>BUKA</span></button>
      </div>
    </td>
    ${cellsHtml}
    <td>
      <div class="db-actions">
        <button type="button" class="db-row-btn db-trash" data-db-trash="${row.id}" title="Pindahkan baris ke sampah" aria-label="Pindahkan baris ke sampah"${dis}>${ICONS.trash}</button>
      </div>
    </td>
  </tr>`;
}

function renderDbKanban(rows: PageMeta[], locked: boolean, customCols: string[]): void {
  const byStatus = new Map<string, PageMeta[]>();
  for (const s of ROW_STATUSES) byStatus.set(s.id, []);
  for (const r of rows) {
    const st = rowStatus(r);
    byStatus.get(st)?.push(r);
  }
  dbKanbanEl.innerHTML = ROW_STATUSES.map((s) => {
    const list = byStatus.get(s.id) ?? [];
    const cards = list
      .map((row) => {
        const prio = rowPriority(row);
        const due = formatDueDateShort(rowDueDate(row));
        const note = rowNote(row).trim();
        const customBadges = customCols
          .map((col) => {
            const val = (row.props?.custom?.[col] ?? "").trim();
            return val ? `<span class="kb-custom-chip">${escapeHtml(col)}: <b>${escapeHtml(val)}</b></span>` : "";
          })
          .filter(Boolean)
          .slice(0, 3)
          .join("");
        return `<div class="kb-card" data-kb-row="${row.id}" draggable="${locked ? "false" : "true"}">
          <div class="kb-card-head">
            <span class="kb-card-icon">${escapeHtml(row.icon || "📄")}</span>
            <span class="kb-card-title">${escapeHtml(row.title.trim() || "Tanpa judul")}</span>
          </div>
          <div class="kb-card-meta">
            <span class="db-chip-wrap prio-${prio} kb-badge">${escapeHtml(priorityLabel(prio))}</span>
            ${due ? `<span class="kb-due">📅 ${escapeHtml(due)}</span>` : ""}
          </div>
          ${note ? `<div class="kb-card-note">${escapeHtml(note)}</div>` : ""}
          ${customBadges ? `<div class="kb-custom-row">${customBadges}</div>` : ""}
        </div>`;
      })
      .join("");
    return `<div class="kb-col" data-kb-status="${s.id}">
      <div class="kb-col-head">
        <span class="db-chip-wrap status-${s.id} kb-col-pill">${escapeHtml(s.label)}</span>
        <span class="kb-col-count">${list.length}</span>
      </div>
      <div class="kb-col-body">${cards}</div>
      ${locked ? "" : `<button type="button" class="kb-add-btn" data-kb-add="${s.id}">＋ Baru</button>`}
    </div>`;
  }).join("");
}

function renderDbGallery(rows: PageMeta[], locked: boolean, customCols: string[]): void {
  if (rows.length === 0) {
    dbGalleryEl.innerHTML = `<div class="db-empty">Belum ada kartu yang cocok.</div>`;
    return;
  }
  dbGalleryEl.innerHTML = rows
    .map((row) => {
      const st = rowStatus(row);
      const prio = rowPriority(row);
      const due = formatDueDateShort(rowDueDate(row));
      const note = rowNote(row).trim();
      const customItems = customCols
        .map((col) => {
          const val = (row.props?.custom?.[col] ?? "").trim();
          return val ? `<div class="gal-prop"><span class="gal-pk">${escapeHtml(col)}</span><span class="gal-pv">${escapeHtml(val)}</span></div>` : "";
        })
        .filter(Boolean)
        .slice(0, 4)
        .join("");
      return `<div class="gal-card" data-db-open="${row.id}">
        <div class="gal-banner status-${st}">
          <span class="gal-icon">${escapeHtml(row.icon || "📄")}</span>
        </div>
        <div class="gal-body">
          <div class="gal-title">${escapeHtml(row.title.trim() || "Tanpa judul")}</div>
          <div class="kb-card-meta">
            <span class="db-chip-wrap status-${st} kb-badge">${escapeHtml(statusLabel(st))}</span>
            <span class="db-chip-wrap prio-${prio} kb-badge">${escapeHtml(priorityLabel(prio))}</span>
            ${due ? `<span class="kb-due">📅 ${escapeHtml(due)}</span>` : ""}
          </div>
          ${note ? `<div class="kb-card-note">${escapeHtml(note)}</div>` : ""}
          ${customItems ? `<div class="gal-props">${customItems}</div>` : ""}
        </div>
        ${locked ? "" : `<button type="button" class="gal-del" data-db-trash="${row.id}" title="Pindahkan ke sampah" aria-label="Hapus">🗑</button>`}
      </div>`;
    })
    .join("");
}

function renderDbList(rows: PageMeta[], locked: boolean, customCols: string[]): void {
  if (rows.length === 0) {
    dbListEl.innerHTML = `<div class="db-empty">Belum ada baris yang cocok.</div>`;
    return;
  }
  dbListEl.innerHTML = rows
    .map((row) => {
      const st = rowStatus(row);
      const prio = rowPriority(row);
      const due = formatDueDateShort(rowDueDate(row));
      const extras = customCols
        .slice(0, 3)
        .map((c) => {
          const v = (row.props?.custom?.[c] ?? "").trim();
          return v ? `<span class="dbl-extra">${escapeHtml(c)}: <b>${escapeHtml(v)}</b></span>` : "";
        })
        .filter(Boolean)
        .join("");
      return `<div class="dbl-row" data-db-open="${row.id}">
        <div class="dbl-main">
          <span class="dbl-icon">${escapeHtml(row.icon || "📄")}</span>
          <span class="dbl-title">${escapeHtml(row.title.trim() || "Tanpa judul")}</span>
        </div>
        <div class="dbl-meta">
          ${extras}
          ${due ? `<span class="kb-due">📅 ${escapeHtml(due)}</span>` : ""}
          <span class="db-chip-wrap prio-${prio} kb-badge">${escapeHtml(priorityLabel(prio))}</span>
          <span class="db-chip-wrap status-${st} kb-badge">${escapeHtml(statusLabel(st))}</span>
          ${locked ? "" : `<button type="button" class="db-row-btn db-trash" data-db-trash="${row.id}" title="Pindahkan ke sampah">🗑</button>`}
        </div>
      </div>`;
    })
    .join("");
}

function renderDbCalendar(rows: PageMeta[], locked: boolean): void {
  const monthNames = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const firstDay = new Date(dbCalYear, dbCalMonth, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(dbCalYear, dbCalMonth + 1, 0).getDate();
  const today = new Date();
  const todayIsoStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const byDate = new Map<string, PageMeta[]>();
  const undated: PageMeta[] = [];
  for (const r of rows) {
    const d = rowDueDate(r).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      const list = byDate.get(d) ?? [];
      list.push(r);
      byDate.set(d, list);
    } else {
      undated.push(r);
    }
  }

  const cells: string[] = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push(`<div class="cal-cell cal-pad"></div>`);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${dbCalYear}-${String(dbCalMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const items = byDate.get(iso) ?? [];
    const isToday = iso === todayIsoStr;
    const pills = items
      .map((r) => {
        const st = rowStatus(r);
        return `<button type="button" class="cal-item status-${st}" data-db-open="${r.id}" title="${escapeHtml(r.title || "Tanpa judul")}">
          <span class="cal-item-ico">${escapeHtml(r.icon || "📄")}</span>
          <span class="cal-item-txt">${escapeHtml(r.title.trim() || "Tanpa judul")}</span>
        </button>`;
      })
      .join("");
    cells.push(`<div class="cal-cell${isToday ? " is-today" : ""}">
      <div class="cal-cell-head">
        <span class="cal-day-num">${day}</span>
        ${locked ? "" : `<button type="button" class="cal-day-add" data-cal-add="${iso}" title="Tambah baris di ${iso}">＋</button>`}
      </div>
      <div class="cal-cell-items">${pills}</div>
    </div>`);
  }

  const undatedHtml =
    undated.length > 0
      ? `<div class="cal-undated">
          <div class="cal-undated-title">Tanpa tanggal target (${undated.length})</div>
          <div class="cal-undated-list">${undated
            .slice(0, 24)
            .map((r) => `<button type="button" class="cal-item status-${rowStatus(r)}" data-db-open="${r.id}">${escapeHtml(r.icon || "📄")} ${escapeHtml(r.title.trim() || "Tanpa judul")}</button>`)
            .join("")}</div>
        </div>`
      : "";

  dbCalendarEl.innerHTML = `<div class="cal-head">
      <div class="cal-month-title">${monthNames[dbCalMonth]} ${dbCalYear}</div>
      <div class="cal-nav">
        <button type="button" class="rmap-btn" data-cal-nav="prev">‹</button>
        <button type="button" class="rmap-btn" data-cal-nav="today">Hari ini</button>
        <button type="button" class="rmap-btn" data-cal-nav="next">›</button>
      </div>
    </div>
    <div class="cal-weekdays">${dayNames.map((d) => `<div class="cal-wd">${d}</div>`).join("")}</div>
    <div class="cal-grid">${cells.join("")}</div>
    ${undatedHtml}`;
}

function renderDbTimeline(rows: PageMeta[]): void {
  const dated = rows
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(rowDueDate(r).slice(0, 10)))
    .sort((a, b) => rowDueDate(a).localeCompare(rowDueDate(b)));
  const undated = rows.filter((r) => !/^\d{4}-\d{2}-\d{2}$/.test(rowDueDate(r).slice(0, 10)));

  if (dated.length === 0) {
    dbTimelineEl.innerHTML = `<div class="db-empty">Belum ada baris dengan <b>Tanggal target</b>. Isi kolom Tanggal target di Tabel atau Side Peek untuk melihat garis waktu (Timeline).</div>`;
    return;
  }

  const times = dated.map((r) => new Date(rowDueDate(r).slice(0, 10) + "T00:00:00").getTime());
  const minT = Math.min(...times);
  const maxT = Math.max(...times);
  const span = Math.max(86_400_000 * 7, maxT - minT);

  const itemsHtml = dated
    .map((r, i) => {
      const t = times[i];
      const pct = Math.max(0, Math.min(82, ((t - minT) / span) * 82));
      const st = rowStatus(r);
      const due = formatDueDateShort(rowDueDate(r));
      return `<div class="tl-row">
        <button type="button" class="tl-label" data-db-open="${r.id}">
          <span>${escapeHtml(r.icon || "📄")}</span>
          <span class="tl-label-txt">${escapeHtml(r.title.trim() || "Tanpa judul")}</span>
        </button>
        <div class="tl-track">
          <button type="button" class="tl-bar status-${st}" data-db-open="${r.id}" style="left:${pct.toFixed(1)}%">
            <span class="tl-bar-date">${escapeHtml(due)}</span>
            <span class="tl-bar-title">${escapeHtml(statusLabel(st))}</span>
          </button>
        </div>
      </div>`;
    })
    .join("");

  const minLabel = formatDueDateShort(rowDueDate(dated[0]));
  const maxLabel = formatDueDateShort(rowDueDate(dated[dated.length - 1]));
  dbTimelineEl.innerHTML = `<div class="tl-head">
      <span>Rentang jadwal: <b>${escapeHtml(minLabel)}</b> → <b>${escapeHtml(maxLabel)}</b></span>
      <span>${dated.length} terjadwal${undated.length ? ` · ${undated.length} tanpa tanggal` : ""}</span>
    </div>
    <div class="tl-body">${itemsHtml}</div>`;
}

function renderDbView(): void {
  const page = current;
  if (!page || page.kind !== "db" || pageTab === "graph") {
    dbView.hidden = true;
    pageInner.classList.remove("db-mode");
    return;
  }
  dbView.hidden = false;
  pageInner.classList.add("db-mode");
  const locked = page.locked;
  const all = visibleRows(page.id);
  const q = dbSearchQuery.trim().toLowerCase();
  const byStatus = dbFilter === "all" ? all : all.filter((r) => rowStatus(r) === dbFilter);
  const filtered = q
    ? byStatus.filter((r) => {
        if (r.title.toLowerCase().includes(q)) return true;
        if (rowNote(r).toLowerCase().includes(q)) return true;
        for (const v of Object.values(r.props?.custom ?? {})) {
          if (v.toLowerCase().includes(q)) return true;
        }
        return false;
      })
    : byStatus;
  const rows = sortRows(filtered, dbSort);
  const customCols = dbCustomCols(page);

  for (const btn of Array.from(dbView.querySelectorAll<HTMLButtonElement>("[data-db-view]"))) {
    const active = btn.dataset.dbView === dbViewMode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  }

  dbFilterEl.value = dbFilter;
  dbSortEl.value = dbSort;
  dbFilterEl.disabled = locked;
  dbSortEl.disabled = locked;
  dbAddPropBtn.disabled = locked;
  dbNewRowBtn.disabled = locked;
  dbLockNote.hidden = !locked;
  dbCountEl.textContent = dbFilter === "all" && !q ? `${all.length} baris` : `${rows.length} dari ${all.length} baris`;

  dbTableWrapEl.hidden = dbViewMode !== "table";
  dbKanbanEl.hidden = dbViewMode !== "kanban";
  dbGalleryEl.hidden = dbViewMode !== "gallery";
  dbListEl.hidden = dbViewMode !== "list";
  dbCalendarEl.hidden = dbViewMode !== "calendar";
  dbTimelineEl.hidden = dbViewMode !== "timeline";

  if (dbViewMode === "table") {
    const layout = loadDbLayout(page.id);
    const allCols = allDbColDefs(customCols, layout);
    const hiddenSet = new Set(layout.hiddenCols);
    const visibleCols = allCols.filter((c) => !hiddenSet.has(c.key));
    dbTableWrapEl.dataset.density = layout.density;

    const colHeaders = visibleCols
      .map((col) => {
        const ws = colWidthStyle(col.key, layout);
        const resizer = `<span class="db-col-resizer" data-resize-col="${escapeHtml(col.key)}" title="Tarik untuk ubah lebar kolom · Klik 2x untuk reset"></span>`;
        if (col.key === "status") {
          return `<th class="db-th-status" data-col-key="status"${ws}><span class="db-th-in"><span class="db-th-ico">${ICONS.propStatus}</span><span>Status</span></span>${resizer}</th>`;
        }
        if (col.key === "priority") {
          return `<th class="db-th-prio" data-col-key="priority"${ws}><span class="db-th-in"><span class="db-th-ico">${ICONS.propSelect}</span><span>Prioritas</span></span>${resizer}</th>`;
        }
        if (col.key === "dueDate") {
          return `<th class="db-th-due" data-col-key="dueDate"${ws}><span class="db-th-in"><span class="db-th-ico">${ICONS.calendar}</span><span>Tanggal target</span></span>${resizer}</th>`;
        }
        if (col.key === "note") {
          return `<th class="db-th-note" data-col-key="note"${ws}><span class="db-th-in"><span class="db-th-ico">${ICONS.propText}</span><span>Catatan</span></span>${resizer}</th>`;
        }
        const cName = col.customName ?? col.label;
        return `<th class="db-custom-th${propTypeOf(cName) === "number" ? " num" : ""}" data-col-key="${escapeHtml(col.key)}"${ws}><span class="db-th-in"><span class="db-th-ico">${propIconSvg(cName)}</span><span>${escapeHtml(cName)}</span></span>${
          locked ? "" : `<button type="button" class="db-col-del" data-db-del-col="${escapeHtml(cName)}" title="Hapus kolom ${escapeHtml(cName)}">✕</button>`
        }${resizer}</th>`;
      })
      .join("");

    dbTheadEl.innerHTML = `<tr>
      <th class="db-th-title" data-col-key="title"${colWidthStyle("title", layout)}><span class="db-th-in"><span class="db-th-aa">Aa</span><span>Judul</span></span><span class="db-col-resizer" data-resize-col="title" title="Tarik untuk ubah lebar kolom · Klik 2x untuk reset"></span></th>
      ${colHeaders}
      <th class="db-th-act"></th>
    </tr>`;
    const addRowTr = locked
      ? ""
      : `<tr class="db-add-row"><td colspan="${2 + visibleCols.length}"><button type="button" class="db-inline-add-btn" data-db-quick-add="1">${ICONS.plus}<span>Halaman baru</span></button></td></tr>`;
    dbRowsEl.innerHTML = rows.map((row) => dbRowHtml(row, locked, visibleCols, layout)).join("") + addRowTr;
    dbEmptyEl.hidden = rows.length > 0;
    dbEmptyEl.textContent =
      all.length === 0
        ? "Belum ada baris. Klik “＋ Baris baru” untuk menambahkan baris pertama ke database ini."
        : "Tidak ada baris yang cocok dengan filter ini.";
    // Bottom Notion-style Calculate / Summary footer
    if (rows.length > 0) {
      const done = rows.filter((r) => rowStatus(r) === "selesai").length;
      const inProg = rows.filter((r) => rowStatus(r) === "jalan").length;
      const pct = Math.round((done / rows.length) * 100);
      dbSummaryEl.hidden = false;
      dbSummaryEl.innerHTML = `
        <span class="dbs-stat">HITUNG <b>${rows.length}</b></span>
        <span class="dbs-stat">SELESAI <b>${done}</b> (${pct}%)</span>
        <span class="dbs-stat">DIKERJAKAN <b>${inProg}</b></span>
        <span class="dbs-prog"><span class="dbs-prog-fill" style="width:${pct}%"></span></span>`;
    } else {
      dbSummaryEl.hidden = true;
    }
    if (!dbColsPopEl.hidden) renderDbColsPop();
  } else if (dbViewMode === "kanban") {
    renderDbKanban(rows, locked, customCols);
  } else if (dbViewMode === "gallery") {
    renderDbGallery(rows, locked, customCols);
  } else if (dbViewMode === "list") {
    renderDbList(rows, locked, customCols);
  } else if (dbViewMode === "calendar") {
    renderDbCalendar(rows, locked);
  } else {
    renderDbTimeline(rows);
  }
}

async function addDbCustomColumn(dbId: string, rawName: string): Promise<string | null> {
  const dbMeta = pages.find((p) => p.id === dbId);
  if (!dbMeta || dbMeta.kind !== "db") return null;
  const name = rawName.trim().slice(0, 60);
  if (!name || name.startsWith("__")) return null;
  const existing = dbCustomCols(dbMeta);
  if (existing.some((c) => c.toLowerCase() === name.toLowerCase())) {
    toast(`Properti "${name}" sudah ada`);
    return name;
  }
  const nextCols = [...existing, name];
  try {
    const ok = await api.setDbColumns(dbId, nextCols);
    if (!ok) return null;
    dbMeta.props = {
      ...dbMeta.props,
      custom: { ...(dbMeta.props?.custom ?? {}), __columns__: JSON.stringify(nextCols) },
    };
    if (current?.id === dbId) {
      current.props = dbMeta.props;
      renderDbView();
    }
    toast(`Properti "${name}" ditambahkan`);
    return name;
  } catch {
    toast("Gagal menambah properti");
    return null;
  }
}

async function removeDbCustomColumn(dbId: string, colName: string): Promise<void> {
  const dbMeta = pages.find((p) => p.id === dbId);
  if (!dbMeta || dbMeta.kind !== "db") return;
  const nextCols = dbCustomCols(dbMeta).filter((c) => c.toLowerCase() !== colName.toLowerCase());
  try {
    await api.setDbColumns(dbId, nextCols);
    dbMeta.props = {
      ...dbMeta.props,
      custom: { ...(dbMeta.props?.custom ?? {}), __columns__: JSON.stringify(nextCols) },
    };
    if (current?.id === dbId) {
      current.props = dbMeta.props;
      renderDbView();
    }
    toast(`Kolom "${colName}" disembunyikan`);
  } catch {
    toast("Gagal menghapus kolom");
  }
}

function initDbControls(): void {
  dbFilterEl.innerHTML =
    `<option value="all">Semua status</option>` +
    ROW_STATUSES.map((s) => `<option value="${s.id}">${s.label}</option>`).join("");
  dbSortEl.innerHTML =
    `<option value="default">Urutan default</option><option value="title">Judul A–Z</option><option value="status">Status</option><option value="priority">Prioritas</option><option value="updated">Terbaru</option>`;
  dbFilterEl.value = "all";
  dbSortEl.value = "default";
}

async function saveRowTitle(row: PageMeta, input: HTMLInputElement): Promise<void> {
  if (current?.kind !== "db" || current.locked) return;
  const title = input.value.replace(/\r?\n/g, " ").slice(0, 200);
  if (title === row.title) return;
  const prev = row.title;
  try {
    await api.renamePage(row.id, title);
    row.title = title;
    row.updatedAt = Date.now();
    renderSidebar();
    renderDbView();
  } catch {
    input.value = prev;
    toast("Gagal menyimpan judul baris");
  }
}

async function saveRowProps(row: PageMeta, next: RowProps): Promise<void> {
  if (current?.kind !== "db" || current.locked) return;
  try {
    const ok = await api.setRowProps(
      row.id,
      next.status,
      next.priority,
      next.note,
      next.dueDate ?? "",
      next.custom ?? {},
    );
    if (!ok) throw new Error("baris tidak ditemukan");
    row.props = next;
    row.updatedAt = Date.now();
    renderDbView();
    if (peekPage?.id === row.id) {
      peekPage.props = next;
      renderPeekProps();
    }
  } catch {
    toast("Gagal menyimpan perubahan baris");
    renderDbView();
  }
}

async function addDbRow(initialStatus?: string, initialDueDate?: string): Promise<void> {
  const db = current;
  if (!db || db.kind !== "db") return;
  if (db.locked) {
    toast("Halaman terkunci — buka kunci dulu untuk menambah baris");
    return;
  }
  await flushSave();
  try {
    const row = await api.createRow(db.id);
    if (!row) {
      toast("Gagal menambah baris");
      return;
    }
    const meta = metaOf(row);
    if ((initialStatus && initialStatus !== "belum") || initialDueDate) {
      const next = {
        ...rowPropsFull(meta),
        status: initialStatus ? normalizeStatus(initialStatus) : "belum",
        dueDate: initialDueDate ?? "",
      };
      await api.setRowProps(meta.id, next.status, next.priority, next.note, next.dueDate ?? "", next.custom ?? {});
      meta.props = next;
    }
    pages.push(meta);
    expanded.add(db.id);
    persistExpanded();
    if (dbFilter !== "all" && rowStatus(meta) !== dbFilter) dbFilter = "all";
    renderSidebar();
    syncProjectTabCount();
    renderDbView();
    updateWordCount();
    if (dbViewMode === "table") {
      const input = dbRowsEl.querySelector<HTMLInputElement>(`.db-row[data-row-id="${row.id}"] .db-title-input`);
      input?.focus();
    } else {
      void openSidePeek(row.id);
    }
    toast("Baris ditambahkan");
  } catch {
    toast("Gagal menambah baris");
  }
}

dbAddPropBtn.addEventListener("click", () => {
  if (!current || current.kind !== "db" || current.locked) return;
  dbPropFormEl.hidden = !dbPropFormEl.hidden;
  if (!dbPropFormEl.hidden) {
    dbPropNameEl.value = "";
    dbPropNameEl.focus();
  }
});

// Flexible Database Column Manager (Show/Hide, Reorder, Row Density, Reset)
function renderDbColsPop(): void {
  if (!current || current.kind !== "db") return;
  const customCols = dbCustomCols(current);
  const layout = loadDbLayout(current.id);
  const cols = allDbColDefs(customCols, layout);
  const hiddenSet = new Set(layout.hiddenCols);
  dbColsPopEl.innerHTML = `
    <div class="dcp-head">
      <span class="dcp-title">Atur Kolom & Tata Letak</span>
      <button type="button" class="dcp-reset" data-dcp-reset="1" title="Kembalikan urutan & lebar standar">Reset</button>
    </div>
    <div class="dcp-sec-lbl">Tampilkan & Urutkan Kolom</div>
    <div class="dcp-list">
      ${cols
        .map((c, idx) => {
          const shown = !hiddenSet.has(c.key);
          return `<div class="dcp-row">
            <label class="dcp-check">
              <input type="checkbox" data-dcp-toggle="${escapeHtml(c.key)}"${shown ? " checked" : ""} />
              <span class="dcp-name">${escapeHtml(c.label)}</span>
            </label>
            <div class="dcp-moves">
              <button type="button" class="dcp-mv" data-dcp-move="${escapeHtml(c.key)}" data-dcp-dir="-1" title="Geser kiri / atas"${idx === 0 ? " disabled" : ""}>↑</button>
              <button type="button" class="dcp-mv" data-dcp-move="${escapeHtml(c.key)}" data-dcp-dir="1" title="Geser kanan / bawah"${idx === cols.length - 1 ? " disabled" : ""}>↓</button>
            </div>
          </div>`;
        })
        .join("")}
    </div>
    <div class="dcp-sec-lbl">Kepadatan Baris</div>
    <div class="dcp-dens-row">
      ${(["compact", "normal", "spacious"] as const)
        .map((d) => {
          const lbl = d === "compact" ? "Rapat" : d === "normal" ? "Normal" : "Lega";
          return `<button type="button" class="dcp-dens-btn${layout.density === d ? " active" : ""}" data-dcp-dens="${d}">${lbl}</button>`;
        })
        .join("")}
    </div>
    <div class="dcp-hint">Tip: Tarik garis tepi kanan judul kolom tabel untuk mengatur lebar kolom bebas.</div>`;
}

function closeDbColsPop(): void {
  dbColsPopEl.hidden = true;
}

dbColsBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (!current || current.kind !== "db") return;
  if (!dbColsPopEl.hidden) {
    closeDbColsPop();
    return;
  }
  renderDbColsPop();
  dbColsPopEl.hidden = false;
  const r = dbColsBtn.getBoundingClientRect();
  const w = dbColsPopEl.offsetWidth || 276;
  const left = Math.max(10, Math.min(window.innerWidth - w - 12, r.right - w));
  dbColsPopEl.style.left = `${left}px`;
  dbColsPopEl.style.top = `${r.bottom + 6}px`;
});

dbColsPopEl.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  const key = input.dataset?.dcpToggle;
  if (!key || !current || current.kind !== "db") return;
  const layout = loadDbLayout(current.id);
  const set = new Set(layout.hiddenCols);
  if (input.checked) set.delete(key);
  else set.add(key);
  layout.hiddenCols = Array.from(set);
  saveDbLayout(current.id, layout);
  renderDbView();
});

dbColsPopEl.addEventListener("click", (e) => {
  if (!current || current.kind !== "db") return;
  const target = e.target as HTMLElement;
  const mv = target.closest<HTMLButtonElement>("[data-dcp-move]");
  if (mv?.dataset.dcpMove) {
    const key = mv.dataset.dcpMove;
    const dir = Number(mv.dataset.dcpDir || 0);
    const layout = loadDbLayout(current.id);
    const cols = allDbColDefs(dbCustomCols(current), layout).map((c) => c.key);
    const i = cols.indexOf(key);
    const j = i + dir;
    if (i >= 0 && j >= 0 && j < cols.length) {
      [cols[i], cols[j]] = [cols[j], cols[i]];
      layout.order = cols;
      saveDbLayout(current.id, layout);
      renderDbView();
    }
    return;
  }
  const dens = target.closest<HTMLButtonElement>("[data-dcp-dens]");
  if (dens?.dataset.dcpDens) {
    const d = dens.dataset.dcpDens;
    if (d === "compact" || d === "normal" || d === "spacious") {
      const layout = loadDbLayout(current.id);
      layout.density = d;
      saveDbLayout(current.id, layout);
      renderDbView();
    }
    return;
  }
  if (target.closest("[data-dcp-reset]")) {
    localStorage.removeItem(dbLayoutStorageKey(current.id));
    renderDbView();
    toast("Tata letak kolom direset ke standar");
  }
});

// Live Drag-to-Resize any Database Column Header (plus double-click to reset)
let dbColResizeState: { dbId: string; colKey: string; startX: number; startW: number; th: HTMLElement } | null = null;

dbTheadEl.addEventListener("mousedown", (e) => {
  const handle = (e.target as HTMLElement).closest<HTMLElement>("[data-resize-col]");
  if (!handle || !current || current.kind !== "db") return;
  const colKey = handle.dataset.resizeCol;
  const th = handle.closest<HTMLElement>("th");
  if (!colKey || !th) return;
  e.preventDefault();
  e.stopPropagation();
  dbColResizeState = {
    dbId: current.id,
    colKey,
    startX: e.clientX,
    startW: th.getBoundingClientRect().width,
    th,
  };
  document.body.style.cursor = "col-resize";
});

dbTheadEl.addEventListener("dblclick", (e) => {
  const handle = (e.target as HTMLElement).closest<HTMLElement>("[data-resize-col]");
  if (!handle || !current || current.kind !== "db") return;
  const colKey = handle.dataset.resizeCol;
  if (!colKey) return;
  const layout = loadDbLayout(current.id);
  delete layout.widths[colKey];
  saveDbLayout(current.id, layout);
  renderDbView();
});

window.addEventListener("mousemove", (e) => {
  if (!dbColResizeState) return;
  const nextW = Math.round(Math.max(84, Math.min(720, dbColResizeState.startW + (e.clientX - dbColResizeState.startX))));
  dbColResizeState.th.style.width = `${nextW}px`;
  dbColResizeState.th.style.minWidth = `${nextW}px`;
  // Mirror width on column cells smoothly during drag
  const colIdx = Array.from(dbColResizeState.th.parentElement?.children ?? []).indexOf(dbColResizeState.th);
  if (colIdx >= 0) {
    for (const tr of Array.from(dbRowsEl.querySelectorAll<HTMLTableRowElement>("tr.db-row"))) {
      const td = tr.children[colIdx] as HTMLElement | undefined;
      if (td) {
        td.style.width = `${nextW}px`;
        td.style.minWidth = `${nextW}px`;
      }
    }
  }
});

window.addEventListener("mouseup", () => {
  if (!dbColResizeState) return;
  const st = dbColResizeState;
  dbColResizeState = null;
  document.body.style.cursor = "";
  const finalW = Math.round(st.th.getBoundingClientRect().width);
  if (finalW >= 80) {
    const layout = loadDbLayout(st.dbId);
    layout.widths[st.colKey] = finalW;
    saveDbLayout(st.dbId, layout);
  }
});
$("#db-prop-cancel").addEventListener("click", () => {
  dbPropFormEl.hidden = true;
});
dbPropFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!current || current.kind !== "db" || current.locked) return;
  const name = dbPropNameEl.value.trim();
  dbPropFormEl.hidden = true;
  if (name) void addDbCustomColumn(current.id, name);
});

dbView.addEventListener("change", (e) => {
  const target = e.target as HTMLInputElement | HTMLSelectElement;
  if (target === dbFilterEl) {
    dbFilter = dbFilterEl.value;
    renderDbView();
    return;
  }
  if (target === dbSortEl) {
    dbSort = dbSortEl.value;
    renderDbView();
    return;
  }
  const rowEl = target.closest<HTMLElement>(".db-row");
  const row = rowEl?.dataset.rowId ? pages.find((p) => p.id === rowEl.dataset.rowId) : undefined;
  if (!row || current?.kind !== "db") return;
  if (current.locked) {
    toast("Halaman terkunci — buka kunci dulu untuk mengubah baris");
    renderDbView();
    return;
  }
  const customCol = target.dataset.dbCustom;
  if (customCol) {
    const base = rowPropsFull(row);
    const nextCustom = { ...(base.custom ?? {}) };
    const val = target.value.trim().slice(0, 500);
    if (val) nextCustom[customCol] = val;
    else delete nextCustom[customCol];
    void saveRowProps(row, { ...base, custom: nextCustom });
    return;
  }
  const field = target.dataset.dbField;
  if (!field) return;
  if (field === "title" && target instanceof HTMLInputElement) {
    void saveRowTitle(row, target);
    return;
  }
  const base = rowPropsFull(row);
  if (field === "status") void saveRowProps(row, { ...base, status: normalizeStatus(target.value) });
  else if (field === "priority") void saveRowProps(row, { ...base, priority: normalizePriority(target.value) });
  else if (field === "dueDate") void saveRowProps(row, { ...base, dueDate: target.value.trim() });
  else if (field === "note") void saveRowProps(row, { ...base, note: target.value.trim().slice(0, 2000) });
});

dbView.addEventListener("keydown", (e) => {
  const target = e.target as HTMLElement;
  if (!target.matches(".db-title-input, .db-note-input")) return;
  const input = target as HTMLInputElement;
  if (e.key === "Enter") {
    e.preventDefault();
    input.blur();
  } else if (e.key === "Escape") {
    const rowEl = input.closest<HTMLElement>(".db-row");
    const row = rowEl?.dataset.rowId ? pages.find((p) => p.id === rowEl.dataset.rowId) : undefined;
    if (row) {
      if (target.matches(".db-title-input")) input.value = row.title;
      else if (input.dataset.dbCustom) input.value = row.props?.custom?.[input.dataset.dbCustom] ?? "";
      else input.value = rowNote(row);
    }
    input.blur();
  }
});

dbSearchEl.addEventListener("input", () => {
  dbSearchQuery = dbSearchEl.value;
  renderDbView();
});

dbView.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const viewBtn = target.closest<HTMLButtonElement>("[data-db-view]");
  if (viewBtn?.dataset.dbView) {
    const m = viewBtn.dataset.dbView;
    if (m === "table" || m === "kanban" || m === "gallery" || m === "list" || m === "calendar" || m === "timeline") {
      dbViewMode = m;
      if (current) localStorage.setItem(`ennoia.dbView.${current.id}`, m);
      renderDbView();
    }
    return;
  }
  const calNavBtn = target.closest<HTMLButtonElement>("[data-cal-nav]");
  if (calNavBtn?.dataset.calNav) {
    const act = calNavBtn.dataset.calNav;
    if (act === "prev") {
      dbCalMonth--;
      if (dbCalMonth < 0) { dbCalMonth = 11; dbCalYear--; }
    } else if (act === "next") {
      dbCalMonth++;
      if (dbCalMonth > 11) { dbCalMonth = 0; dbCalYear++; }
    } else {
      const now = new Date();
      dbCalYear = now.getFullYear();
      dbCalMonth = now.getMonth();
    }
    renderDbView();
    return;
  }
  const calAddBtn = target.closest<HTMLButtonElement>("[data-cal-add]");
  if (calAddBtn?.dataset.calAdd) {
    e.stopPropagation();
    void addDbRow("belum", calAddBtn.dataset.calAdd);
    return;
  }
  const delColBtn = target.closest<HTMLButtonElement>("[data-db-del-col]");
  if (delColBtn?.dataset.dbDelCol && current?.kind === "db" && !current.locked) {
    void removeDbCustomColumn(current.id, delColBtn.dataset.dbDelCol);
    return;
  }
  const kbAddBtn = target.closest<HTMLButtonElement>("[data-kb-add]");
  if (kbAddBtn?.dataset.kbAdd) {
    void addDbRow(kbAddBtn.dataset.kbAdd);
    return;
  }
  if (target.closest("[data-db-quick-add]")) {
    void addDbRow();
    return;
  }
  const delBtn = target.closest<HTMLElement>("[data-db-trash]");
  if (delBtn?.dataset.dbTrash) {
    e.stopPropagation();
    if (!current || current.locked) {
      toast("Halaman terkunci — buka kunci dulu untuk mengubah baris");
      return;
    }
    void trashPage(delBtn.dataset.dbTrash);
    return;
  }
  const openBtn = target.closest<HTMLElement>("[data-db-open], [data-kb-row]");
  const rowId = openBtn?.dataset.dbOpen ?? openBtn?.dataset.kbRow;
  if (rowId) {
    if (e.shiftKey) void openPage(rowId);
    else void openSidePeek(rowId);
  }
});

// Kanban drag & drop across status columns
let dragKbRowId: string | null = null;
dbKanbanEl.addEventListener("dragstart", (e) => {
  const card = (e.target as HTMLElement).closest<HTMLElement>(".kb-card[data-kb-row]");
  if (!card?.dataset.kbRow || !e.dataTransfer || current?.locked) return;
  dragKbRowId = card.dataset.kbRow;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", `ennoia-kb:${dragKbRowId}`);
  card.classList.add("dragging");
});
dbKanbanEl.addEventListener("dragover", (e) => {
  if (!dragKbRowId || current?.locked) return;
  const col = (e.target as HTMLElement).closest<HTMLElement>(".kb-col[data-kb-status]");
  if (!col) return;
  e.preventDefault();
  for (const el of Array.from(dbKanbanEl.querySelectorAll(".kb-col.kb-drop"))) el.classList.remove("kb-drop");
  col.classList.add("kb-drop");
});
dbKanbanEl.addEventListener("drop", (e) => {
  if (!dragKbRowId || current?.locked) return;
  const col = (e.target as HTMLElement).closest<HTMLElement>(".kb-col[data-kb-status]");
  const id = dragKbRowId;
  dragKbRowId = null;
  for (const el of Array.from(dbKanbanEl.querySelectorAll(".kb-col.kb-drop, .kb-card.dragging"))) {
    el.classList.remove("kb-drop", "dragging");
  }
  if (!col?.dataset.kbStatus) return;
  e.preventDefault();
  const row = pages.find((p) => p.id === id);
  const nextStatus = normalizeStatus(col.dataset.kbStatus);
  if (row && rowStatus(row) !== nextStatus) {
    void saveRowProps(row, { ...rowPropsFull(row), status: nextStatus });
  }
});
dbKanbanEl.addEventListener("dragend", () => {
  dragKbRowId = null;
  for (const el of Array.from(dbKanbanEl.querySelectorAll(".kb-col.kb-drop, .kb-card.dragging"))) {
    el.classList.remove("kb-drop", "dragging");
  }
});

dbNewRowBtn.addEventListener("click", () => void addDbRow());

async function createDatabasePage(): Promise<void> {
  await flushSave();
  try {
    const created = await api.createDatabasePage();
    await api.renamePage(created.id, "Database baru");
    await api.setPageIcon(created.id, "🗂️");
    pages = await api.listPages();
    const fresh = await api.getPage(created.id);
    if (fresh) {
      showPage(fresh, false);
      titleEl.focus();
      titleEl.select();
      toast("Halaman database dibuat");
    } else {
      renderSidebar();
    }
  } catch {
    toast("Gagal membuat halaman database");
  }
}

async function createMapPage(parentId: string | null = null): Promise<void> {
  await flushSave();
  try {
    const created = await api.createMapPage(parentId);
    await api.renamePage(created.id, "Peta relasi baru");
    pages = await api.listPages();
    if (parentId) {
      expanded.add(parentId);
      persistExpanded();
    }
    const fresh = await api.getPage(created.id);
    if (fresh) {
      showPage(fresh, false);
      titleEl.focus();
      titleEl.select();
      toast("Halaman peta relasi dibuat");
    } else {
      renderSidebar();
    }
  } catch {
    toast("Gagal membuat halaman peta relasi");
  }
}

// ------------------------------------------------------------------ graph & mapping views

let pageMapView: RelationMapView | null = null;
let globalMapView: RelationMapView | null = null;

function refreshMapThemes(): void {
  pageMapView?.refreshTheme();
  globalMapView?.refreshTheme();
}

function makeMapHost(): ConstructorParameters<typeof RelationMapView>[1] {
  return {
    getPages: () => pages,
    openPage: (id) => {
      void openPage(id);
    },
    peekPage: (id) => {
      void openSidePeek(id);
    },
    createPage: async (parentId) => {
      const parent = parentId ? pages.find((p) => p.id === parentId) : undefined;
      if (parent && parent.kind === "db") {
        const row = await api.createRow(parent.id);
        if (!row) return null;
        const meta = metaOf(row);
        pages.push(meta);
        expanded.add(parent.id);
        persistExpanded();
        renderSidebar();
        syncProjectTabCount();
        return meta;
      }
      const created = await createPage(parentId);
      syncProjectTabCount();
      return created ? metaOf(created) : null;
    },
    onPagesChanged: async () => {
      pages = await api.listPages();
      renderSidebar();
      syncProjectTabCount();
      if (globalGraphOpen) renderProjectScopeBar();
    },
    onStatsChange: (nodeCount, edgeCount) => {
      mapStatsText = `${nodeCount} item · ${edgeCount} relasi`;
      updateWordCount();
    },
    onRelationTypesChanged: () => {
      if (relPanelOpen) void renderRelPanel();
    },
    toast,
  };
}

function ensurePageMapView(): RelationMapView {
  if (!pageMapView) {
    pageMapView = new RelationMapView(mapViewEl, makeMapHost());
  }
  return pageMapView;
}

function ensureGlobalMapView(): RelationMapView {
  if (!globalMapView) {
    globalMapView = new RelationMapView(globalMapHost, makeMapHost());
  }
  return globalMapView;
}

function syncProjectTabCount(): void {
  const page = current;
  if (!page || page.kind === "map") {
    pageViewTabsEl.hidden = true;
    return;
  }
  pageViewTabsEl.hidden = false;
  pviewTabContentBtn.textContent = page.kind === "db" ? "⊞ Tabel" : "📄 Isi halaman";
  pviewTabContentBtn.classList.toggle("active", pageTab === "content");
  pviewTabGraphBtn.classList.toggle("active", pageTab === "graph");
  const subCount = pages.filter(
    (p) => isPageVisible(pages, p) && isUnderProject(pages, p.id, page.id),
  ).length;
  pviewGraphCountEl.hidden = subCount === 0;
  pviewGraphCountEl.textContent = subCount > 0 ? String(subCount) : "";
}

async function switchPageTab(nextTab: "content" | "graph"): Promise<void> {
  if (!current || current.kind === "map" || pageTab === nextTab) return;
  if (pageTab === "content") {
    await flushSave();
    if (!findPanel.hidden) closeFind();
    if (historyOpen) closeHistory();
  } else {
    await pageMapView?.flushPlacements();
  }
  pageTab = nextTab;
  syncProjectTabCount();
  setPageChrome(true);
  renderDbView();
  renderMapView();
  renderOutline();
  updateEmptyStarter();
  updateWordCount();
}

pageViewTabsEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-pview]");
  const mode = btn?.dataset.pview;
  if (mode === "content" || mode === "graph") {
    void switchPageTab(mode);
  }
});

function renderMapView(): void {
  const page = current;
  const showEmbedded = Boolean(page && !globalGraphOpen && (page.kind === "map" || pageTab === "graph"));
  if (!page || !showEmbedded) {
    pageMapView?.setActive(false);
    mapViewEl.hidden = true;
    pageInner.classList.remove("map-mode");
    return;
  }
  pageInner.classList.add("map-mode");
  const view = ensurePageMapView();
  view.setActive(true);
  void view.load(page.id, {
    locked: page.locked,
    parentPageId: page.kind === "map" ? page.parentId : page.id,
    isEmbeddedPage: true,
  });
}

function resolveProjectScopeId(preferredProjectId?: string | null, focusPageId?: string | null): string | null {
  const visible = pages.filter((p) => isPageVisible(pages, p));
  if (visible.length === 0) return null;
  const scopes = listProjectScopes(pages);
  const scopeSet = new Set(scopes.map((s) => s.page.id));

  if (preferredProjectId && visible.some((p) => p.id === preferredProjectId)) {
    return preferredProjectId;
  }
  if (focusPageId) {
    if (scopeSet.has(focusPageId)) return focusPageId;
    const owner = rootProjectOf(pages, focusPageId);
    if (owner) return owner.id;
  }
  if (current && isPageVisible(pages, current)) {
    if (scopeSet.has(current.id)) return current.id;
    const owner = rootProjectOf(pages, current.id);
    if (owner) return owner.id;
  }
  const stored = localStorage.getItem(LAST_PROJECT_SCOPE_KEY);
  if (stored && visible.some((p) => p.id === stored)) {
    return stored;
  }
  const nonWelcome = scopes.find(
    (s) => s.depth === 0 && !s.page.title.toLowerCase().startsWith("selamat datang"),
  );
  return (nonWelcome ?? scopes[0])?.page.id ?? visible[0].id;
}

function renderProjectScopeBar(): void {
  const scopes = listProjectScopes(pages);
  const currentExists = scopes.some((s) => s.page.id === activeProjectScopeId);
  const extraCurrent =
    !currentExists && activeProjectScopeId
      ? pages.find((p) => p.id === activeProjectScopeId && isPageVisible(pages, p))
      : undefined;

  let optsHtml = "";
  if (extraCurrent) {
    optsHtml += `<option value="${escapeHtml(extraCurrent.id)}" selected>${escapeHtml(extraCurrent.icon || "📄")} ${escapeHtml(extraCurrent.title.trim() || "Tanpa judul")}</option>`;
  }
  for (const entry of scopes) {
    const pad = entry.depth > 0 ? `${"  ".repeat(entry.depth)}↳ ` : "";
    const p = entry.page;
    const badge =
      p.kind === "map" ? " (Peta)" : p.kind === "db" ? ` (${entry.childCount} baris)` : entry.childCount > 0 ? ` (${entry.childCount})` : "";
    optsHtml += `<option value="${escapeHtml(p.id)}"${p.id === activeProjectScopeId ? " selected" : ""}>${pad}${escapeHtml(p.icon || "📄")} ${escapeHtml(p.title.trim() || "Tanpa judul")}${badge}</option>`;
  }
  projectScopeSelectEl.innerHTML = optsHtml;
  const activeMeta = pages.find((p) => p.id === activeProjectScopeId);
  breadcrumbs.innerHTML = `<span class="crumb current">🕸️ Graph: ${escapeHtml(activeMeta?.icon || "📁")} ${escapeHtml(activeMeta?.title.trim() || "Project")}</span>`;
}

async function openGlobalGraph(
  opts: { projectId?: string | null; focusPageId?: string | null; fromHistory?: boolean } = {},
): Promise<void> {
  await flushSave();
  await pageMapView?.flushPlacements();
  await globalMapView?.flushPlacements();

  let scopeId = resolveProjectScopeId(opts.projectId ?? null, opts.focusPageId ?? null);
  if (!scopeId) {
    const created = await createPage(null);
    if (!created) return;
    await api.renamePage(created.id, "Project baru");
    await api.setPageIcon(created.id, "🚀");
    pages = await api.listPages();
    scopeId = created.id;
  }

  activeProjectScopeId = scopeId;
  localStorage.setItem(LAST_PROJECT_SCOPE_KEY, scopeId);
  libraryOpen = false;
  libraryViewEl.hidden = true;
  homeOpen = false;
  homeViewEl.hidden = true;
  globalGraphOpen = true;
  current = null;
  editor.clear();
  pageMapView?.setActive(false);
  pageScroll.hidden = true;
  emptyState.hidden = true;
  globalMapWrap.hidden = false;
  if (!findPanel.hidden) closeFind();
  if (historyOpen) closeHistory();
  if (relPanelOpen) closeRelPanel();
  if (stylePanelOpen) closeStylePanel();
  if (pageMoreOpen) closePageMoreMenu();
  closeEmojiPicker();
  closePageCtx();
  setPageChrome(false);
  wordCountEl.hidden = false;
  saveStatusEl.textContent = "";
  saveStatusEl.dataset.status = "";

  renderProjectScopeBar();
  ensureTab(NAV_GLOBAL_GRAPH);
  const activeMeta = pages.find((p) => p.id === scopeId);
  const view = ensureGlobalMapView();
  view.setActive(true);
  await view.load(scopeId, {
    locked: Boolean(activeMeta?.locked),
    parentPageId: activeMeta?.kind === "map" ? activeMeta.parentId : scopeId,
    focusPageId: opts.focusPageId && opts.focusPageId !== scopeId ? opts.focusPageId : null,
    isEmbeddedPage: false,
  });
  renderSidebar();
  renderTabBar();
  chat.refreshContext();
  if (!opts.fromHistory) pushHistory(NAV_GLOBAL_GRAPH);
  updateNavButtons();
}

projectScopeSelectEl.addEventListener("change", () => {
  const nextId = projectScopeSelectEl.value;
  if (nextId && nextId !== activeProjectScopeId) {
    void openGlobalGraph({ projectId: nextId, fromHistory: true });
  }
});

projectOpenPageBtn.addEventListener("click", () => {
  if (activeProjectScopeId) {
    void openPage(activeProjectScopeId);
  }
});

projectNewFolderBtn.addEventListener("click", () => {
  void (async () => {
    await globalMapView?.flushPlacements();
    const created = await api.createPage(null);
    await api.renamePage(created.id, "Project baru");
    await api.setPageIcon(created.id, "🚀");
    pages = await api.listPages();
    renderSidebar();
    await openGlobalGraph({ projectId: created.id, fromHistory: true });
    toast("Project baru dibuat — siap memetakan fitur");
  })();
});

projectNewMapBtn.addEventListener("click", () => {
  void (async () => {
    await globalMapView?.flushPlacements();
    const created = await api.createMapPage(null);
    await api.renamePage(created.id, "Peta project baru");
    pages = await api.listPages();
    renderSidebar();
    await openGlobalGraph({ projectId: created.id, fromHistory: true });
    toast("Peta project baru dibuat");
  })();
});

globalGraphBtn.addEventListener("click", () => {
  if (globalGraphOpen) return;
  void openGlobalGraph();
});

async function buildMapMarkdownData(mapId: string): Promise<{
  nodes: MapMarkdownNode[];
  relations: Awaited<ReturnType<typeof api.getGraphSnapshot>>["relations"];
  relationTypes: RelationType[];
}> {
  const snap = await api.getGraphSnapshot(mapId);
  const byId = new Map(pages.map((p) => [p.id, p]));
  const placedIds = new Set(snap.placements.map((pl) => pl.nodeId));
  const scopePages = projectScopePages(pages, mapId, placedIds, false);
  const nodes: MapMarkdownNode[] = [];
  for (const p of scopePages) {
    const isRow = Boolean(p.parentId && byId.get(p.parentId)?.kind === "db");
    nodes.push({
      key: `page:${p.id}`,
      title: p.title.trim() || "Tanpa judul",
      icon: p.icon || "📄",
      kindLabel: p.kind === "db" ? "Database" : p.kind === "map" ? "Peta" : isRow ? "Baris DB" : "Halaman",
      status: isRow ? rowStatus(p) : "",
      note: isRow ? rowNote(p) : "",
    });
  }
  for (const c of snap.cards) {
    nodes.push({
      key: `card:${c.id}`,
      title: c.title.trim() || "Kartu",
      icon: c.icon || "🧩",
      kindLabel: "Kartu",
      status: c.status,
      note: c.note,
    });
  }
  return { nodes, relations: snap.relations, relationTypes: snap.relationTypes };
}

async function mapBlocksForAi(mapMeta: PageMeta): Promise<Block[]> {
  try {
    const data = await buildMapMarkdownData(mapMeta.id);
    const byKey = new Map(data.nodes.map((n) => [n.key, n]));
    const typeById = new Map(data.relationTypes.map((t) => [t.id, t]));
    const lines: string[] = [];
    for (const n of data.nodes) {
      lines.push(
        `Item: ${n.title} (${n.kindLabel})${n.status ? ` [${statusLabel(n.status)}]` : ""}${n.note ? ` — ${n.note}` : ""}`,
      );
    }
    for (const r of data.relations) {
      const src = byKey.get(`${r.sourceKind}:${r.sourceId}`);
      const dst = byKey.get(`${r.targetKind}:${r.targetId}`);
      if (!src || !dst) continue;
      const rt = typeById.get(r.typeId);
      const arrow = directionSymbol(effectiveDirection(r, rt));
      const lbl = effectiveRelationLabel(r, rt);
      lines.push(`Relasi: ${src.title} ${arrow}${lbl ? ` (${lbl}) ${arrow}` : ""} ${dst.title}`);
    }
    return lines.map((line) => {
      const b = newBlock("bulleted");
      b.content = escapeHtml(line);
      return b;
    });
  } catch {
    return [];
  }
}

function currentMapBlocksSync(): Block[] {
  if (!pageMapView) return [];
  const snap = pageMapView.currentSnapshot;
  const byKey = new Map(snap.nodes.map((n) => [n.key, n]));
  const typeById = new Map(snap.relationTypes.map((t) => [t.id, t]));
  const out: Block[] = [];
  for (const n of snap.nodes) {
    const b = newBlock("bulleted");
    b.content = escapeHtml(
      `Item: ${n.title} (${n.kindLabel})${n.status ? ` [${statusLabel(n.status)}]` : ""}${n.note ? ` — ${n.note}` : ""}`,
    );
    out.push(b);
  }
  for (const r of snap.relations) {
    const src = byKey.get(`${r.sourceKind}:${r.sourceId}`);
    const dst = byKey.get(`${r.targetKind}:${r.targetId}`);
    if (!src || !dst) continue;
    const rt = typeById.get(r.typeId);
    const arrow = directionSymbol(effectiveDirection(r, rt));
    const lbl = effectiveRelationLabel(r, rt);
    const b = newBlock("bulleted");
    b.content = escapeHtml(`Relasi: ${src.title} ${arrow}${lbl ? ` (${lbl}) ${arrow}` : ""} ${dst.title}`);
    out.push(b);
  }
  return out;
}

// ------------------------------------------------------------------ editor host helpers

function extFromFile(file: File): string {
  const fromName = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (fromName) return fromName === "jpeg" ? "jpg" : fromName;
  const map: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/bmp": "bmp",
  };
  return map[file.type] ?? "png";
}

async function pickImageFile(): Promise<PickedImage | null> {
  try {
    const picked = await openDialog({
      multiple: false,
      title: "Pilih gambar",
      filters: [{ name: "Gambar", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"] }],
    });
    if (!picked || Array.isArray(picked)) return null;
    const stored = await api.importImage(picked);
    return { stored, name: basename(picked) };
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal mengimpor gambar");
    return null;
  }
}

async function pickAttachmentFile(): Promise<PickedFile | null> {
  try {
    const picked = await openDialog({ multiple: false, title: "Pilih berkas lampiran" });
    if (!picked || Array.isArray(picked)) return null;
    const saved = await api.importAttachment(picked);
    return { stored: saved.stored, name: saved.name, size: saved.size };
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal mengimpor berkas");
    return null;
  }
}

async function saveImageFile(file: File): Promise<PickedImage | null> {
  try {
    const data = await fileToDataUrl(file);
    const stored = await api.saveImage(data, extFromFile(file));
    return { stored, name: file.name || "gambar" };
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal menyimpan gambar");
    return null;
  }
}

async function saveDroppedFile(file: File): Promise<PickedFile | null> {
  try {
    const data = await fileToDataUrl(file);
    const saved = await api.saveAttachment(data, file.name || "berkas");
    return { stored: saved.stored, name: saved.name, size: saved.size };
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal menyimpan berkas");
    return null;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    toast("Gagal menyalin ke papan klip");
    return false;
  }
}

// ------------------------------------------------------------------ live inline database embeds (Notion-style)

interface InlineDbState {
  searchOpen: boolean;
  query: string;
  filter: string;
  sort: "default" | "title" | "status" | "updated";
  collapsed: boolean;
}

const inlineDbStates = new Map<string, InlineDbState>();

function getInlineDbState(dbId: string): InlineDbState {
  let st = inlineDbStates.get(dbId);
  if (!st) {
    st = { searchOpen: false, query: "", filter: "all", sort: "default", collapsed: false };
    inlineDbStates.set(dbId, st);
  }
  return st;
}

function renderInlineDatabase(dbPage: PageMeta, container: HTMLElement): void {
  const st = getInlineDbState(dbPage.id);
  const all = visibleRows(dbPage.id);
  const q = st.query.trim().toLowerCase();
  const byStatus = st.filter === "all" ? all : all.filter((r) => rowStatus(r) === st.filter);
  const filtered = q
    ? byStatus.filter((r) => {
        if (r.title.toLowerCase().includes(q)) return true;
        if (rowNote(r).toLowerCase().includes(q)) return true;
        for (const v of Object.values(r.props?.custom ?? {})) {
          if (v.toLowerCase().includes(q)) return true;
        }
        return false;
      })
    : byStatus;
  const rows = sortRows(filtered, st.sort);
  const customCols = dbCustomCols(dbPage);
  const hasDue = all.some((r) => Boolean(rowDueDate(r).trim()));
  const locked = dbPage.locked;
  const dis = locked ? " disabled" : "";

  // Choose clean Notion columns: Title + Status + Custom columns (or Prioritas/Catatan if none) + Tanggal target if used
  const displayCols: Array<{ kind: "custom" | "priority" | "due" | "note"; key: string; label: string }> = [];
  if (customCols.length > 0) {
    for (const c of customCols.slice(0, 4)) {
      displayCols.push({ kind: "custom", key: c, label: c });
    }
    if (hasDue && displayCols.length < 4) {
      displayCols.push({ kind: "due", key: "dueDate", label: "Tanggal target" });
    }
  } else {
    displayCols.push({ kind: "priority", key: "priority", label: "Prioritas" });
    if (hasDue) displayCols.push({ kind: "due", key: "dueDate", label: "Tanggal target" });
    displayCols.push({ kind: "note", key: "note", label: "Catatan" });
  }

  const headCols = displayCols
    .map((c) => {
      const ico =
        c.kind === "custom"
          ? propIconSvg(c.label)
          : c.kind === "priority"
            ? ICONS.propSelect
            : c.kind === "due"
              ? ICONS.calendar
              : ICONS.propText;
      const isNum = c.kind === "custom" && propTypeOf(c.label) === "number";
      return `<th class="${isNum ? "num" : ""}"><span class="db-th-in"><span class="db-th-ico">${ico}</span><span>${escapeHtml(c.label)}</span></span></th>`;
    })
    .join("");

  const rowsHtml = rows
    .map((row) => {
      const status = rowStatus(row);
      const isPeek = peekPage?.id === row.id;
      const cells = displayCols
        .map((c) => {
          if (c.kind === "custom") {
            const val = (row.props?.custom?.[c.key] ?? "").trim();
            const pk = propTypeOf(c.label);
            if (pk === "select" && val) {
              return `<td><span class="idb-pill tone-${pillTone(val)}">${escapeHtml(val)}</span></td>`;
            }
            if (pk === "number") {
              return `<td class="idb-num">${escapeHtml(val)}</td>`;
            }
            return `<td class="idb-muted">${escapeHtml(val)}</td>`;
          }
          if (c.kind === "priority") {
            const p = rowPriority(row);
            return `<td><span class="db-chip-wrap prio-${p} idb-static-chip">${escapeHtml(priorityLabel(p))}</span></td>`;
          }
          if (c.kind === "due") {
            const d = formatDueDateShort(rowDueDate(row));
            return `<td class="idb-muted">${escapeHtml(d)}</td>`;
          }
          return `<td class="idb-muted idb-note">${escapeHtml(rowNote(row))}</td>`;
        })
        .join("");

      return `<tr class="idb-row${isPeek ? " is-peek-active" : ""}" data-idb-row="${row.id}">
        <td class="idb-title-td">
          <div class="idb-title-cell">
            <span class="idb-row-ico">${escapeHtml(row.icon || "📄")}</span>
            <span class="idb-row-title">${escapeHtml(row.title.trim() || "Tanpa judul")}</span>
            <button type="button" class="db-open-pill" data-idb-open="${row.id}" title="Buka di Side Peek (Shift+Klik untuk halaman penuh)">${ICONS.sidePeek}<span>BUKA</span></button>
          </div>
        </td>
        <td>
          <span class="db-chip-wrap has-dot status-${status}" data-idb-stop>
            <span class="st-dot" aria-hidden="true"></span>
            <select class="db-chip" data-idb-status="${row.id}" aria-label="Ubah status"${dis}>${statusOptionsHtml(status)}</select>
          </span>
        </td>
        ${cells}
      </tr>`;
    })
    .join("");

  const colCount = 2 + displayCols.length;
  const doneCount = rows.filter((r) => rowStatus(r) === "selesai").length;
  const sortLabels: Record<InlineDbState["sort"], string> = {
    default: "Urutan default",
    title: "Urut: Judul A–Z",
    status: "Urut: Status",
    updated: "Urut: Terbaru",
  };

  container.innerHTML = `
    <div class="idb-head">
      <div class="idb-head-left">
        <button type="button" class="idb-collapse-btn${st.collapsed ? " collapsed" : ""}" data-idb-act="toggle" data-idb-id="${dbPage.id}" title="${st.collapsed ? "Tampilkan tabel" : "Ciutkan tabel"}">▾</button>
        <button type="button" class="idb-title-btn" data-idb-act="open-full" data-idb-id="${dbPage.id}" title="Buka database penuh">
          ${dbPage.icon && dbPage.icon !== "🗂️" ? `<span class="idb-head-ico">${escapeHtml(dbPage.icon)}</span>` : ""}
          <span>${escapeHtml(dbPage.title.trim() || "Database")}</span>
        </button>
        <span class="idb-count">${rows.length}${st.filter !== "all" || q ? ` / ${all.length}` : ""}</span>
      </div>
      <div class="idb-head-right">
        ${
          st.searchOpen
            ? `<input type="text" class="idb-search-in" data-idb-search="${dbPage.id}" value="${escapeHtml(st.query)}" placeholder="Cari baris…" autocomplete="off" spellcheck="false" />`
            : ""
        }
        <button type="button" class="icon-btn sm idb-tool${st.filter !== "all" ? " active" : ""}" data-idb-act="filter" data-idb-id="${dbPage.id}" title="Filter status: ${st.filter === "all" ? "Semua" : statusLabel(st.filter)}">${ICONS.filter}</button>
        <button type="button" class="icon-btn sm idb-tool${st.sort !== "default" ? " active" : ""}" data-idb-act="sort" data-idb-id="${dbPage.id}" title="${sortLabels[st.sort]}">${ICONS.sort}</button>
        <button type="button" class="icon-btn sm idb-tool${st.searchOpen ? " active" : ""}" data-idb-act="search" data-idb-id="${dbPage.id}" title="Cari di database ini">${ICONS.search}</button>
        <button type="button" class="icon-btn sm idb-tool" data-idb-act="open-full" data-idb-id="${dbPage.id}" title="Buka sebagai halaman penuh">${ICONS.expand}</button>
        ${locked ? "" : `<button type="button" class="idb-new-btn" data-idb-act="add-row" data-idb-id="${dbPage.id}"><span>Baru</span><span class="idb-new-chev">${ICONS.chevronDown}</span></button>`}
      </div>
    </div>
    ${
      st.collapsed
        ? ""
        : `<div class="idb-table-wrap">
            <table class="idb-table">
              <thead>
                <tr>
                  <th class="idb-th-title"><span class="db-th-in"><span class="db-th-aa">Aa</span><span>Modul / Judul</span></span></th>
                  <th style="width:136px"><span class="db-th-in"><span class="db-th-ico">${ICONS.propStatus}</span><span>Status</span></span></th>
                  ${headCols}
                </tr>
              </thead>
              <tbody>
                ${
                  rows.length > 0
                    ? rowsHtml
                    : `<tr class="idb-empty-row"><td colspan="${colCount}">Belum ada baris yang cocok.</td></tr>`
                }
                ${
                  locked
                    ? ""
                    : `<tr class="db-add-row"><td colspan="${colCount}"><button type="button" class="db-inline-add-btn" data-idb-act="add-row" data-idb-id="${dbPage.id}">${ICONS.plus}<span>Halaman baru</span></button></td></tr>`
                }
              </tbody>
            </table>
            ${
              all.length > 0
                ? `<div class="idb-foot">
                    <span>HITUNG <b>${rows.length}</b></span>
                    <span>SELESAI <b>${doneCount}</b> (${rows.length ? Math.round((doneCount / rows.length) * 100) : 0}%)</span>
                  </div>`
                : ""
            }
          </div>`
    }
  `;
}

async function addInlineDbRow(dbId: string): Promise<void> {
  const db = pages.find((p) => p.id === dbId);
  if (!db || db.kind !== "db" || db.locked) return;
  try {
    const row = await api.createRow(db.id);
    if (!row) return;
    const meta = metaOf(row);
    pages.push(meta);
    expanded.add(db.id);
    persistExpanded();
    renderSidebar();
    refreshAllInlineDbs();
    void openSidePeek(row.id);
    toast("Baris baru ditambahkan");
  } catch {
    toast("Gagal menambah baris");
  }
}

function refreshAllInlineDbs(): void {
  editor.refreshInlineDatabases();
  peekEditor.refreshInlineDatabases();
}

function wireInlineDbEvents(root: HTMLElement): void {
  root.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const wrap = target.closest<HTMLElement>(".inline-db-wrap");
    if (!wrap) return;
    if (target.closest("[data-idb-stop]")) return;

    const actEl = target.closest<HTMLElement>("[data-idb-act]");
    if (actEl) {
      e.preventDefault();
      e.stopPropagation();
      const act = actEl.dataset.idbAct;
      const dbId = actEl.dataset.idbId || wrap.dataset.inlineDb;
      if (!dbId) return;
      const dbPage = pages.find((p) => p.id === dbId);
      if (!dbPage) return;
      const st = getInlineDbState(dbId);
      if (act === "toggle") {
        st.collapsed = !st.collapsed;
        renderInlineDatabase(dbPage, wrap);
      } else if (act === "open-full") {
        void openPage(dbId);
      } else if (act === "search") {
        st.searchOpen = !st.searchOpen;
        if (!st.searchOpen) st.query = "";
        renderInlineDatabase(dbPage, wrap);
        if (st.searchOpen) wrap.querySelector<HTMLInputElement>("[data-idb-search]")?.focus();
      } else if (act === "filter") {
        const order = ["all", ...ROW_STATUSES.map((s) => s.id)];
        st.filter = order[(order.indexOf(st.filter) + 1) % order.length];
        renderInlineDatabase(dbPage, wrap);
        toast(`Filter: ${st.filter === "all" ? "Semua status" : statusLabel(st.filter)}`);
      } else if (act === "sort") {
        const order: InlineDbState["sort"][] = ["default", "title", "status", "updated"];
        st.sort = order[(order.indexOf(st.sort) + 1) % order.length];
        renderInlineDatabase(dbPage, wrap);
      } else if (act === "add-row") {
        void addInlineDbRow(dbId);
      }
      return;
    }

    const openBtn = target.closest<HTMLElement>("[data-idb-open]");
    if (openBtn?.dataset.idbOpen) {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) void openPage(openBtn.dataset.idbOpen);
      else void openSidePeek(openBtn.dataset.idbOpen);
      return;
    }

    const rowEl = target.closest<HTMLElement>("[data-idb-row]");
    if (rowEl?.dataset.idbRow) {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) void openPage(rowEl.dataset.idbRow);
      else void openSidePeek(rowEl.dataset.idbRow);
    }
  });

  root.addEventListener("change", (e) => {
    const target = e.target as HTMLSelectElement;
    const rowId = target.dataset?.idbStatus;
    if (!rowId) return;
    e.stopPropagation();
    const row = pages.find((p) => p.id === rowId);
    if (!row) return;
    const base = rowPropsFull(row);
    const next: RowProps = { ...base, status: normalizeStatus(target.value) };
    void (async () => {
      try {
        await api.setRowProps(row.id, next.status, next.priority, next.note, next.dueDate ?? "", next.custom ?? {});
        row.props = next;
        row.updatedAt = Date.now();
        refreshAllInlineDbs();
        if (peekPage?.id === row.id) {
          peekPage.props = next;
          renderPeekProps();
        }
      } catch {
        toast("Gagal memperbarui status");
        refreshAllInlineDbs();
      }
    })();
  });

  root.addEventListener("input", (e) => {
    const target = e.target as HTMLInputElement;
    const dbId = target.dataset?.idbSearch;
    if (!dbId) return;
    e.stopPropagation();
    const wrap = target.closest<HTMLElement>(".inline-db-wrap");
    const dbPage = pages.find((p) => p.id === dbId);
    if (!wrap || !dbPage) return;
    const st = getInlineDbState(dbId);
    st.query = target.value;
    const pos = target.selectionStart ?? st.query.length;
    renderInlineDatabase(dbPage, wrap);
    const nextIn = wrap.querySelector<HTMLInputElement>("[data-idb-search]");
    if (nextIn) {
      nextIn.focus();
      nextIn.setSelectionRange(pos, pos);
    }
  });
}

const editor = new Editor(blocksEl, {
  getPages: () => pages,
  openPage: (id) => {
    void openPage(id);
  },
  createSubpage: async (parentId) => {
    const page = await createPage(parentId);
    if (!page) throw new Error("create_page gagal");
    return page;
  },
  openExternal: (url) => {
    openUrl(url).catch(() => toast("Tidak dapat membuka tautan"));
  },
  onChange: () => {
    scheduleBlocksSave();
    updateWordCount();
    renderOutline();
    updateEmptyStarter();
  },
  onError: (message) => toast(message),
  onFindChange: (count, index) => {
    findCountEl.textContent = count > 0 ? `${index + 1}/${count}` : "";
    const none = count === 0;
    findPrevBtn.disabled = none;
    findNextBtn.disabled = none;
    replaceOneBtn.disabled = none;
    replaceAllBtn.disabled = none;
  },
  pickImage: pickImageFile,
  pickFile: pickAttachmentFile,
  saveImageFile,
  saveDroppedFile,
  imageSrc,
  openFile: (stored) => {
    api.openAttachment(stored).catch((e) => toast(typeof e === "string" && e ? e : "Tidak dapat membuka lampiran"));
  },
  copyText,
  onSpeak: (text) => voice.openAndSpeak(text),
  renderInlineDb: (dbPage, box) => renderInlineDatabase(dbPage, box),
});
wireInlineDbEvents(blocksEl);

// ------------------------------------------------------------------ side peek (Notion-style split drawer)

let peekPendingBlocks = false;
let peekPendingTitle = false;
let peekSaveTimer: number | null = null;
let peekSaveChain: Promise<void> = Promise.resolve();
let peekOpeningToken = 0;

function setPeekSaveStatus(status: "saved" | "saving" | "error" | ""): void {
  peekSaveStatusEl.dataset.status = status;
  peekSaveStatusEl.textContent =
    status === "saving" ? "Menyimpan…" : status === "saved" ? "Tersimpan" : status === "error" ? "Gagal" : "";
}

function schedulePeekSave(): void {
  if (!peekPage) return;
  setPeekSaveStatus("saving");
  if (peekSaveTimer !== null) clearTimeout(peekSaveTimer);
  peekSaveTimer = window.setTimeout(() => {
    peekSaveTimer = null;
    void flushPeekSave();
  }, 350);
}

function flushPeekSave(): Promise<void> {
  if (peekSaveTimer !== null) {
    clearTimeout(peekSaveTimer);
    peekSaveTimer = null;
  }
  peekSaveChain = peekSaveChain.then(performPeekSave);
  return peekSaveChain;
}

async function performPeekSave(): Promise<void> {
  while (peekPage && (peekPendingBlocks || peekPendingTitle)) {
    const pageId = peekPage.id;
    const isSpecial = peekPage.kind === "db" || peekPage.kind === "map";
    const saveTitle = peekPendingTitle;
    const saveBlocks = peekPendingBlocks && !isSpecial;
    const title = peekPage.title;
    const blocks = isSpecial ? [] : peekEditor.blocks.map((b) => ({ ...b }));
    peekPendingTitle = false;
    peekPendingBlocks = false;
    setPeekSaveStatus("saving");
    try {
      if (saveTitle) await api.renamePage(pageId, title);
      if (saveBlocks) await api.saveBlocks(pageId, blocks);
      if (!peekPendingBlocks && !peekPendingTitle) {
        setPeekSaveStatus("saved");
        scheduleAutoSync();
      }
    } catch {
      peekPendingTitle = peekPendingTitle || saveTitle;
      peekPendingBlocks = peekPendingBlocks || saveBlocks;
      setPeekSaveStatus("error");
      toast("Gagal menyimpan perubahan Side Peek");
      break;
    }
  }
}

const peekEditor = new Editor(peekBlocksEl, {
  getPages: () => pages,
  openPage: (id) => {
    void openSidePeek(id);
  },
  createSubpage: async (parentId) => {
    const page = await createPage(parentId);
    if (!page) throw new Error("create_page gagal");
    return page;
  },
  openExternal: (url) => {
    openUrl(url).catch(() => toast("Tidak dapat membuka tautan"));
  },
  onChange: () => {
    peekPendingBlocks = true;
    schedulePeekSave();
  },
  onError: (message) => toast(message),
  onFindChange: () => {
    /* side peek uses main find */
  },
  pickImage: pickImageFile,
  pickFile: pickAttachmentFile,
  saveImageFile,
  saveDroppedFile,
  imageSrc,
  openFile: (stored) => {
    api.openAttachment(stored).catch((e) => toast(typeof e === "string" && e ? e : "Tidak dapat membuka lampiran"));
  },
  copyText,
  onSpeak: (text) => voice.openAndSpeak(text),
  renderInlineDb: (dbPage, box) => renderInlineDatabase(dbPage, box),
});
wireInlineDbEvents(peekBlocksEl);

function autoGrowPeekTitle(): void {
  peekTitleEl.style.height = "auto";
  peekTitleEl.style.height = `${peekTitleEl.scrollHeight}px`;
}

let peekAddingProp = false;

function peekSiblingRows(): PageMeta[] {
  const page = peekPage;
  if (!page?.parentId) return [];
  const parent = pages.find((p) => p.id === page.parentId);
  if (!parent || parent.kind !== "db") return [];
  return visibleRows(parent.id);
}

function stepPeekRow(delta: number): void {
  const rows = peekSiblingRows();
  if (rows.length <= 1 || !peekPage) return;
  const idx = rows.findIndex((r) => r.id === peekPage?.id);
  if (idx < 0) return;
  const next = rows[(idx + delta + rows.length) % rows.length];
  if (next) void openSidePeek(next.id);
}

function renderPeekProps(): void {
  const page = peekPage;
  if (!page) {
    peekPropsEl.hidden = true;
    return;
  }
  const parent = page.parentId ? pages.find((p) => p.id === page.parentId) : undefined;
  const isDbRow = parent?.kind === "db";
  if (!isDbRow || !parent) {
    peekPropsEl.hidden = true;
    return;
  }
  const meta = pages.find((p) => p.id === page.id) ?? page;
  const status = rowStatus(meta);
  const priority = rowPriority(meta);
  const due = rowDueDate(meta);
  const note = rowNote(meta);
  const custom = meta.props?.custom ?? {};
  const cols = dbCustomCols(parent);
  const dis = page.locked ? " disabled" : "";
  peekPropsEl.hidden = false;

  const customRowsHtml = cols
    .map((col) => {
      const val = custom[col] ?? "";
      const kind = propTypeOf(col);
      const pillClass = kind === "select" && val.trim() ? ` peek-pill-input tone-${pillTone(val)}` : "";
      return `<div class="peek-prop-row">
        <span class="peek-prop-key" title="${escapeHtml(col)}"><span class="pk-ico">${propIconSvg(col)}</span><span class="pk-lbl">${escapeHtml(col)}</span></span>
        <div class="peek-prop-val">
          <input type="text" class="peek-prop-input${pillClass}" data-peek-custom="${escapeHtml(col)}" value="${escapeHtml(val)}" placeholder="Kosong" maxlength="500" spellcheck="false"${dis} />
        </div>
      </div>`;
    })
    .join("");

  peekPropsEl.innerHTML = `
    ${customRowsHtml}
    <div class="peek-prop-row">
      <span class="peek-prop-key"><span class="pk-ico">${ICONS.propStatus}</span><span class="pk-lbl">Status</span></span>
      <div class="peek-prop-val">
        <span class="db-chip-wrap has-dot status-${status}">
          <span class="st-dot" aria-hidden="true"></span>
          <select class="db-chip" data-peek-prop="status"${dis}>${statusOptionsHtml(status)}</select>
        </span>
      </div>
    </div>
    <div class="peek-prop-row">
      <span class="peek-prop-key"><span class="pk-ico">${ICONS.calendar}</span><span class="pk-lbl">Tanggal target</span></span>
      <div class="peek-prop-val">
        <input type="date" class="db-date-input peek-date" data-peek-prop="dueDate" value="${escapeHtml(due)}"${dis} />
      </div>
    </div>
    <div class="peek-prop-row">
      <span class="peek-prop-key"><span class="pk-ico">${ICONS.propSelect}</span><span class="pk-lbl">Prioritas</span></span>
      <div class="peek-prop-val">
        <span class="db-chip-wrap prio-${priority}">
          <select class="db-chip" data-peek-prop="priority"${dis}>${priorityOptionsHtml(priority)}</select>
        </span>
      </div>
    </div>
    <div class="peek-prop-row">
      <span class="peek-prop-key"><span class="pk-ico">${ICONS.propText}</span><span class="pk-lbl">Catatan</span></span>
      <div class="peek-prop-val">
        <input type="text" class="peek-prop-input" data-peek-prop="note" value="${escapeHtml(note)}" placeholder="Kosong" maxlength="2000" spellcheck="false"${dis} />
      </div>
    </div>
    ${
      page.locked
        ? ""
        : peekAddingProp
          ? `<form class="peek-add-prop-form" data-peek-prop-form>
              <input type="text" name="propName" class="rmap-input" placeholder="Nama properti (mis. Estimasi jam, Level)…" maxlength="60" required />
              <button type="submit" class="rmap-btn primary">Tambah</button>
              <button type="button" class="rmap-btn" data-peek-prop-cancel>Batal</button>
            </form>`
          : `<button type="button" class="peek-add-prop-btn" data-peek-prop-open>${ICONS.plus}<span>Tambah properti</span></button>`
    }
  `;
}

function updatePeekChrome(): void {
  const page = peekPage;
  if (!page) return;
  peekIconEl.textContent = page.icon || "📄";
  peekIconEl.hidden = !page.icon || page.icon === "📄";
  peekFavBtn.innerHTML = page.favorite ? ICONS.starFilled : ICONS.star;
  peekFavBtn.classList.toggle("on", page.favorite);
  peekLockBtn.innerHTML = page.locked ? ICONS.lock : ICONS.unlock;
  peekLockBtn.classList.toggle("on", page.locked);
  peekTitleEl.readOnly = page.locked;
  peekEditor.setReadOnly(page.locked);

  const siblings = peekSiblingRows();
  if (siblings.length > 1) {
    const idx = siblings.findIndex((r) => r.id === page.id);
    peekRowNavEl.hidden = false;
    peekRowPosEl.textContent = idx >= 0 ? `${idx + 1}/${siblings.length}` : "";
  } else {
    peekRowNavEl.hidden = true;
  }
}

async function openSidePeek(id: string): Promise<void> {
  if (!id) return;
  if (current?.id === id && !globalGraphOpen) {
    toast("Halaman ini sudah terbuka di layar utama");
    return;
  }
  const token = ++peekOpeningToken;
  await flushPeekSave();
  try {
    const page = await api.getPage(id);
    if (token !== peekOpeningToken) return;
    if (!page || page.trashed) {
      toast("Halaman tidak tersedia");
      return;
    }
    if (page.kind === "db" || page.kind === "map") {
      void openPage(page.id);
      return;
    }
    const wasHidden = sidePeekEl.hidden;
    peekPage = page;
    sidePeekEl.hidden = false;
    app.classList.add("has-peek");
    if (wasHidden) {
      sidePeekEl.classList.remove("peek-entering");
      void sidePeekEl.offsetWidth;
      sidePeekEl.classList.add("peek-entering");
    } else {
      const inner = sidePeekEl.querySelector<HTMLElement>(".peek-inner");
      if (inner) {
        inner.classList.remove("peek-swap");
        void inner.offsetWidth;
        inner.classList.add("peek-swap");
      }
    }
    peekTitleEl.value = page.title;
    autoGrowPeekTitle();
    peekEditor.setReadOnly(page.locked);
    peekEditor.load(page);
    updatePeekChrome();
    renderPeekProps();
    void loadPeekComments(page.id);
    setPeekSaveStatus("saved");
    peekScrollEl.scrollTop = 0;
    if (current?.kind === "db" && pageTab === "content") renderDbView();
    else refreshAllInlineDbs();
  } catch {
    toast("Gagal membuka Side Peek");
  }
}

async function closeSidePeek(): Promise<void> {
  if (!peekPage && sidePeekEl.hidden) return;
  await flushPeekSave();
  peekPage = null;
  peekEditor.clear();
  sidePeekEl.hidden = true;
  app.classList.remove("has-peek");
  setPeekSaveStatus("");
  if (current?.kind === "db" && pageTab === "content") renderDbView();
  else refreshAllInlineDbs();
}

peekCloseBtn.addEventListener("click", () => void closeSidePeek());
peekPrevBtn.addEventListener("click", () => stepPeekRow(-1));
peekNextBtn.addEventListener("click", () => stepPeekRow(1));
peekCopyLinkBtn.addEventListener("click", () => {
  if (!peekPage) return;
  const title = peekPage.title.trim() || "Tanpa judul";
  void copyText(`ennoia://page/${peekPage.id} (${title})`).then((ok) => {
    if (ok) toast("Tautan halaman disalin");
  });
});
peekExpandBtn.addEventListener("click", () => {
  const id = peekPage?.id;
  if (!id) return;
  void (async () => {
    await closeSidePeek();
    await openPage(id);
  })();
});

peekFavBtn.addEventListener("click", () => {
  if (!peekPage) return;
  void (async () => {
    const id = peekPage.id;
    await toggleFavorite(id);
    const meta = pages.find((p) => p.id === id);
    if (peekPage?.id === id && meta) {
      peekPage.favorite = meta.favorite;
      updatePeekChrome();
    }
  })();
});

peekLockBtn.addEventListener("click", () => {
  const page = peekPage;
  if (!page) return;
  void (async () => {
    const next = !page.locked;
    await flushPeekSave();
    try {
      await api.setPageLocked(page.id, next);
      page.locked = next;
      const meta = pages.find((p) => p.id === page.id);
      if (meta) meta.locked = next;
      if (peekPage?.id === page.id) {
        updatePeekChrome();
        renderPeekProps();
      }
      toast(next ? "Halaman dikunci" : "Kunci halaman dibuka");
    } catch {
      toast("Gagal mengubah kunci halaman");
    }
  })();
});

peekTrashBtn.addEventListener("click", () => {
  const id = peekPage?.id;
  if (!id) return;
  void (async () => {
    await closeSidePeek();
    await trashPage(id);
  })();
});

peekTitleEl.addEventListener("input", () => {
  if (!peekPage || peekPage.locked) return;
  const title = peekTitleEl.value.replace(/\r?\n/g, " ");
  if (title !== peekTitleEl.value) peekTitleEl.value = title;
  autoGrowPeekTitle();
  peekPage.title = title;
  const meta = pages.find((p) => p.id === peekPage?.id);
  if (meta) meta.title = title;
  peekPendingTitle = true;
  schedulePeekSave();
  renderSidebar();
  if (current?.kind === "db" && pageTab === "content") renderDbView();
  else if (current?.kind === "map" || (current && pageTab === "graph")) void pageMapView?.reloadPagesOnly();
  else if (globalGraphOpen) void globalMapView?.reloadPagesOnly();
  else refreshAllInlineDbs();
});

peekTitleEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    peekEditor.focusFirst();
  } else if (e.key === "Escape") {
    peekTitleEl.blur();
  }
});

peekPropsEl.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  if (target.closest("[data-peek-prop-open]")) {
    peekAddingProp = true;
    renderPeekProps();
    peekPropsEl.querySelector<HTMLInputElement>('input[name="propName"]')?.focus();
    return;
  }
  if (target.closest("[data-peek-prop-cancel]")) {
    peekAddingProp = false;
    renderPeekProps();
  }
});

peekPropsEl.addEventListener("submit", (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>("[data-peek-prop-form]");
  if (!form || !peekPage?.parentId) return;
  e.preventDefault();
  const fd = new FormData(form);
  const name = String(fd.get("propName") ?? "").trim();
  peekAddingProp = false;
  if (!name) {
    renderPeekProps();
    return;
  }
  void addDbCustomColumn(peekPage.parentId, name).then(() => {
    renderPeekProps();
    peekPropsEl.querySelector<HTMLInputElement>(`[data-peek-custom="${CSS.escape(name)}"]`)?.focus();
  });
});

peekPropsEl.addEventListener("change", (e) => {
  const page = peekPage;
  if (!page || page.locked) return;
  const target = e.target as HTMLInputElement | HTMLSelectElement;
  const meta = pages.find((p) => p.id === page.id);
  if (!meta) return;
  const base = rowPropsFull(meta);
  let next: RowProps | null = null;
  if (target.dataset.peekCustom) {
    const col = target.dataset.peekCustom;
    const nextCustom = { ...(base.custom ?? {}) };
    const val = target.value.trim().slice(0, 500);
    if (val) nextCustom[col] = val;
    else delete nextCustom[col];
    next = { ...base, custom: nextCustom };
  } else if (target.dataset.peekProp) {
    const field = target.dataset.peekProp;
    next =
      field === "status"
        ? { ...base, status: normalizeStatus(target.value) }
        : field === "priority"
          ? { ...base, priority: normalizePriority(target.value) }
          : field === "dueDate"
            ? { ...base, dueDate: target.value.trim() }
            : { ...base, note: target.value.trim().slice(0, 2000) };
  }
  if (!next) return;
  const payload = next;
  void (async () => {
    try {
      const ok = await api.setRowProps(
        meta.id,
        payload.status,
        payload.priority,
        payload.note,
        payload.dueDate ?? "",
        payload.custom ?? {},
      );
      if (!ok) return;
      meta.props = payload;
      page.props = payload;
      meta.updatedAt = Date.now();
      renderPeekProps();
      if (current?.kind === "db" && pageTab === "content") renderDbView();
      else if (current?.kind === "map" || (current && pageTab === "graph")) void pageMapView?.reloadPagesOnly();
      else if (globalGraphOpen) void globalMapView?.reloadPagesOnly();
      else refreshAllInlineDbs();
    } catch {
      toast("Gagal memperbarui properti");
    }
  })();
});

peekTailEl.addEventListener("click", () => {
  if (peekPage && !peekPage.locked) peekEditor.addParagraphAtEnd();
});

// Resizable Side Peek (Notion Overlay Drawer inside #main) & Sidebar edge drags
const mainEl = $("#main");
const savedPeekW = Number(localStorage.getItem("ennoia.peekWidth") || 0);
if (savedPeekW >= 320 && savedPeekW <= 1600) sidePeekEl.style.width = `${savedPeekW}px`;
const savedSideW = Number(localStorage.getItem("ennoia.sideWidth") || 0);
if (savedSideW >= 200 && savedSideW <= 420) sidebar.style.width = `${savedSideW}px`;

let peekResizing = false;
let sideResizing = false;
peekResizeEl.addEventListener("mousedown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  peekResizing = true;
  sidePeekEl.classList.add("resizing");
  document.body.style.cursor = "col-resize";
  document.body.style.userSelect = "none";
});
peekResizeEl.addEventListener("dblclick", (e) => {
  e.preventDefault();
  const mainW = mainEl.getBoundingClientRect().width || window.innerWidth;
  const curW = sidePeekEl.getBoundingClientRect().width;
  const nextW = curW > mainW * 0.56 ? Math.round(mainW * 0.44) : Math.round(mainW * 0.66);
  sidePeekEl.style.width = `${Math.max(340, nextW)}px`;
  localStorage.setItem("ennoia.peekWidth", String(Math.max(340, nextW)));
});
sidebarResizeEl.addEventListener("mousedown", (e) => {
  e.preventDefault();
  sideResizing = true;
  sidebar.classList.add("resizing");
  document.body.style.cursor = "col-resize";
  document.body.style.userSelect = "none";
});
window.addEventListener("mousemove", (e) => {
  if (peekResizing) {
    const rect = mainEl.getBoundingClientRect();
    const maxW = Math.max(420, Math.floor(rect.width * 0.9));
    const width = Math.round(Math.max(320, Math.min(maxW, rect.right - e.clientX)));
    sidePeekEl.style.width = `${width}px`;
  } else if (sideResizing) {
    const width = Math.round(Math.max(200, Math.min(420, e.clientX)));
    sidebar.style.width = `${width}px`;
  }
});
window.addEventListener("mouseup", () => {
  if (peekResizing) {
    peekResizing = false;
    sidePeekEl.classList.remove("resizing");
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    const w = parseInt(sidePeekEl.style.width, 10);
    if (w >= 320) localStorage.setItem("ennoia.peekWidth", String(w));
  }
  if (sideResizing) {
    sideResizing = false;
    sidebar.classList.remove("resizing");
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    const w = parseInt(sidebar.style.width, 10);
    if (w >= 200) localStorage.setItem("ennoia.sideWidth", String(w));
  }
});

// Shortcuts modal
function toggleShortcutsModal(force?: boolean): void {
  const show = force !== undefined ? force : shortcutsModalEl.hidden;
  shortcutsModalEl.hidden = !show;
}
$("#shortcuts-close").addEventListener("click", () => toggleShortcutsModal(false));
shortcutsModalEl.addEventListener("click", (e) => {
  if (e.target === shortcutsModalEl) toggleShortcutsModal(false);
});

// ------------------------------------------------------------------ Page Style (Aa) & Automatic Outline

interface PageStylePrefs {
  font: "sans" | "serif" | "mono";
  smallText: boolean;
  fullWidth: boolean;
  showOutline: boolean;
}

function loadPageStyle(): PageStylePrefs {
  try {
    const rawStr = localStorage.getItem(PAGE_STYLE_KEY);
    const raw = rawStr ? (JSON.parse(rawStr) as Partial<PageStylePrefs>) : {};
    const defaultOutline = window.innerWidth >= 1120;
    return {
      font: raw.font === "serif" || raw.font === "mono" ? raw.font : "sans",
      smallText: Boolean(raw.smallText),
      fullWidth: Boolean(raw.fullWidth),
      showOutline: typeof raw.showOutline === "boolean" ? raw.showOutline : defaultOutline,
    };
  } catch {
    return { font: "sans", smallText: false, fullWidth: false, showOutline: window.innerWidth >= 1120 };
  }
}

let pageStyle: PageStylePrefs = loadPageStyle();

function applyPageStyle(): void {
  pageInner.dataset.font = pageStyle.font;
  pageInner.classList.toggle("small-text", pageStyle.smallText);
  pageInner.classList.toggle("full-width", pageStyle.fullWidth);
  for (const btn of Array.from(stylePanelEl.querySelectorAll<HTMLButtonElement>("[data-pfont]"))) {
    btn.classList.toggle("active", btn.dataset.pfont === pageStyle.font);
  }
  styleSmallTextEl.checked = pageStyle.smallText;
  styleFullWidthEl.checked = pageStyle.fullWidth;
  styleOutlineEl.checked = pageStyle.showOutline;
  widthToggleBtn.classList.toggle("on", pageStyle.fullWidth);
  widthToggleBtn.setAttribute("aria-pressed", String(pageStyle.fullWidth));
  widthToggleBtn.title = pageStyle.fullWidth
    ? "Lebar penuh aktif — klik untuk lebar standar"
    : "Lebar standar — klik untuk lebar penuh (100%)";
  renderOutline();
}

widthToggleBtn.addEventListener("click", () => {
  pageStyle.fullWidth = !pageStyle.fullWidth;
  savePageStyle();
  toast(pageStyle.fullWidth ? "Lebar halaman: Penuh (100%)" : "Lebar halaman: Standar");
});

function savePageStyle(): void {
  localStorage.setItem(PAGE_STYLE_KEY, JSON.stringify(pageStyle));
  applyPageStyle();
}

function closeStylePanel(): void {
  stylePanelOpen = false;
  stylePanelEl.hidden = true;
  styleBtn.classList.remove("on");
  styleBtn.setAttribute("aria-expanded", "false");
}

styleBtn.addEventListener("click", () => {
  if (stylePanelOpen) {
    closeStylePanel();
    return;
  }
  if (historyOpen) closeHistory();
  if (relPanelOpen) closeRelPanel();
  stylePanelOpen = true;
  stylePanelEl.hidden = false;
  styleBtn.classList.add("on");
  styleBtn.setAttribute("aria-expanded", "true");
});
$("#style-close").addEventListener("click", closeStylePanel);
stylePanelEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-pfont]");
  const f = btn?.dataset.pfont;
  if (f === "sans" || f === "serif" || f === "mono") {
    pageStyle.font = f;
    savePageStyle();
  }
});
styleSmallTextEl.addEventListener("change", () => {
  pageStyle.smallText = styleSmallTextEl.checked;
  savePageStyle();
});
styleFullWidthEl.addEventListener("change", () => {
  pageStyle.fullWidth = styleFullWidthEl.checked;
  savePageStyle();
});
styleOutlineEl.addEventListener("change", () => {
  pageStyle.showOutline = styleOutlineEl.checked;
  savePageStyle();
});

let outlineBacklinkReq = 0;

function renderOutline(): void {
  const isDoc = Boolean(
    current && current.kind !== "db" && current.kind !== "map" && pageTab === "content" && !globalGraphOpen && !libraryOpen,
  );
  if (!isDoc || !pageStyle.showOutline || window.innerWidth < 1120) {
    outlineBoxEl.hidden = true;
    pageScroll.classList.remove("has-right-rail");
    return;
  }
  const pageId = current!.id;
  const items = extractOutline(editor.blocks);
  outlineBoxEl.hidden = false;
  pageScroll.classList.add("has-right-rail");
  const outlineHtml =
    `<div class="outline-head">Outline</div>` +
    (items.length === 0
      ? `<div class="outline-empty">Tambah Judul (H1–H3) untuk daftar isi otomatis.</div>`
      : items
          .map(
            (h) =>
              `<button type="button" class="outline-item lv-${h.level}" data-outline-id="${escapeHtml(h.id)}" title="${escapeHtml(h.text)}">${escapeHtml(h.text)}</button>`,
          )
          .join(""));
  outlineBoxEl.innerHTML = `${outlineHtml}<div class="outline-divider"></div><div class="outline-head">Backlinks</div><div id="outline-backlinks" class="outline-empty">Memuat…</div>`;

  const token = ++outlineBacklinkReq;
  void api
    .listPageRelations(pageId)
    .then((rel) => {
      if (token !== outlineBacklinkReq || current?.id !== pageId) return;
      const box = outlineBoxEl.querySelector<HTMLElement>("#outline-backlinks");
      if (!box) return;
      const linkedIds = new Set<string>();
      for (const r of rel.relations) {
        if (r.sourceKind === "page" && r.sourceId !== pageId) linkedIds.add(r.sourceId);
        if (r.targetKind === "page" && r.targetId !== pageId) linkedIds.add(r.targetId);
      }
      for (const a of rel.autoLinks) {
        if (a.sourceId !== pageId) linkedIds.add(a.sourceId);
        if (a.targetId !== pageId) linkedIds.add(a.targetId);
      }
      const linkedPages = Array.from(linkedIds)
        .map((id) => pages.find((p) => p.id === id && isPageVisible(pages, p)))
        .filter((p): p is PageMeta => Boolean(p))
        .slice(0, 10);
      if (linkedPages.length === 0) {
        box.className = "outline-empty";
        box.textContent = "Belum ada tautan balik.";
        return;
      }
      box.className = "";
      box.innerHTML = linkedPages
        .map(
          (p) =>
            `<button type="button" class="backlink-item" data-backlink-id="${escapeHtml(p.id)}" title="${escapeHtml(p.title || "Tanpa judul")}"><span>${escapeHtml(p.icon || "📄")}</span><span>${escapeHtml(p.title.trim() || "Tanpa judul")}</span></button>`,
        )
        .join("");
    })
    .catch(() => {
      const box = outlineBoxEl.querySelector<HTMLElement>("#outline-backlinks");
      if (box) box.textContent = "Belum ada tautan balik.";
    });
}

outlineBoxEl.addEventListener("click", (e) => {
  const bl = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-backlink-id]");
  if (bl?.dataset.backlinkId) {
    void openPage(bl.dataset.backlinkId);
    return;
  }
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-outline-id]");
  const id = btn?.dataset.outlineId;
  if (!id) return;
  const blockEl = blocksEl.querySelector<HTMLElement>(`.block[data-id="${CSS.escape(id)}"]`);
  blockEl?.scrollIntoView({ behavior: "smooth", block: "center" });
});

// ------------------------------------------------------------------ Library View (Notion Recents/Favorites/All)

function pageSourceLabel(page: PageMeta, byId: Map<string, PageMeta>): string {
  if (page.parentId) {
    const parent = byId.get(page.parentId);
    if (parent) return `${parent.icon || "📄"} ${parent.title.trim() || "Tanpa judul"}`;
  }
  const secId = effectiveSectionId(page);
  const sec = sections.find((s) => s.id === secId);
  return sec ? `🔒 ${sec.name}` : "🔒 Pribadi";
}

function pageKindBadge(page: PageMeta, byId: Map<string, PageMeta>): string {
  if (page.kind === "db") return "Database";
  if (page.kind === "map") return "Peta";
  if (page.parentId && byId.get(page.parentId)?.kind === "db") return "Baris DB";
  return "Halaman";
}

function renderLibrary(): void {
  if (!libraryOpen) return;
  for (const btn of Array.from(libTabsEl.querySelectorAll<HTMLButtonElement>("[data-lib-tab]"))) {
    btn.classList.toggle("active", btn.dataset.libTab === libraryTab);
  }
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const byId = new Map(visible.map((p) => [p.id, p]));
  const q = libraryQuery.trim().toLowerCase();

  let list = visible.filter((p) => {
    if (libraryTab === "favorites" && !p.favorite) return false;
    if (libraryTab === "databases" && p.kind !== "db") return false;
    if (libraryTab === "maps" && p.kind !== "map") return false;
    if (q) {
      const title = (p.title.trim() || "Tanpa judul").toLowerCase();
      const src = pageSourceLabel(p, byId).toLowerCase();
      return title.includes(q) || src.includes(q);
    }
    return true;
  });

  list = [...list].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  wordCountEl.textContent = `${list.length} halaman`;

  libRowsEl.innerHTML = list
    .map(
      (p) => `<tr class="lib-row" data-lib-open="${p.id}">
        <td>
          <div class="lib-name-cell">
            <span class="lib-icon">${escapeHtml(p.icon || "📄")}</span>
            <span class="lib-name">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
            ${p.favorite ? `<span class="lib-fav-star" title="Favorit">★</span>` : ""}
          </div>
        </td>
        <td class="lib-src">${escapeHtml(pageSourceLabel(p, byId))}</td>
        <td><span class="lib-kind-pill">${escapeHtml(pageKindBadge(p, byId))}</span></td>
        <td class="lib-when">${escapeHtml(formatRelativeTimeId(p.updatedAt))}</td>
        <td>
          <div class="db-actions">
            <button type="button" class="db-row-btn" data-lib-peek="${p.id}" title="Buka di Side Peek">◧</button>
            <button type="button" class="db-row-btn" data-lib-open="${p.id}" title="Buka halaman">↗</button>
          </div>
        </td>
      </tr>`,
    )
    .join("");
  libEmptyEl.hidden = list.length > 0;
  libEmptyEl.textContent = q
    ? "Tidak ada halaman yang cocok dengan filter."
    : "Belum ada halaman di kategori ini.";
}

async function openLibrary(opts: { fromHistory?: boolean } = {}): Promise<void> {
  await flushSave();
  await pageMapView?.flushPlacements();
  await globalMapView?.flushPlacements();
  globalGraphOpen = false;
  globalMapView?.setActive(false);
  globalMapWrap.hidden = true;
  homeOpen = false;
  homeViewEl.hidden = true;
  libraryOpen = true;
  current = null;
  editor.clear();
  pageMapView?.setActive(false);
  pageScroll.hidden = true;
  emptyState.hidden = true;
  libraryViewEl.hidden = false;
  if (!findPanel.hidden) closeFind();
  if (historyOpen) closeHistory();
  if (relPanelOpen) closeRelPanel();
  if (stylePanelOpen) closeStylePanel();
  if (pageMoreOpen) closePageMoreMenu();
  closeEmojiPicker();
  closePageCtx();
  setPageChrome(false);
  wordCountEl.hidden = false;
  saveStatusEl.textContent = "";
  saveStatusEl.dataset.status = "";
  breadcrumbs.innerHTML = `<span class="crumb current">${ICONS.library} <span>Library</span></span>`;
  ensureTab(NAV_LIBRARY);
  renderLibrary();
  renderSidebar();
  renderTabBar();
  chat.refreshContext();
  if (!opts.fromHistory) pushHistory(NAV_LIBRARY);
  updateNavButtons();
}

// ------------------------------------------------------------------ Notion Home View, Tabs, Page More Menu & Empty Starter

function greetingId(): string {
  const h = new Date().getHours();
  const base =
    h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 18 ? "Selamat sore" : "Selamat malam";
  const name = localProfile.name.trim();
  return name ? `${base}, ${name}` : base;
}

function renderHome(): void {
  if (!homeOpen) return;
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const byId = new Map(visible.map((p) => [p.id, p]));
  const recents = [...visible].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)).slice(0, 8);
  const projectScopes = listProjectScopes(pages).filter((s) => s.depth === 0 || s.page.kind === "map").slice(0, 6);
  const activeTasks = visible
    .filter((p) => p.parentId && byId.get(p.parentId)?.kind === "db" && rowStatus(p) !== "selesai")
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, 8);

  wordCountEl.textContent = `${visible.length} halaman`;
  homeViewEl.innerHTML = `
    <div class="home-inner">
      <div class="home-greet">
        <h1>${escapeHtml(greetingId())}</h1>
        <p>Ruang kerja lokal & peta kesinambungan Ennoia Anda.</p>
      </div>
      <section class="home-sec">
        <div class="home-sec-head"><span>🕒 Baru saja dikunjungi</span></div>
        <div class="home-card-grid">
          ${
            recents.length === 0
              ? `<div class="side-empty">Belum ada halaman.</div>`
              : recents
                  .map(
                    (p) => `<button type="button" class="home-card" data-home-open="${p.id}">
                      <span class="hc-icon">${escapeHtml(p.icon || "📄")}</span>
                      <span class="hc-title">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
                      <span class="hc-meta">${escapeHtml(formatRelativeTimeId(p.updatedAt))}</span>
                    </button>`,
                  )
                  .join("")
          }
        </div>
      </section>
      <section class="home-sec">
        <div class="home-sec-head">
          <span>🕸️ Graph & Peta Project</span>
          <button type="button" class="rmap-mini-btn" data-home-new-map>＋ Peta baru</button>
        </div>
        <div class="home-card-grid">
          ${projectScopes
            .map(
              (s) => `<div class="home-proj-card">
                <div class="hp-top">
                  <span class="hc-icon">${escapeHtml(s.page.icon || "📁")}</span>
                  <span class="hc-title">${escapeHtml(s.page.title.trim() || "Tanpa judul")}</span>
                </div>
                <div class="hp-sub">${s.page.kind === "map" ? "Peta Relasi" : `${s.childCount} sub-halaman`}</div>
                <div class="hp-actions">
                  <button type="button" class="rmap-mini-btn" data-home-graph="${s.page.id}">🕸️ Graph</button>
                  <button type="button" class="rmap-mini-btn" data-home-open="${s.page.id}">Buka ↗</button>
                </div>
              </div>`,
            )
            .join("")}
        </div>
      </section>
      ${
        activeTasks.length > 0
          ? `<section class="home-sec">
              <div class="home-sec-head"><span>✅ Tugas aktif dari Database</span></div>
              <div class="home-task-list">
                ${activeTasks
                  .map((t) => {
                    const st = rowStatus(t);
                    const due = formatDueDateShort(rowDueDate(t));
                    const parent = t.parentId ? byId.get(t.parentId) : undefined;
                    return `<button type="button" class="home-task-row" data-home-peek="${t.id}">
                      <span class="ht-icon">${escapeHtml(t.icon || "📄")}</span>
                      <span class="ht-title">${escapeHtml(t.title.trim() || "Tanpa judul")}</span>
                      <span class="ht-src">${escapeHtml(parent?.title.trim() || "Database")}</span>
                      ${due ? `<span class="kb-due">📅 ${escapeHtml(due)}</span>` : ""}
                      <span class="db-chip-wrap status-${st} kb-badge">${escapeHtml(statusLabel(st))}</span>
                    </button>`;
                  })
                  .join("")}
              </div>
            </section>`
          : ""
      }
    </div>
  `;
}

async function openHome(opts: { fromHistory?: boolean } = {}): Promise<void> {
  await flushSave();
  await pageMapView?.flushPlacements();
  await globalMapView?.flushPlacements();
  globalGraphOpen = false;
  globalMapView?.setActive(false);
  globalMapWrap.hidden = true;
  libraryOpen = false;
  libraryViewEl.hidden = true;
  homeOpen = true;
  current = null;
  editor.clear();
  pageMapView?.setActive(false);
  pageScroll.hidden = true;
  emptyState.hidden = true;
  homeViewEl.hidden = false;
  if (!findPanel.hidden) closeFind();
  if (historyOpen) closeHistory();
  if (relPanelOpen) closeRelPanel();
  if (stylePanelOpen) closeStylePanel();
  if (pageMoreOpen) closePageMoreMenu();
  closeEmojiPicker();
  closePageCtx();
  setPageChrome(false);
  wordCountEl.hidden = false;
  saveStatusEl.textContent = "";
  saveStatusEl.dataset.status = "";
  breadcrumbs.innerHTML = `<span class="crumb current">${ICONS.home} <span>Home</span></span>`;
  ensureTab(NAV_HOME);
  renderHome();
  renderSidebar();
  renderTabBar();
  chat.refreshContext();
  if (!opts.fromHistory) pushHistory(NAV_HOME);
  updateNavButtons();
}

homeBtn.addEventListener("click", () => {
  if (!homeOpen) void openHome();
});
homeViewEl.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  if (target.closest("[data-home-new-map]")) {
    void createMapPage(null);
    return;
  }
  const graphBtn = target.closest<HTMLElement>("[data-home-graph]");
  if (graphBtn?.dataset.homeGraph) {
    void openGlobalGraph({ projectId: graphBtn.dataset.homeGraph });
    return;
  }
  const peekEl = target.closest<HTMLElement>("[data-home-peek]");
  if (peekEl?.dataset.homePeek) {
    void openSidePeek(peekEl.dataset.homePeek);
    return;
  }
  const openEl = target.closest<HTMLElement>("[data-home-open]");
  if (openEl?.dataset.homeOpen) {
    void openPage(openEl.dataset.homeOpen);
  }
});

// Top Tab Bar (exact Notion desktop tabs)
function currentTabKey(): string | null {
  if (homeOpen) return NAV_HOME;
  if (libraryOpen) return NAV_LIBRARY;
  if (globalGraphOpen) return NAV_GLOBAL_GRAPH;
  return current?.id ?? null;
}

function ensureTab(key: string): void {
  if (!key) return;
  if (!openTabs.includes(key)) {
    openTabs.push(key);
    if (openTabs.length > 9) openTabs.shift();
  }
}

function renderTabBar(): void {
  const activeKey = currentTabKey();
  // Prune trashed/deleted page tabs
  openTabs = openTabs.filter((k) => {
    if (k === NAV_HOME || k === NAV_LIBRARY || k === NAV_GLOBAL_GRAPH) return true;
    const meta = pages.find((p) => p.id === k);
    return Boolean(meta && isPageVisible(pages, meta));
  });
  if (activeKey && !openTabs.includes(activeKey)) openTabs.push(activeKey);

  tabsStripEl.innerHTML = openTabs
    .map((key) => {
      const active = key === activeKey;
      let iconHtml = "📄";
      let label = "Tanpa judul";
      if (key === NAV_HOME) {
        iconHtml = ICONS.home;
        label = "Home";
      } else if (key === NAV_LIBRARY) {
        iconHtml = ICONS.library;
        label = "Library";
      } else if (key === NAV_GLOBAL_GRAPH) {
        iconHtml = ICONS.graph;
        const sc = pages.find((p) => p.id === activeProjectScopeId);
        label = sc ? `Graph: ${sc.title.trim() || "Project"}` : "Graph & Peta";
      } else {
        const meta = pages.find((p) => p.id === key);
        iconHtml = escapeHtml(meta?.icon || "📄");
        label = meta?.title.trim() || "Tanpa judul";
      }
      return `<div class="ntab${active ? " active" : ""}" data-tab-key="${escapeHtml(key)}" role="tab" aria-selected="${active}" title="${escapeHtml(label)}">
        <span class="ntab-ico">${iconHtml}</span>
        <span class="ntab-title">${escapeHtml(label)}</span>
        ${openTabs.length > 1 ? `<button type="button" class="ntab-close" data-tab-close="${escapeHtml(key)}" title="Tutup tab" aria-label="Tutup tab">${ICONS.close}</button>` : ""}
      </div>`;
    })
    .join("");
}

function activateTabKey(key: string): void {
  if (key === NAV_HOME) void openHome();
  else if (key === NAV_LIBRARY) void openLibrary();
  else if (key === NAV_GLOBAL_GRAPH) void openGlobalGraph();
  else void openPage(key);
}

tabsStripEl.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const closeBtn = target.closest<HTMLElement>("[data-tab-close]");
  if (closeBtn?.dataset.tabClose) {
    e.stopPropagation();
    const key = closeBtn.dataset.tabClose;
    const idx = openTabs.indexOf(key);
    if (idx < 0) return;
    openTabs.splice(idx, 1);
    if (key === currentTabKey()) {
      const next = openTabs[Math.min(idx, openTabs.length - 1)] ?? openTabs[0];
      if (next) activateTabKey(next);
      else void openHome();
    } else {
      renderTabBar();
    }
    return;
  }
  const tabEl = target.closest<HTMLElement>("[data-tab-key]");
  if (tabEl?.dataset.tabKey) {
    activateTabKey(tabEl.dataset.tabKey);
  }
});

tabNewBtn.addEventListener("click", () => void newPageAndOpen());

// Notion Page Action Menu (⋯ on topbar right)
function closePageMoreMenu(): void {
  pageMoreOpen = false;
  pageMoreMenuEl.hidden = true;
  pageMoreBtn.setAttribute("aria-expanded", "false");
}

function renderPageMoreList(query: string): void {
  const page = current;
  if (!page) return;
  const q = query.trim().toLowerCase();
  const isDoc = page.kind !== "db" && page.kind !== "map" && pageTab === "content";
  const items: Array<{ id: string; icon: string; label: string; kbd?: string; toggle?: boolean; danger?: boolean; sepBefore?: boolean }> = [
    { id: "copy-link", icon: ICONS.link, label: "Salin tautan halaman", kbd: "Ctrl+L" },
    { id: "copy-md", icon: ICONS.copy, label: "Salin isi halaman" },
    { id: "duplicate", icon: ICONS.duplicate, label: "Duplikat", kbd: "Ctrl+D" },
    { id: "move-to", icon: "↪", label: "Pindahkan ke…", kbd: "Ctrl+Shift+P" },
    ...(isDoc ? [{ id: "find", icon: ICONS.search, label: "Cari & ganti di halaman", kbd: "Ctrl+F" }] : []),
    ...(isDoc ? [{ id: "history", icon: ICONS.history, label: "Riwayat versi" }] : []),
    ...(isDoc ? [{ id: "style", icon: `<span class="nm-aa">Aa</span>`, label: "Tampilan & tata letak ›", sepBefore: true }] : []),
    { id: "ai", icon: ICONS.sparkle, label: "Tanya Ennoia AI ›", sepBefore: !isDoc },
    { id: "comments", icon: "💬", label: "Diskusi & komentar" },
    { id: "cover", icon: ICONS.image, label: page.cover ? "Ganti sampul halaman" : "Tambah sampul halaman" },
    { id: "lock", icon: page.locked ? ICONS.lock : ICONS.unlock, label: "Kunci halaman", toggle: page.locked, sepBefore: true },
    { id: "export", icon: ICONS.exportDoc, label: "Ekspor ke Markdown (.md)" },
    { id: "export-html", icon: "🌐", label: "Publikasikan ke HTML (.html)" },
    { id: "print-pdf", icon: "🖨️", label: "Cetak / Simpan PDF" },
    { id: "trash", icon: ICONS.trash, label: "Pindahkan ke sampah", danger: true },
  ].filter((it) => !q || it.label.toLowerCase().includes(q));

  nmListEl.innerHTML =
    items.length === 0
      ? `<div class="side-empty">Tidak ada aksi yang cocok.</div>`
      : items
          .map(
            (it) => `${it.sepBefore && !q ? `<div class="menu-sep"></div>` : ""}
              <button type="button" class="nm-item${it.danger ? " danger" : ""}" data-nm-act="${it.id}">
                <span class="nm-ico">${it.icon}</span>
                <span class="nm-label">${escapeHtml(it.label)}</span>
                ${it.kbd ? `<span class="nm-kbd">${escapeHtml(it.kbd)}</span>` : ""}
                ${it.toggle !== undefined ? `<span class="nm-switch${it.toggle ? " on" : ""}" aria-hidden="true"></span>` : ""}
              </button>`,
          )
          .join("");
  nmFootEl.innerHTML = `Terakhir diubah · ${escapeHtml(formatRelativeTimeId(page.updatedAt) || "Baru saja")}`;
}

function openPageMoreMenu(): void {
  if (!current) return;
  if (pageMoreOpen) {
    closePageMoreMenu();
    return;
  }
  if (stylePanelOpen) closeStylePanel();
  if (historyOpen) closeHistory();
  if (relPanelOpen) closeRelPanel();
  pageMoreOpen = true;
  pageMoreMenuEl.hidden = false;
  pageMoreBtn.setAttribute("aria-expanded", "true");
  nmSearchEl.value = "";
  renderPageMoreList("");
  const rect = pageMoreBtn.getBoundingClientRect();
  const w = pageMoreMenuEl.offsetWidth || 268;
  pageMoreMenuEl.style.left = `${Math.max(8, Math.min(rect.right - w, window.innerWidth - w - 8))}px`;
  pageMoreMenuEl.style.top = `${rect.bottom + 6}px`;
  nmSearchEl.focus();
}

pageMoreBtn.addEventListener("click", openPageMoreMenu);
nmSearchEl.addEventListener("input", () => renderPageMoreList(nmSearchEl.value));
nmListEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-nm-act]");
  const act = btn?.dataset.nmAct;
  if (!act || !current) return;
  if (act === "lock") {
    lockToggle.click();
    window.setTimeout(() => {
      if (pageMoreOpen) renderPageMoreList(nmSearchEl.value);
    }, 80);
    return;
  }
  closePageMoreMenu();
  if (act === "copy-link") {
    void copyText(`ennoia://page/${current.id}`).then((ok) => {
      if (ok) toast("Tautan halaman disalin");
    });
  } else if (act === "copy-md") {
    const page = current;
    const text =
      page.kind === "db"
        ? databaseToMarkdown(page.title, visibleRows(page.id).map(dbRowData))
        : blocksToMarkdown(page.title, editor.blocks, pages);
    void copyText(text).then((ok) => {
      if (ok) toast("Isi halaman disalin (Markdown)");
    });
  } else if (act === "duplicate") void duplicatePage(current.id);
  else if (act === "move-to") openMoveModal();
  else if (act === "find") openFind();
  else if (act === "history") toggleHistory();
  else if (act === "style") styleBtn.click();
  else if (act === "ai") aiToggle.click();
  else if (act === "comments") {
    pageCommentsOpen = true;
    renderCommentsBox(pageCommentsEl, current.id, currentComments, false);
    pageCommentsEl.querySelector<HTMLInputElement>(".cmt-input")?.focus();
  } else if (act === "cover") void pickCover();
  else if (act === "export") void exportCurrentMarkdown();
  else if (act === "export-html") void exportCurrentHtml();
  else if (act === "print-pdf") window.print();
  else if (act === "trash") void trashPage(current.id);
});

// ------------------------------------------------------------------ Share / Publish, Comments, Move To, Template Gallery

function closeSharePopover(): void {
  sharePopOpen = false;
  sharePopoverEl.hidden = true;
  shareBtn.setAttribute("aria-expanded", "false");
}

function toggleSharePopover(): void {
  if (!current) return;
  if (sharePopOpen) {
    closeSharePopover();
    return;
  }
  if (pageMoreOpen) closePageMoreMenu();
  if (stylePanelOpen) closeStylePanel();
  if (historyOpen) closeHistory();
  if (relPanelOpen) closeRelPanel();
  sharePopOpen = true;
  sharePopoverEl.hidden = false;
  shareBtn.setAttribute("aria-expanded", "true");
  const rect = shareBtn.getBoundingClientRect();
  const w = sharePopoverEl.offsetWidth || 340;
  sharePopoverEl.style.left = `${Math.max(8, Math.min(rect.right - w, window.innerWidth - w - 8))}px`;
  sharePopoverEl.style.top = `${rect.bottom + 6}px`;
}

shareBtn.addEventListener("click", toggleSharePopover);
sharePopoverEl.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const tab = target.closest<HTMLButtonElement>("[data-share-tab]");
  if (tab?.dataset.shareTab) {
    const t = tab.dataset.shareTab;
    for (const b of Array.from(sharePopoverEl.querySelectorAll<HTMLButtonElement>("[data-share-tab]"))) {
      b.classList.toggle("active", b.dataset.shareTab === t);
    }
    sharePaneShareEl.hidden = t !== "share";
    sharePanePublishEl.hidden = t !== "publish";
    return;
  }
  const actBtn = target.closest<HTMLButtonElement>("[data-share-act]");
  const act = actBtn?.dataset.shareAct;
  if (!act || !current) return;
  closeSharePopover();
  if (act === "copy-link") {
    void copyText(`ennoia://page/${current.id}`).then((ok) => {
      if (ok) toast("Tautan halaman disalin");
    });
  } else if (act === "copy-md") {
    const md =
      current.kind === "db"
        ? databaseToMarkdown(current.title, visibleRows(current.id).map(dbRowData))
        : blocksToMarkdown(current.title, editor.blocks, pages);
    void copyText(md).then((ok) => {
      if (ok) toast("Markdown halaman disalin");
    });
  } else if (act === "export-md") {
    void exportCurrentMarkdown();
  } else if (act === "export-html") {
    void exportCurrentHtml();
  } else if (act === "print-pdf") {
    window.print();
  }
});

async function exportCurrentHtml(): Promise<void> {
  if (!current) return;
  await flushSave();
  const safeName = (current.title.trim() || "halaman-ennoia").replace(/[\\/:*?"<>|]+/g, "_");
  try {
    const dest = await saveDialog({
      title: "Publikasikan sebagai Halaman Web HTML",
      defaultPath: `${safeName}.html`,
      filters: [{ name: "Halaman Web HTML", extensions: ["html"] }],
    });
    if (!dest) return;
    const html =
      (await api.renderPageStandaloneHtml(current.id).catch(() => null)) ??
      pageToStandaloneHtml(
        current.title,
        current.icon,
        current.kind === "db" ? [] : editor.blocks,
        pages,
        current.kind === "db" ? visibleRows(current.id).map(dbRowData) : undefined,
      );
    await api.writeTextFile(dest, html);
    toast("Halaman Web (.html) berhasil disimpan");
  } catch {
    toast("Gagal menyimpan halaman HTML");
  }
}

// Page header hover actions (🙂 Ubah ikon · 🖼️ Sampul · 💬 Komentar)
pageHoverBarEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-ph-act]");
  const act = btn?.dataset.phAct;
  if (!act || !current) return;
  if (act === "icon") pageIcon.click();
  else if (act === "cover") void pickCover();
  else if (act === "comment") {
    pageCommentsOpen = !pageCommentsOpen || currentComments.length > 0;
    renderCommentsBox(pageCommentsEl, current.id, currentComments, false);
    pageCommentsEl.querySelector<HTMLInputElement>(".cmt-input")?.focus();
  }
});

// Persistent Page Discussions / Comments (Main Page & Side Peek)
function renderCommentsBox(host: HTMLElement, pageId: string, list: PageComment[], isPeek: boolean): void {
  const show = isPeek || pageCommentsOpen || list.length > 0;
  host.hidden = !show;
  if (!show) return;
  const openCount = list.filter((c) => !c.resolved).length;
  host.innerHTML = `
    <div class="cmt-head">
      <span class="cmt-title">Diskusi${openCount > 0 ? ` (${openCount})` : ""}</span>
      ${!isPeek && list.length === 0 ? `<button type="button" class="cmt-hide-btn" data-cmt-hide>Sembunyikan</button>` : ""}
    </div>
    <div class="cmt-list">
      ${list
        .map(
          (c) => `<div class="cmt-item${c.resolved ? " resolved" : ""}">
            <span class="cmt-avatar">${escapeHtml((c.author || "S").slice(0, 1).toUpperCase())}</span>
            <div class="cmt-body-wrap">
              <div class="cmt-meta">
                <b>${escapeHtml(c.author || "Saya")}</b>
                <span>${escapeHtml(formatRelativeTimeId(c.createdAt) || "Baru saja")}</span>
                ${c.resolved ? `<span class="cmt-res-tag">Selesai</span>` : ""}
              </div>
              <div class="cmt-text">${escapeHtml(c.body)}</div>
            </div>
            <div class="cmt-acts">
              <button type="button" class="cmt-act-btn" data-cmt-resolve="${c.id}" data-resolved="${c.resolved ? "1" : "0"}" title="${c.resolved ? "Buka kembali" : "Tandai selesai"}">${c.resolved ? "↩" : "✓"}</button>
              <button type="button" class="cmt-act-btn danger" data-cmt-del="${c.id}" title="Hapus komentar">✕</button>
            </div>
          </div>`,
        )
        .join("")}
    </div>
    <form class="cmt-form" data-cmt-form="${pageId}" data-cmt-peek="${isPeek ? "1" : "0"}">
      <span class="cmt-avatar">S</span>
      <input type="text" class="cmt-input" placeholder="Tambah komentar… (Enter untuk kirim)" maxlength="1000" autocomplete="off" />
      <button type="submit" class="cmt-send-btn" title="Kirim komentar">↵</button>
    </form>`;
}

async function loadPageComments(pageId: string): Promise<void> {
  try {
    const list = await api.listComments(pageId);
    if (current?.id !== pageId) return;
    currentComments = list;
    renderCommentsBox(pageCommentsEl, pageId, list, false);
  } catch {
    currentComments = [];
    pageCommentsEl.hidden = true;
  }
}

async function loadPeekComments(pageId: string): Promise<void> {
  try {
    const list = await api.listComments(pageId);
    if (peekPage?.id !== pageId) return;
    peekComments = list;
    renderCommentsBox(peekCommentsEl, pageId, list, true);
  } catch {
    peekComments = [];
    renderCommentsBox(peekCommentsEl, pageId, [], true);
  }
}

function wireCommentsHost(host: HTMLElement, isPeek: boolean): void {
  host.addEventListener("submit", (e) => {
    const form = (e.target as HTMLElement).closest<HTMLFormElement>("[data-cmt-form]");
    if (!form) return;
    e.preventDefault();
    const pageId = form.dataset.cmtForm;
    const input = form.querySelector<HTMLInputElement>(".cmt-input");
    const body = input?.value.trim() ?? "";
    if (!pageId || !body) return;
    if (input) input.value = "";
    void api.addComment(pageId, "Saya", body).then((created) => {
      if (!created) return;
      if (isPeek) {
        peekComments = [...peekComments, created];
        renderCommentsBox(peekCommentsEl, pageId, peekComments, true);
      } else {
        currentComments = [...currentComments, created];
        renderCommentsBox(pageCommentsEl, pageId, currentComments, false);
      }
      if (current?.id === pageId && isPeek) void loadPageComments(pageId);
      if (peekPage?.id === pageId && !isPeek) void loadPeekComments(pageId);
    });
  });

  host.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-cmt-hide]")) {
      pageCommentsOpen = false;
      pageCommentsEl.hidden = true;
      return;
    }
    const resBtn = target.closest<HTMLButtonElement>("[data-cmt-resolve]");
    if (resBtn?.dataset.cmtResolve) {
      const id = resBtn.dataset.cmtResolve;
      const next = resBtn.dataset.resolved !== "1";
      void api.setCommentResolved(id, next).then(() => {
        if (isPeek && peekPage) void loadPeekComments(peekPage.id);
        if (!isPeek && current) void loadPageComments(current.id);
      });
      return;
    }
    const delBtn = target.closest<HTMLButtonElement>("[data-cmt-del]");
    if (delBtn?.dataset.cmtDel) {
      const id = delBtn.dataset.cmtDel;
      void api.deleteComment(id).then(() => {
        if (isPeek && peekPage) void loadPeekComments(peekPage.id);
        if (!isPeek && current) void loadPageComments(current.id);
      });
    }
  });
}
wireCommentsHost(pageCommentsEl, false);
wireCommentsHost(peekCommentsEl, true);

// Move To Modal (Ctrl+Shift+P)
function closeMoveModal(): void {
  moveModalEl.hidden = true;
}

function renderMoveList(query: string): void {
  if (!current) return;
  const q = query.trim().toLowerCase();
  const selfId = current.id;
  const isDescendant = (candId: string): boolean => {
    let cur = pages.find((p) => p.id === candId);
    let guard = 0;
    while (cur && guard++ < 40) {
      if (cur.id === selfId) return true;
      cur = cur.parentId ? pages.find((p) => p.id === cur!.parentId) : undefined;
    }
    return false;
  };
  const secTargets = sections
    .filter((s) => !q || s.name.toLowerCase().includes(q))
    .map(
      (s) => `<button type="button" class="quick-item" data-move-sec="${escapeHtml(s.id)}">
        <span class="quick-item-icon">📁</span>
        <span class="quick-item-main"><span class="quick-item-title">${escapeHtml(s.name)}</span><span class="quick-item-path">Grup utama sidebar (tingkat teratas)</span></span>
      </button>`,
    );
  const pageTargets = pages
    .filter((p) => isPageVisible(pages, p) && p.id !== selfId && !isDescendant(p.id))
    .filter((p) => !q || (p.title || "Tanpa judul").toLowerCase().includes(q))
    .slice(0, 30)
    .map(
      (p) => `<button type="button" class="quick-item" data-move-page="${p.id}">
        <span class="quick-item-icon">${escapeHtml(p.icon || (p.kind === "db" ? "🗃️" : "📄"))}</span>
        <span class="quick-item-main"><span class="quick-item-title">${escapeHtml(p.title.trim() || "Tanpa judul")}</span><span class="quick-item-path">${p.kind === "db" ? "Database" : "Halaman"}</span></span>
      </button>`,
    );
  const allHtml = [...secTargets, ...pageTargets].join("");
  moveListEl.innerHTML = allHtml || `<div class="quick-empty">Tidak ada tujuan yang cocok.</div>`;
}

function openMoveModal(): void {
  if (!current) return;
  moveModalEl.hidden = false;
  moveInputEl.value = "";
  renderMoveList("");
  moveInputEl.focus();
}

moveInputEl.addEventListener("input", () => renderMoveList(moveInputEl.value));
moveModalEl.addEventListener("click", (e) => {
  if (e.target === moveModalEl) {
    closeMoveModal();
    return;
  }
  const target = e.target as HTMLElement;
  const secBtn = target.closest<HTMLButtonElement>("[data-move-sec]");
  if (secBtn?.dataset.moveSec && current) {
    const secId = secBtn.dataset.moveSec;
    const id = current.id;
    closeMoveModal();
    void (async () => {
      await api.movePage(id, null, 0);
      await api.setPageSection(id, secId);
      pages = await api.listPages();
      if (current?.id === id) {
        const meta = pages.find((p) => p.id === id);
        if (meta) {
          current.parentId = meta.parentId;
          current.sectionId = meta.sectionId;
        }
      }
      renderSidebar();
      renderBreadcrumbs();
      toast("Halaman dipindahkan");
    })();
    return;
  }
  const pageBtn = target.closest<HTMLButtonElement>("[data-move-page]");
  if (pageBtn?.dataset.movePage && current) {
    const destId = pageBtn.dataset.movePage;
    const id = current.id;
    closeMoveModal();
    void (async () => {
      const ok = await api.movePage(id, destId, 0);
      if (!ok) {
        toast("Tidak bisa memindahkan ke tujuan tersebut");
        return;
      }
      pages = await api.listPages();
      expanded.add(destId);
      persistExpanded();
      if (current?.id === id) {
        const meta = pages.find((p) => p.id === id);
        if (meta) current.parentId = meta.parentId;
      }
      renderSidebar();
      renderBreadcrumbs();
      toast("Halaman dipindahkan");
    })();
  }
});

// Template Gallery Modal
function closeTplModal(): void {
  tplModalEl.hidden = true;
}

function renderTplGallery(): void {
  for (const b of Array.from(tplTabsEl.querySelectorAll<HTMLButtonElement>("[data-tpl-cat]"))) {
    b.classList.toggle("active", b.dataset.tplCat === tplCategory);
  }
  const filtered = TEMPLATES.filter((t) => {
    if (tplCategory === "all") return true;
    const cat = t.category ?? (t.kind === "db" ? "database" : "dokumen");
    return cat === tplCategory;
  });
  tplGridEl.innerHTML = filtered
    .map(
      (t) => `<button type="button" class="tpl-item" data-tpl-pick="${t.id}">
        <div class="tpl-item-top">
          <span class="tpl-item-ico">${t.icon}</span>
          <span class="tpl-item-badge">${t.children ? "Kursus" : t.kind === "db" ? "Database" : "Dokumen"}</span>
        </div>
        <div class="tpl-item-name">${escapeHtml(t.label)}</div>
        <div class="tpl-item-hint">${escapeHtml(t.hint)}</div>
      </button>`,
    )
    .join("");
}

function openTplModal(): void {
  tplCategory = "all";
  renderTplGallery();
  tplModalEl.hidden = false;
}

$("#tpl-close").addEventListener("click", closeTplModal);
tplTabsEl.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-tpl-cat]");
  const c = b?.dataset.tplCat;
  if (c === "all" || c === "dokumen" || c === "database") {
    tplCategory = c;
    renderTplGallery();
  }
});
tplModalEl.addEventListener("click", (e) => {
  if (e.target === tplModalEl) {
    closeTplModal();
    return;
  }
  const pick = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-tpl-pick]");
  if (pick?.dataset.tplPick) {
    const id = pick.dataset.tplPick;
    closeTplModal();
    void createFromTemplate(id);
  }
});

// Sidebar Customize Popover & Upcoming Events toggle
function closeCustomizePop(): void {
  customizePopOpen = false;
  sideCustomizePopEl.hidden = true;
}

sideCustomizeBtn.addEventListener("click", () => {
  if (customizePopOpen) {
    closeCustomizePop();
    return;
  }
  custUpcomingEl.checked = sidebarPrefs.showUpcoming;
  custRecentsEl.checked = sidebarPrefs.showRecents;
  custFavsEl.checked = sidebarPrefs.showFavs;
  customizePopOpen = true;
  sideCustomizePopEl.hidden = false;
  const rect = sideCustomizeBtn.getBoundingClientRect();
  sideCustomizePopEl.style.left = `${Math.max(8, rect.left)}px`;
  sideCustomizePopEl.style.top = `${Math.max(8, rect.top - sideCustomizePopEl.offsetHeight - 6)}px`;
});

for (const [el, key] of [
  [custUpcomingEl, "showUpcoming"],
  [custRecentsEl, "showRecents"],
  [custFavsEl, "showFavs"],
] as const) {
  el.addEventListener("change", () => {
    sidebarPrefs[key] = el.checked;
    saveSidebarPrefs();
    renderSidebar();
  });
}

upcomingHeadEl.addEventListener("click", () => {
  upcomingCollapsed = !upcomingCollapsed;
  localStorage.setItem("ennoia.upcomingCollapsed", upcomingCollapsed ? "1" : "0");
  renderSidebar();
});
upcomingListEl.addEventListener("click", (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>("[data-up-id]");
  if (row?.dataset.upId) {
    if (e.shiftKey) void openPage(row.dataset.upId);
    else void openSidePeek(row.dataset.upId);
  }
});

// Empty Page Starter ("Mulai dengan" pills at bottom of blank page, just like Notion)
function updateEmptyStarter(): void {
  const page = current;
  if (!page || page.kind === "db" || page.kind === "map" || pageTab !== "content" || page.locked) {
    emptyStarterEl.hidden = true;
    return;
  }
  const isEmpty =
    editor.blocks.length <= 1 &&
    editor.blocks[0]?.type === "paragraph" &&
    !editor.blocks[0].content.replace(/<[^>]+>/g, "").trim();
  emptyStarterEl.hidden = !isEmpty;
}

emptyStarterEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-es]");
  const act = btn?.dataset.es;
  if (!act) return;
  if (act === "ai") aiToggle.click();
  else if (act === "db") void createDatabasePage();
  else if (act === "map") void createMapPage(current?.id ?? null);
  else if (act === "tpl") openTplModal();
  else if (act === "import") void importMarkdown();
});

// Sidebar & floating extra triggers
$("#side-compose-btn").addEventListener("click", () => void newPageAndOpen());
$("#side-top-graph").addEventListener("click", () => void openGlobalGraph({ focusPageId: current?.id ?? null }));
$("#side-quick-graph").addEventListener("click", () => void openGlobalGraph({ focusPageId: current?.id ?? null }));
$("#side-quick-ai").addEventListener("click", () => aiToggle.click());
$("#side-ai-btn").addEventListener("click", () => aiToggle.click());
$("#side-help-btn").addEventListener("click", () => toggleShortcutsModal(true));
$("#search-kbd-btn").addEventListener("click", () => openQuickSwitcher());
fabAiBtn.addEventListener("click", () => aiToggle.click());
recentsHeadEl.addEventListener("click", () => {
  recentsCollapsed = !recentsCollapsed;
  localStorage.setItem(RECENTS_COLLAPSED_KEY, recentsCollapsed ? "1" : "0");
  renderSidebar();
});

libraryBtn.addEventListener("click", () => {
  if (!libraryOpen) void openLibrary();
});
$("#lib-new-page").addEventListener("click", () => void newPageAndOpen());
libTabsEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-lib-tab]");
  const tab = btn?.dataset.libTab;
  if (tab === "recent" || tab === "favorites" || tab === "databases" || tab === "maps" || tab === "all") {
    libraryTab = tab;
    renderLibrary();
  }
});
libSearchEl.addEventListener("input", () => {
  libraryQuery = libSearchEl.value;
  renderLibrary();
});
libRowsEl.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const peekBtn = target.closest<HTMLElement>("[data-lib-peek]");
  if (peekBtn?.dataset.libPeek) {
    e.stopPropagation();
    void openSidePeek(peekBtn.dataset.libPeek);
    return;
  }
  const openEl = target.closest<HTMLElement>("[data-lib-open]");
  if (openEl?.dataset.libOpen) {
    if (e.altKey) void openSidePeek(openEl.dataset.libOpen);
    else void openPage(openEl.dataset.libOpen);
  }
});

// ------------------------------------------------------------------ Floating Quick Switcher (Ctrl+K / Ctrl+P)

interface QuickEntry {
  kind: "page" | "cmd";
  id: string;
  icon: string;
  title: string;
  hint: string;
  run: (altKey: boolean) => void;
}

let quickEntries: QuickEntry[] = [];
let quickActiveIdx = 0;

function openQuickSwitcher(): void {
  closeAppMenu();
  closePageCtx();
  quickModalEl.hidden = false;
  quickInputEl.value = "";
  quickActiveIdx = 0;
  renderQuickList("");
  quickInputEl.focus();
}

function closeQuickSwitcher(): void {
  quickModalEl.hidden = true;
}

function renderQuickList(rawQuery: string): void {
  const q = rawQuery.trim().toLowerCase();
  const visible = pages
    .filter((p) => isPageVisible(pages, p))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const byId = new Map(visible.map((p) => [p.id, p]));

  const pageEntries: QuickEntry[] = visible
    .filter((p) => !q || (p.title.trim() || "Tanpa judul").toLowerCase().includes(q))
    .slice(0, 12)
    .map((p) => ({
      kind: "page",
      id: p.id,
      icon: p.icon || "📄",
      title: p.title.trim() || "Tanpa judul",
      hint: pageSourceLabel(p, byId),
      run: (alt) => {
        closeQuickSwitcher();
        if (alt) void openSidePeek(p.id);
        else void openPage(p.id);
      },
    }));

  const allCommands: QuickEntry[] = [
    { kind: "cmd", id: "new-page", icon: "＋", title: "Buat halaman baru", hint: "Ctrl+N", run: () => { closeQuickSwitcher(); void newPageAndOpen(); } },
    { kind: "cmd", id: "new-db", icon: "🗂️", title: "Buat halaman database baru", hint: "Tabel / Kanban / Galeri", run: () => { closeQuickSwitcher(); void createDatabasePage(); } },
    { kind: "cmd", id: "new-map", icon: "🗺️", title: "Buat halaman peta relasi baru", hint: "Graph + Kanvas", run: () => { closeQuickSwitcher(); void createMapPage(null); } },
    { kind: "cmd", id: "open-lib", icon: "📚", title: "Buka Library (Terbaru & Favorit)", hint: "Semua halaman", run: () => { closeQuickSwitcher(); void openLibrary(); } },
    { kind: "cmd", id: "open-graph", icon: "🕸️", title: "Buka Graph & Peta Relasi Project", hint: "Ctrl+G", run: () => { closeQuickSwitcher(); void openGlobalGraph({ focusPageId: current?.id ?? null }); } },
    { kind: "cmd", id: "toggle-theme", icon: "🌙", title: "Ganti tema Terang / Gelap", hint: "Ctrl+Shift+L", run: () => { closeQuickSwitcher(); setThemeMode(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); } },
    { kind: "cmd", id: "shortcuts", icon: "⌨️", title: "Lihat daftar pintasan papan tik", hint: "Ctrl+/", run: () => { closeQuickSwitcher(); toggleShortcutsModal(true); } },
  ];
  const commands = allCommands.filter((c) => !q || c.title.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));

  quickEntries = [...pageEntries, ...commands];
  quickActiveIdx = Math.max(0, Math.min(quickActiveIdx, Math.max(0, quickEntries.length - 1)));

  if (quickEntries.length === 0) {
    quickListEl.innerHTML = `<div class="side-empty" style="padding:14px">Tidak ada halaman atau perintah yang cocok.</div>`;
    return;
  }

  quickListEl.innerHTML = quickEntries
    .map(
      (item, idx) => `<button type="button" class="quick-item${idx === quickActiveIdx ? " active" : ""}" data-quick-idx="${idx}">
        <span class="quick-item-icon">${escapeHtml(item.icon)}</span>
        <span class="quick-item-title">${escapeHtml(item.title)}</span>
        <span class="quick-item-hint">${escapeHtml(item.hint)}</span>
      </button>`,
    )
    .join("");
}

quickInputEl.addEventListener("input", () => {
  quickActiveIdx = 0;
  renderQuickList(quickInputEl.value);
});
quickInputEl.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    closeQuickSwitcher();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    if (quickEntries.length > 0) {
      quickActiveIdx = (quickActiveIdx + 1) % quickEntries.length;
      renderQuickList(quickInputEl.value);
      quickListEl.querySelector(".quick-item.active")?.scrollIntoView({ block: "nearest" });
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (quickEntries.length > 0) {
      quickActiveIdx = (quickActiveIdx - 1 + quickEntries.length) % quickEntries.length;
      renderQuickList(quickInputEl.value);
      quickListEl.querySelector(".quick-item.active")?.scrollIntoView({ block: "nearest" });
    }
  } else if (e.key === "Enter") {
    e.preventDefault();
    quickEntries[quickActiveIdx]?.run(e.altKey);
  }
});
quickListEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-quick-idx]");
  if (!btn?.dataset.quickIdx) return;
  const idx = Number(btn.dataset.quickIdx);
  quickEntries[idx]?.run(e.altKey);
});
quickModalEl.addEventListener("click", (e) => {
  if (e.target === quickModalEl) closeQuickSwitcher();
});

async function getAllContext(): Promise<string> {
  await flushSave();
  const visible = sortPages(pages.filter((p) => isPageVisible(pages, p)));
  const loaded: Array<{ id: string; title: string; blocks: Block[] }> = [];
  for (const meta of visible) {
    if (current?.id === meta.id) {
      const blocks =
        current.kind === "db"
          ? dbBlocks(current)
          : current.kind === "map"
            ? await mapBlocksForAi(current)
            : editor.blocks;
      loaded.push({ id: meta.id, title: current.title, blocks });
      continue;
    }
    if (meta.kind === "map") {
      loaded.push({ id: meta.id, title: meta.title, blocks: await mapBlocksForAi(meta) });
      continue;
    }
    try {
      const full = await api.getPage(meta.id);
      if (full && !full.trashed) {
        loaded.push({ id: full.id, title: full.title, blocks: full.kind === "db" ? dbBlocks(full) : full.blocks });
      }
    } catch {
      /* skip unreadable page */
    }
  }
  return buildAllPagesContext(loaded);
}

const chat = new ChatPanel(
  {
    getContext: () =>
      current
        ? {
            id: current.id,
            title: current.title,
            blocks:
              current.kind === "db"
                ? dbBlocks(current)
                : current.kind === "map"
                  ? currentMapBlocksSync()
                  : editor.blocks,
          }
        : null,
    getAllContext,
    openExternal: (url) => {
      openUrl(url).catch(() => toast("Tidak dapat membuka tautan"));
    },
    toast,
    appendToPage: (blocks) => editor.appendBlocks(blocks),
    getSelectedText: () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return "";
      const anchor = sel.anchorNode;
      const el = anchor?.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor?.parentElement;
      if (!el || !blocksEl.contains(el)) return "";
      return sel.toString();
    },
  },
  aiToggle,
);

const voice = new VoicePanel(
  {
    getPage: () => {
      if (!current) return null;
      return { title: current.title, blocks: current.kind === "doc" ? editor.blocks : [] };
    },
    toast,
  },
  sideVoiceBtn,
);

// ------------------------------------------------------------------ sidebar

function rowHtml(
  page: PageMeta,
  level: number,
  activeId: string | null,
  tree: { hasChildren: boolean; open: boolean } | null,
): string {
  const title = escapeHtml(page.title.trim() || "Tanpa judul");
  const chevron = tree
    ? tree.hasChildren
      ? `<button type="button" class="chev${tree.open ? " open" : ""}" data-act="toggle" aria-label="Buka atau tutup sub-halaman">▸</button>`
      : `<span class="chev-spacer"></span>`
    : "";
  return `<div class="tree-row${page.id === activeId ? " active" : ""}" data-id="${page.id}" draggable="true" style="--level:${level}" title="${title}">
    ${chevron}
    <span class="tree-icon">${escapeHtml(page.icon)}</span>
    <span class="tree-title">${title}</span>
    <span class="tree-actions">
      <button type="button" data-act="add-child" title="Tambah sub-halaman" aria-label="Tambah sub-halaman">＋</button>
      <button type="button" data-act="trash" title="Pindahkan ke sampah" aria-label="Pindahkan ke sampah">🗑</button>
      <button type="button" data-act="menu" title="Opsi halaman" aria-label="Opsi halaman">⋯</button>
    </span>
  </div>`;
}

function renderTree(parentId: string | null, level: number, visible: PageMeta[], activeId: string | null): string {
  return sortPages(visible.filter((p) => p.parentId === parentId))
    .map((page) => {
      const children = visible.filter((c) => c.parentId === page.id);
      const open = expanded.has(page.id);
      let html = rowHtml(page, level, activeId, { hasChildren: children.length > 0, open });
      if (children.length > 0 && open) html += renderTree(page.id, level + 1, visible, activeId);
      return html;
    })
    .join("");
}

function highlightSnippet(snippet: string, query: string): string {
  const escaped = escapeHtml(snippet);
  const q = query.trim();
  if (!q) return escaped;
  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    return escaped.replace(new RegExp(`(${escapeHtml(safe)})`, "gi"), "<mark>$1</mark>");
  } catch {
    return escaped;
  }
}

function searchRowHtml(page: PageMeta, snippet: string, query: string, activeId: string | null): string {
  return `<div class="search-item">${rowHtml(page, 0, activeId, null)}${
    snippet ? `<div class="search-snippet">${highlightSnippet(snippet, query)}</div>` : ""
  }</div>`;
}

function effectiveSectionId(page: PageMeta): string {
  const firstId = sections[0]?.id ?? "pribadi";
  if (!page.sectionId) return firstId;
  return sections.some((s) => s.id === page.sectionId) ? page.sectionId : firstId;
}

function renderSectionTree(sectionId: string, visible: PageMeta[], activeId: string | null): string {
  const roots = sortPages(
    visible.filter((p) => p.parentId === null && effectiveSectionId(p) === sectionId),
  );
  return roots
    .map((page) => {
      const children = visible.filter((c) => c.parentId === page.id);
      const open = expanded.has(page.id);
      let html = rowHtml(page, 0, activeId, { hasChildren: children.length > 0, open });
      if (children.length > 0 && open) html += renderTree(page.id, 1, visible, activeId);
      return html;
    })
    .join("");
}

function renderSidebar(): void {
  const activeId = globalGraphOpen || libraryOpen || homeOpen ? null : (current?.id ?? null);
  globalGraphBtn.classList.toggle("active", globalGraphOpen);
  libraryBtn.classList.toggle("active", libraryOpen);
  homeBtn.classList.toggle("active", homeOpen);
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const query = searchQuery.trim();

  if (query) {
    treeWrap.hidden = true;
    searchResults.hidden = false;
    const lower = query.toLowerCase();
    const seen = new Set<string>();
    const rows: string[] = [];
    for (const hit of searchHits) {
      const page = pages.find((p) => p.id === hit.page.id) ?? hit.page;
      if (!isPageVisible(pages, page)) continue;
      seen.add(page.id);
      rows.push(searchRowHtml(page, hit.inTitle ? "" : hit.snippet, query, activeId));
    }
    for (const p of visible) {
      if (seen.has(p.id)) continue;
      if ((p.title.trim() || "Tanpa judul").toLowerCase().includes(lower)) {
        rows.push(searchRowHtml(p, "", query, activeId));
      }
    }
    searchResults.innerHTML =
      `<div class="side-label">Hasil pencarian</div>` +
      (rows.length > 0 ? rows.join("") : `<div class="side-empty">Tidak ada halaman yang cocok.</div>`);
  } else {
    treeWrap.hidden = false;
    searchResults.hidden = true;

    // Upcoming events (database rows with Tanggal target, not completed)
    const upcoming = visible
      .filter((p) => {
        const d = rowDueDate(p).slice(0, 10);
        return /^\d{4}-\d{2}-\d{2}$/.test(d) && rowStatus(p) !== "selesai";
      })
      .sort((a, b) => rowDueDate(a).localeCompare(rowDueDate(b)))
      .slice(0, 5);
    upcomingSectionEl.hidden = !sidebarPrefs.showUpcoming || upcoming.length === 0;
    upcomingListEl.hidden = upcomingCollapsed;
    upcomingListEl.innerHTML = upcomingCollapsed
      ? ""
      : upcoming
          .map((p) => {
            const due = formatDueDateShort(rowDueDate(p));
            return `<button type="button" class="tree-row up-row" data-up-id="${p.id}" title="Klik buka di Side Peek · Shift+Klik buka penuh">
              <span class="up-date">${escapeHtml(due)}</span>
              <span class="tree-title">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
            </button>`;
          })
          .join("");

    const recents = [...visible]
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .slice(0, 6);
    recentsSectionEl.hidden = !sidebarPrefs.showRecents || recents.length === 0;
    recentsListEl.hidden = recentsCollapsed;
    recentsListEl.innerHTML = recentsCollapsed
      ? ""
      : recents.map((p) => rowHtml(p, 0, activeId, null)).join("");

    const favorites = visible.filter((p) => p.favorite);
    favSection.hidden = !sidebarPrefs.showFavs || favorites.length === 0;
    favList.innerHTML = favorites.map((p) => rowHtml(p, 0, activeId, null)).join("");

    const secs =
      sections.length > 0
        ? sections
        : [{ id: "pribadi", name: "Pribadi", position: 1, collapsed: false }];
    const canDeleteSec = secs.length > 1;
    pageTree.innerHTML =
      secs
        .map((sec) => {
          const body = sec.collapsed ? "" : renderSectionTree(sec.id, visible, activeId);
          return `<div class="side-section side-group" data-section-id="${escapeHtml(sec.id)}">
            <div class="side-sec-head" data-sec-toggle="${escapeHtml(sec.id)}" title="Klik untuk buka/tutup · Klik 2× untuk ganti nama grup">
              <span class="side-sec-name">${escapeHtml(sec.name)}</span>
              <span class="side-sec-actions">
                <button type="button" data-sec-add="${escapeHtml(sec.id)}" title="Buat halaman di grup ini" aria-label="Buat halaman di grup ini">＋</button>
                ${
                  canDeleteSec
                    ? `<button type="button" data-sec-del="${escapeHtml(sec.id)}" title="Hapus pembatas grup (halaman dipindah ke grup utama)" aria-label="Hapus grup">✕</button>`
                    : ""
                }
              </span>
            </div>
            ${sec.collapsed ? "" : `<div class="side-sec-body">${body || `<div class="side-empty side-sec-empty">Tarik halaman ke sini atau klik ＋</div>`}</div>`}
          </div>`;
        })
        .join("") +
      `<button type="button" class="side-add-group" data-sec-new title="Buat pembatas grup baru (mis. Project, Pembelajaran, Kerja)">＋ Pembatas / Grup baru</button>`;
  }

  const trashed = pages.filter(
    (p) => p.trashed && (p.parentId === null || !pages.find((x) => x.id === p.parentId)?.trashed),
  );
  trashCount.textContent = trashed.length > 0 ? ` (${trashed.length})` : "";
  trashToggle.classList.toggle("open", trashOpen);
  trashPanel.hidden = !trashOpen;
  const now = Date.now();
  trashList.innerHTML =
    trashed.length === 0
      ? `<div class="side-empty">Sampah kosong.</div>`
      : sortPages(trashed)
          .map((p) => {
            const confirming = pendingDelete?.id === p.id && pendingDelete.until > now;
            return `<div class="trash-row" data-id="${p.id}">
              <span class="tree-icon">${escapeHtml(p.icon || "📄")}</span>
              <span class="tree-title">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
              <span class="trash-actions">
                <button type="button" data-act="restore" title="Pulihkan" aria-label="Pulihkan">↩</button>
                <button type="button" data-act="purge" class="purge-btn${confirming ? " confirming" : ""}" title="Hapus permanen" aria-label="Hapus permanen">${confirming ? "Yakin?" : "✕"}</button>
              </span>
            </div>`;
          })
          .join("");
  if (typeof renderMobileHub === "function") renderMobileHub();
}

function ensureExpanded(page: Page): void {
  let changed = false;
  for (const ancestor of parentChain(pages, page.id)) {
    if (!expanded.has(ancestor.id)) {
      expanded.add(ancestor.id);
      changed = true;
    }
  }
  if (changed) persistExpanded();
}

async function onSidebarClick(e: MouseEvent): Promise<void> {
  const target = e.target as HTMLElement;
  if (target.closest(".tree-rename-input")) return;

  // Sidebar section controls
  if (target.closest("[data-sec-new]")) {
    try {
      const created = await api.createSection("Grup baru");
      sections.push(created);
      renderSidebar();
      const head = pageTree.querySelector<HTMLElement>(`.side-sec-head[data-sec-toggle="${created.id}"]`);
      startSectionRename(created.id, head);
    } catch {
      toast("Gagal membuat pembatas grup");
    }
    return;
  }
  const secAddBtn = target.closest<HTMLElement>("[data-sec-add]");
  if (secAddBtn?.dataset.secAdd) {
    const secId = secAddBtn.dataset.secAdd;
    const sec = sections.find((s) => s.id === secId);
    if (sec?.collapsed) {
      sec.collapsed = false;
      void api.setSectionCollapsed(secId, false);
    }
    const page = await createPage(null);
    if (page) {
      await api.setPageSection(page.id, secId);
      const meta = pages.find((p) => p.id === page.id);
      if (meta) meta.sectionId = secId;
      page.sectionId = secId;
      showPage(page, true);
    } else {
      toast("Gagal membuat halaman");
    }
    return;
  }
  const secDelBtn = target.closest<HTMLElement>("[data-sec-del]");
  if (secDelBtn?.dataset.secDel) {
    const secId = secDelBtn.dataset.secDel;
    try {
      const ok = await api.deleteSection(secId);
      if (ok) {
        sections = await api.listSections();
        pages = await api.listPages();
        renderSidebar();
        toast("Pembatas grup dihapus — halaman dipindahkan ke grup utama");
      }
    } catch {
      toast("Gagal menghapus pembatas grup");
    }
    return;
  }
  const secHead = target.closest<HTMLElement>("[data-sec-toggle]");
  if (secHead?.dataset.secToggle) {
    const secId = secHead.dataset.secToggle;
    const sec = sections.find((s) => s.id === secId);
    if (sec) {
      sec.collapsed = !sec.collapsed;
      void api.setSectionCollapsed(secId, sec.collapsed);
      renderSidebar();
    }
    return;
  }

  const row = target.closest<HTMLElement>(".tree-row, .trash-row");
  if (!row?.dataset.id) return;
  const id = row.dataset.id;
  const actBtn = target.closest<HTMLElement>("[data-act]");
  const act = actBtn?.dataset.act;

  if (row.classList.contains("trash-row")) {
    if (act === "restore") await restorePage(id);
    else if (act === "purge") await handlePurge(id);
    return;
  }
  if (act === "toggle") {
    if (expanded.has(id)) expanded.delete(id);
    else expanded.add(id);
    persistExpanded();
    renderSidebar();
    return;
  }
  if (act === "add-child") {
    const page = await createPage(id);
    if (page) showPage(page, true);
    else toast("Gagal membuat sub-halaman");
    return;
  }
  if (act === "trash") {
    await trashPage(id);
    return;
  }
  if (act === "menu" && actBtn) {
    const rect = actBtn.getBoundingClientRect();
    openPageCtx(id, rect.left, rect.bottom + 4);
    return;
  }
  if (e.altKey) {
    await openSidePeek(id);
    return;
  }
  await openPage(id);
}

function startSidebarRename(pageId: string, rowEl?: HTMLElement | null): void {
  const meta = pages.find((p) => p.id === pageId);
  if (!meta || meta.trashed) return;
  if (meta.locked) {
    toast("Halaman terkunci — buka kunci dulu untuk mengganti nama");
    return;
  }
  const targetRow =
    rowEl ??
    pageTree.querySelector<HTMLElement>(`.tree-row[data-id="${pageId}"]`) ??
    favList.querySelector<HTMLElement>(`.tree-row[data-id="${pageId}"]`);
  const titleSpan = targetRow?.querySelector<HTMLElement>(".tree-title");
  if (!targetRow || !titleSpan) return;

  renamingPageId = pageId;
  const prevTitle = meta.title;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "tree-rename-input";
  input.value = prevTitle;
  input.placeholder = "Tanpa judul";
  input.maxLength = 200;
  input.spellcheck = false;
  titleSpan.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const finish = async (save: boolean) => {
    if (done) return;
    done = true;
    renamingPageId = null;
    const nextTitle = input.value.replace(/\r?\n/g, " ").trim().slice(0, 200);
    if (save && nextTitle !== prevTitle) {
      try {
        await api.renamePage(pageId, nextTitle);
        meta.title = nextTitle;
        meta.updatedAt = Date.now();
        if (current?.id === pageId) {
          current.title = nextTitle;
          titleEl.value = nextTitle;
          autoGrowTitle();
          renderBreadcrumbs();
        }
        if (peekPage?.id === pageId) {
          peekPage.title = nextTitle;
          peekTitleEl.value = nextTitle;
          autoGrowPeekTitle();
        }
        if (current?.kind === "db" && pageTab === "content") renderDbView();
        else if (current?.kind === "map" || (current && pageTab === "graph")) void pageMapView?.reloadPagesOnly();
        else if (globalGraphOpen) {
          renderProjectScopeBar();
          void globalMapView?.reloadPagesOnly();
        }
        chat.refreshContext();
      } catch {
        toast("Gagal mengganti nama halaman");
      }
    }
    renderSidebar();
  };

  input.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Enter") {
      ev.preventDefault();
      void finish(true);
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      void finish(false);
    }
  });
  input.addEventListener("blur", () => {
    void finish(true);
  });
}

sidebar.addEventListener("click", (e) => {
  void onSidebarClick(e);
});

function startSectionRename(sectionId: string, headEl?: HTMLElement | null): void {
  const sec = sections.find((s) => s.id === sectionId);
  if (!sec) return;
  const targetHead =
    headEl ?? pageTree.querySelector<HTMLElement>(`.side-sec-head[data-sec-toggle="${sectionId}"]`);
  const nameSpan = targetHead?.querySelector<HTMLElement>(".side-sec-name");
  if (!targetHead || !nameSpan) return;

  const prevName = sec.name;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "tree-rename-input";
  input.value = prevName;
  input.placeholder = "Nama grup…";
  input.maxLength = 60;
  input.spellcheck = false;
  nameSpan.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const finish = async (save: boolean) => {
    if (done) return;
    done = true;
    const nextName = input.value.replace(/\r?\n/g, " ").trim().slice(0, 60);
    if (save && nextName && nextName !== prevName) {
      try {
        await api.renameSection(sectionId, nextName);
        sec.name = nextName;
      } catch {
        toast("Gagal mengganti nama grup");
      }
    }
    renderSidebar();
  };

  input.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Enter") {
      ev.preventDefault();
      void finish(true);
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      void finish(false);
    }
  });
  input.addEventListener("blur", () => void finish(true));
}

sidebar.addEventListener("dblclick", (e) => {
  const target = e.target as HTMLElement;
  if (target.closest("button, input")) return;
  const secHead = target.closest<HTMLElement>("[data-sec-toggle]");
  if (secHead?.dataset.secToggle) {
    e.preventDefault();
    startSectionRename(secHead.dataset.secToggle, secHead);
    return;
  }
  const row = target.closest<HTMLElement>(".tree-row[data-id]");
  if (!row?.dataset.id) return;
  e.preventDefault();
  startSidebarRename(row.dataset.id, row);
});

// ------------------------------------------------------------------ sidebar search

async function runSearch(q: string): Promise<void> {
  const token = ++searchSeq;
  try {
    const hits = await api.searchPages(q);
    if (token !== searchSeq || searchQuery.trim() !== q) return;
    searchHits = hits;
    renderSidebar();
  } catch {
    /* keep title results */
  }
}

searchEl.addEventListener("input", () => {
  searchQuery = searchEl.value;
  searchHits = [];
  searchSeq++;
  if (searchTimer !== null) {
    clearTimeout(searchTimer);
    searchTimer = null;
  }
  renderSidebar();
  const q = searchQuery.trim();
  if (q) {
    searchTimer = window.setTimeout(() => {
      searchTimer = null;
      void runSearch(q);
    }, 140);
  }
});
searchEl.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    searchEl.value = "";
    searchQuery = "";
    searchHits = [];
    searchSeq++;
    renderSidebar();
    searchEl.blur();
  } else if (e.key === "Enter") {
    const first = searchResults.querySelector<HTMLElement>(".tree-row");
    if (first) {
      e.preventDefault();
      first.click();
      searchEl.blur();
    }
  }
});

trashToggle.addEventListener("click", () => {
  trashOpen = !trashOpen;
  renderSidebar();
});

// ------------------------------------------------------------------ sidebar drag & drop + context menu

let dragPageId: string | null = null;
let dropPage: { targetId: string | null; where: "before" | "after" | "inside"; sectionId?: string } | null = null;

function isDescendantOf(candidateId: string, ancestorId: string): boolean {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const seen = new Set<string>();
  let cursor: string | null | undefined = candidateId;
  while (cursor && !seen.has(cursor)) {
    if (cursor === ancestorId) return true;
    seen.add(cursor);
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return false;
}

function clearDropMarks(): void {
  for (const el of Array.from(
    sidebar.querySelectorAll(
      ".tree-row.dragging, .tree-row.drop-before, .tree-row.drop-after, .tree-row.drop-inside, .side-group.drop-sec",
    ),
  )) {
    el.classList.remove("dragging", "drop-before", "drop-after", "drop-inside", "drop-sec");
  }
  pageTree.classList.remove("drop-end");
}

function clearPageDrag(): void {
  dragPageId = null;
  dropPage = null;
  clearDropMarks();
}

sidebar.addEventListener("dragstart", (e) => {
  const target = e.target as HTMLElement;
  if (target.closest("input, button")) return;
  const row = target.closest<HTMLElement>(".tree-row");
  if (!row?.dataset.id || !e.dataTransfer) return;
  dragPageId = row.dataset.id;
  dropPage = null;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", `ennoia-page:${dragPageId}`);
  row.classList.add("dragging");
});

sidebar.addEventListener("dragover", (e) => {
  if (!dragPageId) return;
  const target = e.target as HTMLElement;
  const row = target.closest<HTMLElement>(".tree-row");
  if (row?.dataset.id) {
    if (row.dataset.id === dragPageId || isDescendantOf(row.dataset.id, dragPageId)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    const rect = row.getBoundingClientRect();
    let where: "before" | "after" | "inside";
    if (e.clientY < rect.top + rect.height * 0.28) where = "before";
    else if (e.clientY > rect.bottom - rect.height * 0.28) where = "after";
    else where = "inside";
    for (const el of Array.from(sidebar.querySelectorAll(".tree-row.drop-before, .tree-row.drop-after, .tree-row.drop-inside"))) {
      el.classList.remove("drop-before", "drop-after", "drop-inside");
    }
    pageTree.classList.remove("drop-end");
    row.classList.add(`drop-${where}`);
    dropPage = { targetId: row.dataset.id, where };
    return;
  }
  const groupEl = target.closest<HTMLElement>(".side-group[data-section-id]");
  if (groupEl?.dataset.sectionId) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    for (const el of Array.from(
      sidebar.querySelectorAll(".tree-row.drop-before, .tree-row.drop-after, .tree-row.drop-inside, .side-group.drop-sec"),
    )) {
      el.classList.remove("drop-before", "drop-after", "drop-inside", "drop-sec");
    }
    groupEl.classList.add("drop-sec");
    dropPage = { targetId: null, where: "inside", sectionId: groupEl.dataset.sectionId };
    return;
  }
  if (target.closest("#tree-wrap, #page-tree, #fav-list")) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    for (const el of Array.from(sidebar.querySelectorAll(".tree-row.drop-before, .tree-row.drop-after, .tree-row.drop-inside"))) {
      el.classList.remove("drop-before", "drop-after", "drop-inside");
    }
    pageTree.classList.add("drop-end");
    dropPage = { targetId: null, where: "inside" };
  }
});

sidebar.addEventListener("drop", (e) => {
  if (!dragPageId || !dropPage) return;
  e.preventDefault();
  const dragId = dragPageId;
  const drop = dropPage;
  clearPageDrag();
  void performPageDrop(dragId, drop);
});

sidebar.addEventListener("dragend", () => clearPageDrag());

async function performPageDrop(
  dragId: string,
  drop: { targetId: string | null; where: "before" | "after" | "inside"; sectionId?: string },
): Promise<void> {
  const dragged = pages.find((p) => p.id === dragId);
  if (!dragged) return;
  let parentId: string | null;
  let index: number;
  let nextSectionId: string | null = null;
  if (drop.targetId === null) {
    parentId = null;
    nextSectionId = drop.sectionId ?? null;
    index = sortPages(pages.filter((p) => p.parentId === null && p.id !== dragId && !p.trashed)).length;
  } else {
    const target = pages.find((p) => p.id === drop.targetId);
    if (!target || target.id === dragId || isDescendantOf(target.id, dragId)) return;
    if (drop.where === "inside") {
      parentId = target.id;
      index = sortPages(
        pages.filter((p) => p.parentId === target.id && p.id !== dragId && !p.trashed && isPageVisible(pages, p)),
      ).length;
      expanded.add(target.id);
      persistExpanded();
    } else {
      parentId = target.parentId;
      if (parentId === null) nextSectionId = effectiveSectionId(target);
      const sibs = sortPages(
        pages.filter((p) => p.parentId === parentId && p.id !== dragId && !p.trashed && isPageVisible(pages, p)),
      );
      const tIdx = sibs.findIndex((p) => p.id === target.id);
      if (tIdx < 0) return;
      index = drop.where === "after" ? tIdx + 1 : tIdx;
      if (parentId) {
        expanded.add(parentId);
        persistExpanded();
      }
    }
  }
  if (dragged.parentId === parentId && (!nextSectionId || effectiveSectionId(dragged) === nextSectionId)) {
    const sibs = sortPages(
      pages.filter((p) => p.parentId === parentId && p.id !== dragId && !p.trashed && isPageVisible(pages, p)),
    );
    const newSibs = [...sibs];
    newSibs.splice(Math.max(0, Math.min(index, newSibs.length)), 0, dragged);
    const oldSibs = sortPages(
      pages.filter((p) => p.parentId === parentId && !p.trashed && isPageVisible(pages, p)),
    );
    if (oldSibs.every((p, i) => p.id === newSibs[i]?.id)) return;
  }
  try {
    const ok = await api.movePage(dragId, parentId, index);
    if (!ok) {
      toast("Tidak dapat memindahkan halaman ke sana");
      return;
    }
    if (parentId === null && nextSectionId) {
      await api.setPageSection(dragId, nextSectionId);
    }
    pages = await api.listPages();
    renderSidebar();
    if (current?.kind === "db") {
      renderDbView();
      updateWordCount();
    }
    toast("Halaman dipindahkan");
  } catch {
    toast("Gagal memindahkan halaman");
  }
}

// ------------------------------------------------------------------ page context menu

let ctxPageId: string | null = null;
let ctxSiblingIndex = -1;

function openPageCtx(pageId: string, x: number, y: number): void {
  const meta = pages.find((p) => p.id === pageId);
  if (!meta) return;
  ctxPageId = pageId;
  const sibs = sortPages(
    pages.filter((p) => p.parentId === meta.parentId && !p.trashed && isPageVisible(pages, p)),
  );
  ctxSiblingIndex = sibs.findIndex((p) => p.id === pageId);
  const canUp = ctxSiblingIndex > 0;
  const canDown = ctxSiblingIndex >= 0 && ctxSiblingIndex < sibs.length - 1;
  pageCtx.innerHTML = `
    <button type="button" class="menu-item" data-ctx="open">Buka</button>
    <button type="button" class="menu-item" data-ctx="peek">Buka di Side Peek (Alt+Klik)</button>
    <button type="button" class="menu-item" data-ctx="rename">Ganti nama (Klik 2× / F2)</button>
    <button type="button" class="menu-item" data-ctx="duplicate">Duplikat halaman</button>
    <button type="button" class="menu-item" data-ctx="add-child">Tambah sub-halaman</button>
    <button type="button" class="menu-item" data-ctx="add-map">Tambah sub-peta relasi</button>
    <button type="button" class="menu-item" data-ctx="graph-focus">Lihat di Graph relasi</button>
    <button type="button" class="menu-item" data-ctx="favorite">${meta.favorite ? "Hapus dari favorit" : "Tambahkan ke favorit"}</button>
    <div class="menu-sep"></div>
    <button type="button" class="menu-item" data-ctx="up"${canUp ? "" : " disabled"}>Pindah ke atas</button>
    <button type="button" class="menu-item" data-ctx="down"${canDown ? "" : " disabled"}>Pindah ke bawah</button>
    <div class="menu-sep"></div>
    <button type="button" class="menu-item danger" data-ctx="trash">Pindahkan ke sampah</button>`;
  pageCtx.hidden = false;
  const w = pageCtx.offsetWidth;
  const h = pageCtx.offsetHeight;
  pageCtx.style.left = `${Math.max(8, Math.min(x, window.innerWidth - w - 8))}px`;
  pageCtx.style.top = `${Math.max(8, Math.min(y, window.innerHeight - h - 8))}px`;
}

function closePageCtx(): void {
  pageCtx.hidden = true;
  ctxPageId = null;
}

sidebar.addEventListener("contextmenu", (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>(".tree-row");
  if (!row?.dataset.id) return;
  e.preventDefault();
  openPageCtx(row.dataset.id, e.clientX, e.clientY);
});

pageCtx.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-ctx]");
  if (!btn || btn.disabled || !ctxPageId) return;
  const id = ctxPageId;
  const action = btn.dataset.ctx ?? "";
  const idx = ctxSiblingIndex;
  closePageCtx();
  if (action === "open") void openPage(id);
  else if (action === "peek") void openSidePeek(id);
  else if (action === "rename") startSidebarRename(id);
  else if (action === "duplicate") void duplicatePage(id);
  else if (action === "add-child") {
    void (async () => {
      const page = await createPage(id);
      if (page) showPage(page, true);
      else toast("Gagal membuat sub-halaman");
    })();
  } else if (action === "add-map") {
    void createMapPage(id);
  } else if (action === "graph-focus") {
    void openGlobalGraph({ focusPageId: id });
  } else if (action === "favorite") void toggleFavorite(id);
  else if (action === "up" && idx > 0) void movePageToIndex(id, idx - 1);
  else if (action === "down" && idx >= 0) void movePageToIndex(id, idx + 1);
  else if (action === "trash") void trashPage(id);
});

async function movePageToIndex(id: string, index: number): Promise<void> {
  const meta = pages.find((p) => p.id === id);
  if (!meta) return;
  try {
    const ok = await api.movePage(id, meta.parentId, index);
    if (!ok) {
      toast("Gagal memindahkan halaman");
      return;
    }
    pages = await api.listPages();
    renderSidebar();
    if (current?.kind === "db") {
      renderDbView();
      updateWordCount();
    }
    toast("Urutan halaman diperbarui");
  } catch {
    toast("Gagal memindahkan halaman");
  }
}

async function toggleFavorite(id: string): Promise<void> {
  const meta = pages.find((p) => p.id === id);
  if (!meta) return;
  const next = !meta.favorite;
  try {
    await api.setPageFavorite(id, next);
    meta.favorite = next;
    if (current?.id === id) {
      current.favorite = next;
      updateFavButton(next);
    }
    renderSidebar();
    toast(next ? "Ditambahkan ke favorit" : "Dihapus dari favorit");
  } catch {
    toast("Gagal memperbarui favorit");
  }
}

async function duplicatePage(id: string): Promise<void> {
  const sourceMeta = pages.find((p) => p.id === id);
  if (!sourceMeta || sourceMeta.trashed) return;
  await flushSave();
  try {
    const source =
      current?.id === id
        ? { title: current.title, icon: current.icon, blocks: current.kind === "db" ? [] : editor.blocks }
        : await api.getPage(id);
    if (!source) return;
    const suffix = `${source.title.trim() || "Tanpa judul"} (salinan)`;
    let copyId = "";
    if (sourceMeta.kind === "db") {
      const copy = await api.createDatabasePage();
      copyId = copy.id;
      await api.renamePage(copyId, suffix);
      if (source.icon) await api.setPageIcon(copyId, source.icon);
      for (const row of sortPages(pages.filter((p) => p.parentId === id && isPageVisible(pages, p)))) {
        const copied = await api.createRow(copyId);
        if (!copied) continue;
        await api.renamePage(copied.id, row.title);
        if (row.icon) await api.setPageIcon(copied.id, row.icon);
        await api.setRowProps(copied.id, rowStatus(row), rowPriority(row), rowNote(row));
        try {
          const fullRow = await api.getPage(row.id);
          if (fullRow?.blocks.length) await api.saveBlocks(copied.id, fullRow.blocks.map((b) => ({ ...b, id: uid() })));
        } catch {
          /* skip unreadable row content */
        }
      }
    } else if (sourceMeta.kind === "map") {
      await pageMapView?.flushPlacements();
      const copy = await api.createMapPage(sourceMeta.parentId);
      copyId = copy.id;
      await api.renamePage(copyId, suffix);
      if (source.icon) await api.setPageIcon(copyId, source.icon);
      const snap = await api.getGraphSnapshot(id);
      await api.saveMapConfig({ ...snap.config, scopeId: copyId });
      if (snap.placements.length > 0) {
        await api.saveMapPlacements(
          copyId,
          snap.placements.map((p) => ({ ...p, scopeId: copyId })),
        );
      }
      const cardIdMap = new Map<string, string>();
      for (const c of snap.cards) {
        const clonedCard = await api.createMapCard({
          scopeId: copyId,
          title: c.title,
          icon: c.icon,
          note: c.note,
          status: c.status,
          color: c.color,
          x: c.x,
          y: c.y,
        });
        cardIdMap.set(c.id, clonedCard.id);
      }
      for (const r of snap.relations) {
        if (r.scopeId !== id) continue;
        const srcId = r.sourceKind === "card" ? (cardIdMap.get(r.sourceId) ?? "") : r.sourceId;
        const dstId = r.targetKind === "card" ? (cardIdMap.get(r.targetId) ?? "") : r.targetId;
        if (srcId && dstId) {
          await api.createRelation({
            scopeId: copyId,
            sourceId: srcId,
            sourceKind: r.sourceKind,
            targetId: dstId,
            targetKind: r.targetKind,
            typeId: r.typeId,
            label: r.label,
            direction: r.direction,
          });
        }
      }
    } else {
      const copy = await api.createPage(sourceMeta.parentId);
      copyId = copy.id;
      const blocks = normalizeBlocks(source.blocks.map((b) => ({ ...b }))).map((b) => ({ ...b, id: uid() }));
      await api.saveBlocks(copyId, blocks);
      await api.renamePage(copyId, suffix);
      if (source.icon) await api.setPageIcon(copyId, source.icon);
      if (sourceMeta.parentId && pages.find((p) => p.id === sourceMeta.parentId)?.kind === "db") {
        await api.setRowProps(copyId, rowStatus(sourceMeta), rowPriority(sourceMeta), rowNote(sourceMeta));
      }
    }
    pages = await api.listPages();
    const fresh = await api.getPage(copyId);
    if (fresh) {
      showPage(fresh, false);
      toast("Halaman diduplikat");
    } else {
      renderSidebar();
    }
  } catch {
    toast("Gagal menduplikat halaman");
  }
}

// ------------------------------------------------------------------ navigation

function pushHistory(id: string): void {
  if (navHistory[navIndex] === id) return;
  navHistory = navHistory.slice(0, navIndex + 1);
  navHistory.push(id);
  navIndex = navHistory.length - 1;
  updateNavButtons();
}

function updateNavButtons(): void {
  navBackBtn.disabled = navIndex <= 0;
  navFwdBtn.disabled = navIndex >= navHistory.length - 1;
}

async function goBack(): Promise<void> {
  if (navIndex <= 0) return;
  navIndex--;
  updateNavButtons();
  const id = navHistory[navIndex];
  if (id === NAV_GLOBAL_GRAPH) {
    await openGlobalGraph({ fromHistory: true });
    return;
  }
  if (id === NAV_LIBRARY) {
    await openLibrary({ fromHistory: true });
    return;
  }
  if (id === NAV_HOME) {
    await openHome({ fromHistory: true });
    return;
  }
  if (id && !(await openPage(id, { fromHistory: true }))) {
    toast("Halaman sebelumnya tidak tersedia");
  }
}

async function goForward(): Promise<void> {
  if (navIndex >= navHistory.length - 1) return;
  navIndex++;
  updateNavButtons();
  const id = navHistory[navIndex];
  if (id === NAV_GLOBAL_GRAPH) {
    await openGlobalGraph({ fromHistory: true });
    return;
  }
  if (id === NAV_LIBRARY) {
    await openLibrary({ fromHistory: true });
    return;
  }
  if (id === NAV_HOME) {
    await openHome({ fromHistory: true });
    return;
  }
  if (id && !(await openPage(id, { fromHistory: true }))) {
    toast("Halaman berikutnya tidak tersedia");
  }
}

navBackBtn.addEventListener("click", () => void goBack());
navFwdBtn.addEventListener("click", () => void goForward());

// ------------------------------------------------------------------ page actions

function setPageChrome(visible: boolean): void {
  favToggle.hidden = !visible;
  relToggleBtn.hidden = !visible;
  pageMoreBtn.hidden = !visible;
  wordCountEl.hidden = !visible;
}

function showEmptyState(): void {
  globalGraphOpen = false;
  libraryOpen = false;
  libraryViewEl.hidden = true;
  homeOpen = false;
  homeViewEl.hidden = true;
  globalMapView?.setActive(false);
  globalMapWrap.hidden = true;
  current = null;
  pageTab = "content";
  editor.clear();
  syncProjectTabCount();
  renderDbView();
  renderMapView();
  renderOutline();
  updateEmptyStarter();
  pageScroll.hidden = true;
  emptyState.hidden = false;
  setPageChrome(false);
  breadcrumbs.innerHTML = "";
  saveStatusEl.textContent = "";
  saveStatusEl.dataset.status = "";
  wordCountEl.textContent = "";
  closeEmojiPicker();
  closePageCtx();
  if (historyOpen) closeHistory();
  if (relPanelOpen) closeRelPanel();
  if (stylePanelOpen) closeStylePanel();
  if (pageMoreOpen) closePageMoreMenu();
  chat.refreshContext();
  renderSidebar();
  renderTabBar();
}

function updateLockUi(locked: boolean): void {
  lockToggle.textContent = locked ? "🔒" : "🔓";
  lockToggle.classList.toggle("on", locked);
  lockToggle.title = locked ? "Buka kunci halaman" : "Kunci halaman";
  lockToggle.setAttribute("aria-pressed", String(locked));
  titleEl.readOnly = locked;
  editor.setReadOnly(locked);
  pageInner.classList.toggle("locked", locked);
}

let coverToken = 0;

function renderCover(): void {
  const cover = current?.cover ?? "";
  const show = Boolean(current && cover);
  pageCover.hidden = !show;
  pageInner.classList.toggle("has-cover", show);
  if (!show) {
    coverToken++;
    pageCoverImg.removeAttribute("src");
    return;
  }
  const token = ++coverToken;
  imageSrc(cover)
    .then((url) => {
      if (token === coverToken && current?.cover === cover) pageCoverImg.src = url;
    })
    .catch(() => {
      if (token === coverToken) {
        pageCover.hidden = true;
        pageInner.classList.remove("has-cover");
      }
    });
}

function showPage(page: Page, focusTitle: boolean, push = true): void {
  globalGraphOpen = false;
  libraryOpen = false;
  libraryViewEl.hidden = true;
  homeOpen = false;
  homeViewEl.hidden = true;
  globalMapView?.setActive(false);
  globalMapWrap.hidden = true;
  current = page;
  pageTab = "content";
  pageInner.classList.remove("page-enter");
  void pageInner.offsetWidth;
  pageInner.classList.add("page-enter");
  if (page.kind === "db") {
    const saved = localStorage.getItem(`ennoia.dbView.${page.id}`);
    dbViewMode =
      saved === "kanban" || saved === "gallery" || saved === "list" || saved === "calendar" || saved === "timeline" || saved === "table"
        ? saved
        : isMobileViewport()
          ? "list"
          : "table";
    dbSearchQuery = "";
    dbSearchEl.value = "";
    // Auto-jump calendar month to earliest upcoming dueDate if any
    const firstDated = visibleRows(page.id)
      .map((r) => rowDueDate(r).slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()[0];
    if (firstDated) {
      const [yy, mm] = firstDated.split("-").map(Number);
      if (yy && mm) { dbCalYear = yy; dbCalMonth = mm - 1; }
    } else {
      const now = new Date();
      dbCalYear = now.getFullYear();
      dbCalMonth = now.getMonth();
    }
    dbPropFormEl.hidden = true;
  }
  pageScroll.hidden = false;
  emptyState.hidden = true;
  setPageChrome(true);
  titleEl.value = page.title;
  autoGrowTitle();
  setIconButton(page.icon);
  updateFavButton(page.favorite);
  const isSpecial = page.kind === "db" || page.kind === "map";
  if (isSpecial) editor.clear();
  editor.setReadOnly(page.locked);
  if (!isSpecial) editor.load(page);
  updateLockUi(page.locked);
  syncProjectTabCount();
  renderDbView();
  renderMapView();
  renderOutline();
  updateEmptyStarter();
  pageCommentsOpen = false;
  void loadPageComments(page.id);
  ensureTab(page.id);
  renderTabBar();
  if (pageMoreOpen) closePageMoreMenu();
  if (sharePopOpen) closeSharePopover();
  ensureExpanded(page);
  if (page.kind === "db" && !expanded.has(page.id) && pages.some((p) => p.parentId === page.id)) {
    expanded.add(page.id);
    persistExpanded();
  }
  localStorage.setItem(LAST_PAGE_KEY, page.id);
  closeEmojiPicker();
  closePageCtx();
  pageScroll.scrollTop = 0;
  setSaveStatus("saved");
  renderBreadcrumbs();
  renderCover();
  updateWordCount();
  if (isSpecial) {
    if (!findPanel.hidden) closeFind();
    if (historyOpen) closeHistory();
  } else if (!findPanel.hidden) {
    if (findInput.value) editor.setFindQuery(findInput.value);
    else editor.clearFind();
  }
  if (historyOpen) void renderHistory();
  if (relPanelOpen) void renderRelPanel();
  void refreshRelBadge();
  chat.refreshContext();
  voice?.refreshPage();
  renderSidebar();
  if (isMobileViewport() && !mSuppressReaderSwitch) setMobileView("reader");
  if (push) pushHistory(page.id);
  updateNavButtons();
  if (focusTitle && !page.locked) {
    titleEl.focus();
    titleEl.setSelectionRange(titleEl.value.length, titleEl.value.length);
  }
}

async function openPage(id: string, opts: { fromHistory?: boolean } = {}): Promise<boolean> {
  if (!globalGraphOpen && !libraryOpen && !homeOpen && current?.id === id) {
    if (isMobileViewport() && !mSuppressReaderSwitch) setMobileView("reader");
    return true;
  }
  if (peekPage?.id === id) await closeSidePeek();
  const token = ++openingToken;
  await flushSave();
  await pageMapView?.flushPlacements();
  await globalMapView?.flushPlacements();
  try {
    const page = await api.getPage(id);
    if (token !== openingToken) return false;
    if (!page) {
      toast("Halaman tidak ditemukan");
      pages = await api.listPages();
      renderSidebar();
      return false;
    }
    if (page.trashed) {
      toast("Halaman ada di sampah");
      return false;
    }
    showPage(page, false, !opts.fromHistory);
    return true;
  } catch {
    toast("Gagal membuka halaman");
    return false;
  }
}

async function fallbackAfterLosingPage(): Promise<void> {
  const next = pages.find((p) => isPageVisible(pages, p));
  if (next) {
    await openPage(next.id);
    return;
  }
  const page = await createPage(null);
  if (page) showPage(page, true);
  else showEmptyState();
}

async function createPage(parentId: string | null): Promise<Page | null> {
  await flushSave();
  try {
    const page = await api.createPage(parentId);
    pages.push(metaOf(page));
    if (parentId) {
      expanded.add(parentId);
      persistExpanded();
    }
    renderSidebar();
    syncProjectTabCount();
    return page;
  } catch {
    return null;
  }
}

async function trashPage(id: string): Promise<void> {
  try {
    const isCurrent = current?.id === id;
    if (isCurrent) await flushSave();
    if (peekPage?.id === id) await closeSidePeek();
    await api.trashPage(id);
    const meta = pages.find((p) => p.id === id);
    if (meta) meta.trashed = true;
    renderSidebar();
    if (current && !isPageVisible(pages, current)) {
      current = null;
      pendingBlocks = false;
      pendingTitle = false;
      if (saveTimer !== null) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      await fallbackAfterLosingPage();
    }
    syncProjectTabCount();
    if (current?.kind === "db" && pageTab === "content") {
      renderDbView();
      updateWordCount();
    } else if (current?.kind === "map" || (current && pageTab === "graph")) {
      void pageMapView?.reloadPagesOnly();
    } else if (globalGraphOpen) {
      if (!pages.some((p) => p.id === activeProjectScopeId && isPageVisible(pages, p))) {
        await openGlobalGraph({ fromHistory: true });
      } else {
        renderProjectScopeBar();
        await globalMapView?.reloadPagesOnly();
      }
    }
    if (current) void refreshRelBadge();
    toast("Dipindahkan ke sampah");
  } catch {
    toast("Gagal memindahkan ke sampah");
  }
}

async function restorePage(id: string): Promise<void> {
  try {
    await api.restorePage(id);
    pages = await api.listPages();
    renderSidebar();
    renderTabBar();
    syncProjectTabCount();
    if (current?.kind === "db" && pageTab === "content") {
      renderDbView();
      updateWordCount();
    } else if (current?.kind === "map" || (current && pageTab === "graph")) {
      void pageMapView?.reloadPagesOnly();
    } else if (globalGraphOpen) {
      renderProjectScopeBar();
      void globalMapView?.reloadPagesOnly();
    }
    if (current) void refreshRelBadge();
    toast("Halaman dipulihkan");
  } catch {
    toast("Gagal memulihkan halaman");
  }
}

async function handlePurge(id: string): Promise<void> {
  const now = Date.now();
  if (!(pendingDelete?.id === id && pendingDelete.until > now)) {
    pendingDelete = { id, until: now + 6000 };
    renderSidebar();
    const confirmBtn = trashList.querySelector<HTMLButtonElement>(
      `.trash-row[data-id="${id}"] .purge-btn.confirming`,
    );
    confirmBtn?.focus();
    if (purgeTimer !== null) clearTimeout(purgeTimer);
    purgeTimer = window.setTimeout(() => {
      purgeTimer = null;
      if (pendingDelete && pendingDelete.until <= Date.now()) {
        pendingDelete = null;
        renderSidebar();
      }
    }, 6100);
    return;
  }
  pendingDelete = null;
  if (purgeTimer !== null) {
    clearTimeout(purgeTimer);
    purgeTimer = null;
  }
  try {
    await api.deletePage(id);
    pages = await api.listPages();
    renderSidebar();
    renderTabBar();
    syncProjectTabCount();
    if (current?.kind === "db" && pageTab === "content") {
      renderDbView();
      updateWordCount();
    } else if (current?.kind === "map" || (current && pageTab === "graph")) {
      void pageMapView?.reloadPagesOnly();
    } else if (globalGraphOpen) {
      if (!pages.some((p) => p.id === activeProjectScopeId && isPageVisible(pages, p))) {
        await openGlobalGraph({ fromHistory: true });
      } else {
        renderProjectScopeBar();
        await globalMapView?.reloadPagesOnly();
      }
    }
    if (current) {
      const currentId = current.id;
      const fresh = await api.getPage(currentId);
      if (fresh && !fresh.trashed) showPage(fresh, false, false);
    }
    toast("Halaman dihapus permanen");
  } catch {
    toast("Gagal menghapus halaman");
  }
}

// ------------------------------------------------------------------ page header

function autoGrowTitle(): void {
  titleEl.style.height = "auto";
  titleEl.style.height = `${titleEl.scrollHeight}px`;
}

function setIconButton(icon: string): void {
  pageIcon.textContent = icon || "＋";
  pageIcon.classList.toggle("empty", !icon);
  pageIcon.title = icon ? "Ubah ikon" : "Tambah ikon";
}

function updateFavButton(favorite: boolean): void {
  favToggle.innerHTML = favorite ? ICONS.starFilled : ICONS.star;
  favToggle.classList.toggle("on", favorite);
  favToggle.title = favorite ? "Hapus dari favorit" : "Tambahkan ke favorit";
}

function renderBreadcrumbs(): void {
  if (!current) {
    breadcrumbs.innerHTML = "";
    return;
  }
  const chain = parentChain(pages, current.id);
  const parts = chain.map(
    (p) =>
      `<button type="button" class="crumb" data-id="${p.id}">${escapeHtml(p.icon)} <span>${escapeHtml(
        p.title.trim() || "Tanpa judul",
      )}</span></button><span class="crumb-sep">/</span>`,
  );
  parts.push(`<span class="crumb current">${escapeHtml(current.title.trim() || "Tanpa judul")}</span>`);
  if (chain.length === 0) {
    const secId = effectiveSectionId(current);
    const sec = sections.find((s) => s.id === secId);
    parts.push(`<span class="crumb-scope-badge">${ICONS.lock} <span>${escapeHtml(sec?.name ?? "Pribadi")}</span></span>`);
  }
  breadcrumbs.innerHTML = parts.join("");
}

breadcrumbs.addEventListener("click", (e) => {
  const crumb = (e.target as HTMLElement).closest<HTMLElement>(".crumb[data-id]");
  if (crumb?.dataset.id) void openPage(crumb.dataset.id);
});

titleEl.addEventListener("input", () => {
  if (!current || current.locked) return;
  const title = titleEl.value.replace(/\r?\n/g, " ");
  if (title !== titleEl.value) titleEl.value = title;
  autoGrowTitle();
  current.title = title;
  const meta = pages.find((p) => p.id === current?.id);
  if (meta) meta.title = title;
  pendingTitle = true;
  scheduleSave();
  renderBreadcrumbs();
  renderTabBar();
  chat.refreshContext();
  renderSidebar();
});

titleEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    if (current?.kind === "db") dbRowsEl.querySelector<HTMLInputElement>(".db-title-input:not([disabled])")?.focus();
    else if (current?.kind === "map") titleEl.blur();
    else editor.focusFirst();
  } else if (e.key === "Escape") {
    titleEl.blur();
  }
});

favToggle.addEventListener("click", () => {
  if (current) void toggleFavorite(current.id);
});

trashPageBtn.addEventListener("click", () => {
  if (current) void trashPage(current.id);
});

// ------------------------------------------------------------------ cover

async function pickCover(): Promise<void> {
  const page = current;
  if (!page) return;
  try {
    const picked = await openDialog({
      multiple: false,
      title: "Pilih gambar sampul",
      filters: [{ name: "Gambar", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"] }],
    });
    if (!picked || Array.isArray(picked)) return;
    const stored = await api.importImage(picked);
    await api.setPageCover(page.id, stored);
    page.cover = stored;
    const meta = pages.find((p) => p.id === page.id);
    if (meta) meta.cover = stored;
    if (current?.id === page.id) renderCover();
    toast("Sampul diperbarui");
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal memasang sampul");
  }
}

async function removeCover(): Promise<void> {
  const page = current;
  if (!page || !page.cover) return;
  try {
    await api.setPageCover(page.id, "");
    page.cover = "";
    const meta = pages.find((p) => p.id === page.id);
    if (meta) meta.cover = "";
    if (current?.id === page.id) renderCover();
    toast("Sampul dihapus");
  } catch {
    toast("Gagal menghapus sampul");
  }
}

coverBtn.addEventListener("click", () => void pickCover());
pageCover.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-cover-act]");
  if (!btn) return;
  if (btn.dataset.coverAct === "change") void pickCover();
  else if (btn.dataset.coverAct === "remove") void removeCover();
});

// ------------------------------------------------------------------ lock

lockToggle.addEventListener("click", async () => {
  const page = current;
  if (!page) return;
  const next = !page.locked;
  await flushSave();
  try {
    await api.setPageLocked(page.id, next);
    page.locked = next;
    const meta = pages.find((p) => p.id === page.id);
    if (meta) meta.locked = next;
    if (current?.id === page.id) {
      updateLockUi(next);
      renderDbView();
      if (page.kind === "map" || pageTab === "graph") pageMapView?.setLocked(next);
      if (relPanelOpen) void renderRelPanel();
    }
    toast(next ? "Halaman dikunci — sekarang hanya bisa dibaca" : "Kunci halaman dibuka");
  } catch {
    toast("Gagal mengubah kunci halaman");
  }
});

// ------------------------------------------------------------------ history panel

function formatWhen(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

async function renderHistory(): Promise<void> {
  const page = current;
  if (!page) return;
  historyList.innerHTML = `<div class="side-empty">Memuat riwayat…</div>`;
  try {
    const versions = await api.listVersions(page.id);
    if (current?.id !== page.id) return;
    historyList.innerHTML =
      versions.length === 0
        ? `<div class="side-empty">Belum ada versi tersimpan. Ennoia menyimpan versi otomatis saat halaman berubah banyak, atau klik "Simpan versi sekarang".</div>`
        : versions
            .map(
              (v) => `<div class="version-row" data-version-id="${v.id}">
                <div class="version-info">
                  <div class="version-title">${escapeHtml(v.title.trim() || "Tanpa judul")}</div>
                  <div class="version-meta">${escapeHtml(formatWhen(v.createdAt))} · ${v.blockCount} blok</div>
                </div>
                <button type="button" class="version-restore" data-version-restore="${v.id}">Pulihkan</button>
              </div>`,
            )
            .join("");
  } catch {
    historyList.innerHTML = `<div class="side-empty">Gagal memuat riwayat.</div>`;
  }
}

function closeHistory(): void {
  historyOpen = false;
  historyPanel.hidden = true;
  historyBtn.classList.remove("on");
}

function toggleHistory(): void {
  if (historyOpen) {
    closeHistory();
    return;
  }
  if (!current) return;
  if (relPanelOpen) closeRelPanel();
  historyOpen = true;
  historyPanel.hidden = false;
  historyBtn.classList.add("on");
  void renderHistory();
}

historyBtn.addEventListener("click", toggleHistory);
$("#history-close").addEventListener("click", closeHistory);
$("#snapshot-btn").addEventListener("click", () => {
  void (async () => {
    const page = current;
    if (!page) return;
    await flushSave();
    try {
      await api.snapshotPage(page.id);
      await renderHistory();
      toast("Versi sekarang disimpan");
    } catch {
      toast("Gagal menyimpan versi");
    }
  })();
});
historyList.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-version-restore]");
  const versionId = btn?.dataset.versionRestore;
  if (!versionId) return;
  void (async () => {
    const page = current;
    if (!page) return;
    await flushSave();
    pendingBlocks = false;
    pendingTitle = false;
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    try {
      const restored = await api.restoreVersion(versionId);
      if (!restored) {
        toast("Versi tidak ditemukan");
        return;
      }
      pages = await api.listPages();
      if (current?.id === restored.id) showPage(restored, false, false);
      await renderHistory();
      toast("Versi dipulihkan");
    } catch {
      toast("Gagal memulihkan versi");
    }
  })();
});

// ------------------------------------------------------------------ page relations & backlinks panel

let relQuickNewTypeOpen = false;
let relBadgeToken = 0;

function closeRelPanel(): void {
  relPanelOpen = false;
  relPanelEl.hidden = true;
  relToggleBtn.classList.remove("on");
  relToggleBtn.setAttribute("aria-expanded", "false");
}

function toggleRelPanel(): void {
  if (relPanelOpen) {
    closeRelPanel();
    return;
  }
  if (!current) return;
  if (historyOpen) closeHistory();
  relPanelOpen = true;
  relPanelEl.hidden = false;
  relToggleBtn.classList.add("on");
  relToggleBtn.setAttribute("aria-expanded", "true");
  void renderRelPanel();
}

async function refreshRelBadge(): Promise<void> {
  const page = current;
  if (!page) {
    relBadgeEl.hidden = true;
    return;
  }
  const token = ++relBadgeToken;
  try {
    const data = await api.listPageRelations(page.id);
    if (token !== relBadgeToken || current?.id !== page.id) return;
    const byId = new Map(pages.map((p) => [p.id, p]));
    const validRelCount = data.relations.filter((r) => {
      const otherId = r.sourceId === page.id ? r.targetId : r.sourceId;
      const other = byId.get(otherId);
      return Boolean(other && isPageVisible(pages, other));
    }).length;
    const backlinkCount = data.autoLinks.filter((l) => l.targetId === page.id).length;
    const total = validRelCount + backlinkCount;
    relBadgeEl.hidden = total === 0;
    relBadgeEl.textContent = total > 0 ? String(total) : "";
  } catch {
    relBadgeEl.hidden = true;
  }
}

async function renderRelPanel(): Promise<void> {
  const page = current;
  if (!page) return;
  relPanelBodyEl.innerHTML = `<div class="side-empty">Memuat relasi…</div>`;
  let data: PageRelations;
  try {
    data = await api.listPageRelations(page.id);
  } catch {
    relPanelBodyEl.innerHTML = `<div class="side-empty">Gagal memuat relasi halaman.</div>`;
    return;
  }
  if (current?.id !== page.id) return;

  const byId = new Map(pages.map((p) => [p.id, p]));
  const typeById = new Map(data.relationTypes.map((t) => [t.id, t]));
  const targets = sortPages(
    pages.filter((p) => p.id !== page.id && isPageVisible(pages, p)),
  );

  // Grouped type options
  const grouped = new Map<string, RelationType[]>();
  for (const t of data.relationTypes) {
    const cat = t.category || "kustom";
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat)!.push(t);
  }
  let typeOpts = "";
  for (const [cat, list] of grouped.entries()) {
    typeOpts += `<optgroup label="${escapeHtml(categoryLabel(cat))}">`;
    for (const t of list) {
      typeOpts += `<option value="${escapeHtml(t.id)}">${directionSymbol(t.direction)} ${escapeHtml(t.name)}</option>`;
    }
    typeOpts += `</optgroup>`;
  }
  typeOpts += `<option value="">→ Garis bebas (tanpa tipe)</option>`;

  const validRels = data.relations.filter((r) => {
    const otherId = r.sourceId === page.id ? r.targetId : r.sourceId;
    const other = byId.get(otherId);
    return Boolean(other && isPageVisible(pages, other));
  });

  const backlinks = data.autoLinks.filter((l) => {
    if (l.targetId !== page.id) return false;
    const src = byId.get(l.sourceId);
    return Boolean(src && isPageVisible(pages, src));
  });

  const outgoingMentions = data.autoLinks.filter((l) => {
    if (l.sourceId !== page.id) return false;
    const dst = byId.get(l.targetId);
    return Boolean(dst && isPageVisible(pages, dst));
  });

  relPanelBodyEl.innerHTML = `
    ${
      page.locked
        ? `<div class="side-empty">🔒 Halaman terkunci — buka kunci untuk menambah relasi.</div>`
        : `<form id="rel-add-form" class="rel-add-form">
            <div class="rel-form-row">
              <select name="typeId" class="rmap-select rel-full-sel" aria-label="Model kesinambungan">${typeOpts}</select>
              <button type="button" class="rmap-mini-btn" data-rel-new-type title="Buat tipe relasi kustom baru">＋ Tipe</button>
            </div>
            <div class="rel-form-row">
              <select name="flow" class="rmap-select" aria-label="Arah dari halaman ini">
                <option value="out">Ini → Tujuan</option>
                <option value="in">Tujuan → Ini</option>
              </select>
              <select name="targetId" class="rmap-select rel-full-sel" aria-label="Halaman tujuan" required>
                ${
                  targets.length === 0
                    ? `<option value="">(Buat halaman lain dulu)</option>`
                    : targets
                        .map(
                          (t) =>
                            `<option value="${escapeHtml(t.id)}">${escapeHtml(t.icon || "📄")} ${escapeHtml(t.title.trim() || "Tanpa judul")}</option>`,
                        )
                        .join("")
                }
              </select>
            </div>
            <div class="rel-form-row">
              <input type="text" name="label" class="rmap-input" placeholder="Catatan relasi (opsional)…" maxlength="200" />
              <button type="submit" class="rmap-btn primary"${targets.length === 0 ? " disabled" : ""}>＋ Tambah</button>
            </div>
          </form>`
    }
    ${
      relQuickNewTypeOpen && !page.locked
        ? `<form id="rel-custom-type-form" class="rel-custom-box">
            <div class="rel-sec-label">Buat tipe relasi kustom</div>
            <div class="rel-form-row">
              <input type="text" name="name" class="rmap-input" placeholder="Nama tipe (mis. API, Turunan…)" required maxlength="100" />
            </div>
            <div class="rel-form-row">
              <select name="category" class="rmap-select">
                <option value="pembelajaran">📚 Pembelajaran</option>
                <option value="project">🚀 Project</option>
                <option value="kustom" selected>✨ Kustom</option>
              </select>
              <select name="direction" class="rmap-select">
                <option value="forward">→ Satu arah</option>
                <option value="both">↔ Dua arah</option>
                <option value="none">— Tanpa arah</option>
              </select>
              <input type="color" name="color" class="rmap-color-input" value="#4f46e5" />
              <button type="submit" class="rmap-btn primary">Simpan</button>
            </div>
          </form>`
        : ""
    }
    <div class="rel-section">
      <div class="rel-sec-label">Relasi Kesinambungan (${validRels.length})</div>
      ${
        validRels.length === 0
          ? `<div class="rel-empty">Belum ada relasi eksplisit di halaman ini.</div>`
          : validRels
              .map((r) => {
                const isOut = r.sourceId === page.id;
                const otherId = isOut ? r.targetId : r.sourceId;
                const other = byId.get(otherId)!;
                const rt = typeById.get(r.typeId);
                const dir = effectiveDirection(r, rt);
                const arrow = dir === "both" ? "↔" : dir === "none" ? "—" : isOut ? "→" : "←";
                const lbl = effectiveRelationLabel(r, rt) || "Terhubung";
                const col = rt?.color || "#6366f1";
                return `<div class="rel-item-row">
                  <span class="rel-dot" style="background:${escapeHtml(col)}"></span>
                  <button type="button" class="rel-open-link" data-rel-goto="${escapeHtml(other.id)}">
                    <span class="rel-dir-tag">${arrow} ${escapeHtml(lbl)}</span>
                    <span class="rel-target-name">${escapeHtml(other.icon || "📄")} ${escapeHtml(other.title.trim() || "Tanpa judul")}</span>
                  </button>
                  ${
                    !page.locked
                      ? `<button type="button" class="rmap-mini-btn danger" data-rel-del="${escapeHtml(r.id)}" title="Hapus relasi">✕</button>`
                      : ""
                  }
                </div>`;
              })
              .join("")
      }
    </div>
    <div class="rel-section">
      <div class="rel-sec-label">Disebut di Halaman Lain / Backlinks (${backlinks.length})</div>
      ${
        backlinks.length === 0
          ? `<div class="rel-empty">Belum ada halaman lain yang menyebut @${escapeHtml(page.title.trim() || "halaman ini")}.</div>`
          : backlinks
              .map((b) => {
                const src = byId.get(b.sourceId)!;
                return `<div class="rel-item-row">
                  <button type="button" class="rel-open-link" data-rel-goto="${escapeHtml(src.id)}">
                    <span class="rel-dir-tag">${b.kind === "embed" ? "📄 Sub-blok" : "↩ @sebutan"}</span>
                    <span class="rel-target-name">${escapeHtml(src.icon || "📄")} ${escapeHtml(src.title.trim() || "Tanpa judul")}</span>
                  </button>
                </div>`;
              })
              .join("")
      }
    </div>
    ${
      outgoingMentions.length > 0
        ? `<div class="rel-section">
            <div class="rel-sec-label">Tautan Keluar di Teks (${outgoingMentions.length})</div>
            ${outgoingMentions
              .map((m) => {
                const dst = byId.get(m.targetId)!;
                return `<div class="rel-item-row">
                  <button type="button" class="rel-open-link" data-rel-goto="${escapeHtml(dst.id)}">
                    <span class="rel-dir-tag">↗ ${m.kind === "embed" ? "/halaman" : "@menyebut"}</span>
                    <span class="rel-target-name">${escapeHtml(dst.icon || "📄")} ${escapeHtml(dst.title.trim() || "Tanpa judul")}</span>
                  </button>
                </div>`;
              })
              .join("")}
          </div>`
        : ""
    }
  `;
}

relToggleBtn.addEventListener("click", toggleRelPanel);
$("#rel-close").addEventListener("click", closeRelPanel);
$("#rel-open-graph").addEventListener("click", () => {
  const id = current?.id ?? null;
  closeRelPanel();
  void openGlobalGraph({ focusPageId: id });
});

relPanelBodyEl.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  if (target.closest("[data-rel-new-type]")) {
    relQuickNewTypeOpen = !relQuickNewTypeOpen;
    void renderRelPanel();
    return;
  }
  const gotoBtn = target.closest<HTMLButtonElement>("[data-rel-goto]");
  if (gotoBtn?.dataset.relGoto) {
    const destId = gotoBtn.dataset.relGoto;
    closeRelPanel();
    void openPage(destId);
    return;
  }
  const delBtn = target.closest<HTMLButtonElement>("[data-rel-del]");
  if (delBtn?.dataset.relDel && current && !current.locked) {
    const relId = delBtn.dataset.relDel;
    void (async () => {
      try {
        await api.deleteRelation(relId);
        await renderRelPanel();
        await refreshRelBadge();
        if (current?.kind === "map") await pageMapView?.reloadPagesOnly();
        toast("Relasi dihapus");
      } catch {
        toast("Gagal menghapus relasi");
      }
    })();
  }
});

relPanelBodyEl.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const page = current;
  if (!page || page.locked) return;

  if (form.id === "rel-custom-type-form") {
    const fd = new FormData(form);
    const name = String(fd.get("name") ?? "").trim();
    if (!name) return;
    void (async () => {
      try {
        await api.upsertRelationType({
          name,
          category: String(fd.get("category") ?? "kustom"),
          direction: String(fd.get("direction") ?? "forward") as RelationDirection,
          lineStyle: "solid",
          color: String(fd.get("color") ?? "#4f46e5"),
        });
        relQuickNewTypeOpen = false;
        await renderRelPanel();
        if (current?.kind === "map") await pageMapView?.reloadPagesOnly();
        toast(`Tipe relasi "${name}" ditambahkan`);
      } catch {
        toast("Gagal membuat tipe relasi");
      }
    })();
    return;
  }

  if (form.id === "rel-add-form") {
    const fd = new FormData(form);
    const targetId = String(fd.get("targetId") ?? "");
    if (!targetId) return;
    const flow = String(fd.get("flow") ?? "out");
    const typeId = String(fd.get("typeId") ?? "");
    const label = String(fd.get("label") ?? "").trim();
    const sourceId = flow === "in" ? targetId : page.id;
    const destId = flow === "in" ? page.id : targetId;
    void (async () => {
      try {
        await api.createRelation({
          scopeId: GLOBAL_MAP_SCOPE,
          sourceId,
          sourceKind: "page",
          targetId: destId,
          targetKind: "page",
          typeId,
          label,
        });
        await renderRelPanel();
        await refreshRelBadge();
        if (current?.kind === "map") await pageMapView?.reloadPagesOnly();
        toast("Relasi ditambahkan");
      } catch {
        toast("Gagal menambahkan relasi");
      }
    })();
  }
});

// ------------------------------------------------------------------ find & replace

function openFind(): void {
  if (!current || current.kind === "db" || current.kind === "map" || pageTab === "graph") return;
  findPanel.hidden = false;
  findToggle.classList.add("on");
  findInput.focus();
  findInput.select();
  if (findInput.value) editor.setFindQuery(findInput.value);
}

function closeFind(): void {
  findPanel.hidden = true;
  findToggle.classList.remove("on");
  findCountEl.textContent = "";
  editor.clearFind();
}

findToggle.addEventListener("click", () => {
  if (findPanel.hidden) openFind();
  else closeFind();
});
findInput.addEventListener("input", () => {
  editor.setFindQuery(findInput.value);
});
findInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    editor.findStep(e.shiftKey ? -1 : 1);
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeFind();
  }
});
replaceInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    const n = editor.replaceMatches(replaceInput.value, false);
    if (n === 0) toast("Tidak ada teks yang diganti");
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeFind();
  }
});
findPrevBtn.addEventListener("click", () => editor.findStep(-1));
findNextBtn.addEventListener("click", () => editor.findStep(1));
replaceOneBtn.addEventListener("click", () => {
  const n = editor.replaceMatches(replaceInput.value, false);
  toast(n === 0 ? "Tidak ada teks yang diganti" : "Teks diganti");
});
replaceAllBtn.addEventListener("click", () => {
  const n = editor.replaceMatches(replaceInput.value, true);
  toast(n === 0 ? "Tidak ada teks yang diganti" : `${n} teks diganti`);
});
$("#find-close").addEventListener("click", closeFind);

// ------------------------------------------------------------------ app menu (templates, markdown, backup)

function renderAppMenu(): void {
  const modeLabel = (id: ThemeMode) =>
    id === "light" ? t("modeLight") : id === "dark" ? t("modeDark") : t("modeSystem");
  appMenu.innerHTML = `
    <div class="menu-label">${escapeHtml(t("menuFromTemplate"))}</div>
    ${TEMPLATES.map(
      (tpl) =>
        `<button type="button" class="menu-item app-tpl" data-template="${tpl.id}"><span class="app-tpl-icon">${tpl.icon}</span><span class="app-tpl-text"><span class="app-tpl-label">${escapeHtml(tpl.label)}</span><span class="app-tpl-hint">${escapeHtml(tpl.hint)}</span></span></button>`,
    ).join("")}
    <button type="button" class="menu-item" data-app="open-settings">${escapeHtml(t("menuSettings"))}</button>
    <button type="button" class="menu-item" data-app="local-profile">${escapeHtml(t("menuProfile"))}</button>
    <button type="button" class="menu-item" data-app="cloud-account">${escapeHtml(t("menuCloud"))}</button>
    <button type="button" class="menu-item" data-app="voice">${escapeHtml(t("menuVoice"))}</button>
    <button type="button" class="menu-item" data-app="open-tpl-gallery">${escapeHtml(t("menuTplGallery"))}</button>
    <div class="menu-sep"></div>
    <button type="button" class="menu-item" data-app="new-db">${escapeHtml(t("menuNewDb"))}</button>
    <button type="button" class="menu-item" data-app="new-map">${escapeHtml(t("menuNewMap"))}</button>
    <button type="button" class="menu-item" data-app="open-graph">${escapeHtml(t("menuOpenGraph"))}</button>
    <button type="button" class="menu-item" data-app="export-page">${escapeHtml(t("menuExportPage"))}</button>
    <button type="button" class="menu-item" data-app="export-all">${escapeHtml(t("menuExportAll"))}</button>
    <button type="button" class="menu-item" data-app="import-md">${escapeHtml(t("menuImportMd"))}</button>
    <div class="menu-sep"></div>
    <button type="button" class="menu-item" data-app="backup-db">${escapeHtml(t("menuBackupDb"))}</button>
    <button type="button" class="menu-item" data-app="restore-db">${escapeHtml(t("menuRestoreDb"))}</button>
    <button type="button" class="menu-item" data-app="backup-e2ee">${escapeHtml(t("menuBackupE2ee"))}</button>
    <button type="button" class="menu-item" data-app="restore-e2ee">${escapeHtml(t("menuRestoreE2ee"))}</button>
    <div class="menu-sep"></div>
    <button type="button" class="menu-item" data-app="shortcuts">${escapeHtml(t("menuShortcuts"))}</button>
    <div class="menu-sep"></div>
    <div class="menu-label">${escapeHtml(t("menuAppearance"))}</div>
    <div class="theme-mode-row" role="group" aria-label="Theme mode">
      ${THEME_MODES.map(
        (m) =>
          `<button type="button" class="theme-mode-btn" data-theme-mode="${m.id}" aria-pressed="${themeMode === m.id}"><span aria-hidden="true">${m.icon}</span>${escapeHtml(modeLabel(m.id))}</button>`,
      ).join("")}
    </div>
    <div class="menu-label" style="margin-top:6px">${escapeHtml(t("menuLightStyles"))}</div>
    <div class="dark-style-grid" role="group" aria-label="Light theme presets">
      ${LIGHT_STYLES.map(
        (l) =>
          `<button type="button" class="dark-style-btn${themeMode !== "dark" && lightStyleId === l.id ? " active" : ""}" data-light-style="${l.id}" aria-pressed="${themeMode !== "dark" && lightStyleId === l.id}">
            <span class="ds-dot" style="--ds-bg:${l.bg};--ds-glow:${l.side}"></span>
            <span>${l.label}</span>
          </button>`,
      ).join("")}
    </div>
    <div class="menu-label" style="margin-top:6px">${escapeHtml(t("menuDarkStyles"))}</div>
    <div class="dark-style-grid" role="group" aria-label="Dark theme presets">
      ${DARK_STYLES.map(
        (d) =>
          `<button type="button" class="dark-style-btn${darkStyleId === d.id ? " active" : ""}" data-dark-style="${d.id}" aria-pressed="${darkStyleId === d.id}">
            <span class="ds-dot" style="--ds-bg:${d.bg};--ds-glow:${d.glow}"></span>
            <span>${d.label}</span>
          </button>`,
      ).join("")}
    </div>
    <div class="accent-row" role="group" aria-label="Accent color">
      ${ACCENTS.map(
        (a) =>
          `<button type="button" class="accent-swatch" data-accent="${a.id}" aria-pressed="${accentId === a.id}" title="${a.label}" aria-label="${a.label}" style="--swatch:${a.color}"></button>`,
      ).join("")}
    </div>
    <div class="accent-name">${escapeHtml(t("menuAccent"))}: ${escapeHtml(ACCENTS.find((a) => a.id === accentId)?.label ?? "Neutral")}</div>`;
}

function syncThemeControls(): void {
  for (const btn of Array.from(appMenu.querySelectorAll<HTMLButtonElement>("[data-theme-mode]"))) {
    btn.setAttribute("aria-pressed", String(btn.dataset.themeMode === themeMode));
  }
  for (const btn of Array.from(appMenu.querySelectorAll<HTMLButtonElement>("[data-light-style]"))) {
    const on = themeMode !== "dark" && btn.dataset.lightStyle === lightStyleId;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  for (const btn of Array.from(appMenu.querySelectorAll<HTMLButtonElement>("[data-dark-style]"))) {
    const on = btn.dataset.darkStyle === darkStyleId;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  for (const btn of Array.from(appMenu.querySelectorAll<HTMLButtonElement>(".accent-swatch[data-accent]"))) {
    btn.setAttribute("aria-pressed", String(btn.dataset.accent === accentId));
  }
  const name = appMenu.querySelector(".accent-name");
  if (name) name.textContent = `Aksen: ${ACCENTS.find((a) => a.id === accentId)?.label ?? "Indigo"}`;
}

function openAppMenu(): void {
  if (!appMenu.hidden) {
    closeAppMenu();
    return;
  }
  renderAppMenu();
  appMenu.hidden = false;
  appMenuBtn.setAttribute("aria-expanded", "true");
  const rect = appMenuBtn.getBoundingClientRect();
  const width = appMenu.offsetWidth;
  const height = appMenu.offsetHeight;
  let left = rect.left;
  if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
  // Open upward when anchored to bottom workspace bar
  let top = rect.top > window.innerHeight / 2 ? rect.top - height - 8 : rect.bottom + 6;
  if (top < 8) top = 8;
  if (top + height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - height - 8);
  appMenu.style.left = `${Math.max(8, left)}px`;
  appMenu.style.top = `${top}px`;
}

function closeAppMenu(): void {
  appMenu.hidden = true;
  appMenuBtn.setAttribute("aria-expanded", "false");
}

appMenuBtn.addEventListener("click", openAppMenu);

appMenu.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const modeBtn = target.closest<HTMLButtonElement>("[data-theme-mode]");
  if (modeBtn?.dataset.themeMode) {
    const mode = modeBtn.dataset.themeMode;
    if (mode === "light" || mode === "dark" || mode === "system") setThemeMode(mode);
    syncThemeControls();
    return;
  }
  const lightStyleBtn = target.closest<HTMLButtonElement>("[data-light-style]");
  if (lightStyleBtn?.dataset.lightStyle) {
    setLightStyle(lightStyleBtn.dataset.lightStyle);
    syncThemeControls();
    return;
  }
  const darkStyleBtn = target.closest<HTMLButtonElement>("[data-dark-style]");
  if (darkStyleBtn?.dataset.darkStyle) {
    setDarkStyle(darkStyleBtn.dataset.darkStyle);
    syncThemeControls();
    return;
  }
  const accentBtn = target.closest<HTMLButtonElement>(".accent-swatch[data-accent]");
  if (accentBtn?.dataset.accent) {
    setAccent(accentBtn.dataset.accent);
    syncThemeControls();
    return;
  }
  const btn = target.closest<HTMLButtonElement>("[data-template], [data-app]");
  if (!btn) return;
  const templateId = btn.dataset.template;
  const appAction = btn.dataset.app;
  closeAppMenu();
  if (templateId) void createFromTemplate(templateId);
  else if (appAction) {
    if (appAction === "open-settings") openSettings("profile");
    else if (appAction === "local-profile") openOnboarding(true);
    else if (appAction === "cloud-account") openAuthModal();
    else if (appAction === "voice") voice?.toggle();
    else if (appAction === "open-tpl-gallery") openTplModal();
    else if (appAction === "new-db") void createDatabasePage();
    else if (appAction === "new-map") void createMapPage(null);
    else if (appAction === "open-graph") void openGlobalGraph();
    else if (appAction === "export-page") void exportCurrentMarkdown();
    else if (appAction === "export-all") void exportAllMarkdown();
    else if (appAction === "import-md") void importMarkdown();
    else if (appAction === "backup-db") void backupDb();
    else if (appAction === "restore-db") void restoreDb();
    else if (appAction === "backup-e2ee") void backupEncryptedE2ee();
    else if (appAction === "restore-e2ee") void restoreEncryptedE2ee();
    else if (appAction === "shortcuts") toggleShortcutsModal(true);
  }
});

async function fillTemplateDb(
  dbId: string,
  columns: string[] | undefined,
  rows: DbTemplateRow[] | undefined,
): Promise<void> {
  if (columns && columns.length > 0) await api.setDbColumns(dbId, columns);
  if (!rows) return;
  const nowDay = new Date();
  for (const r of rows) {
    const row = await api.createRow(dbId);
    if (!row) continue;
    await api.renamePage(row.id, r.title);
    if (r.icon) await api.setPageIcon(row.id, r.icon);
    let dueDate = "";
    if (typeof r.dueDateOffsetDays === "number") {
      const d = new Date(nowDay.getTime() + r.dueDateOffsetDays * 86_400_000);
      dueDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    await api.setRowProps(row.id, r.status ?? "belum", r.priority ?? "sedang", r.note ?? "", dueDate, r.custom ?? {});
  }
}

async function createDocFromTemplate(
  parentId: string | null,
  title: string,
  icon: string,
  build: () => Block[],
): Promise<Page> {
  const created = await api.createPage(parentId);
  await api.saveBlocks(created.id, normalizeBlocks(build()));
  if (title) await api.renamePage(created.id, title);
  if (icon) await api.setPageIcon(created.id, icon);
  return created;
}

async function createFromTemplate(templateId: string): Promise<void> {
  const tpl = TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return;
  await flushSave();
  try {
    if (tpl.kind === "db") {
      const dbPage = await api.createDatabasePage();
      if (tpl.title) await api.renamePage(dbPage.id, tpl.title);
      await api.setPageIcon(dbPage.id, tpl.icon);
      await fillTemplateDb(dbPage.id, tpl.columns, tpl.rows);
      pages = await api.listPages();
      const fresh = await api.getPage(dbPage.id);
      if (fresh) {
        showPage(fresh, false);
        toast(`Database "${tpl.label}" dibuat`);
      } else {
        renderSidebar();
      }
      return;
    }
    const root = await createDocFromTemplate(null, tpl.title, tpl.icon, tpl.build);
    if (tpl.children) {
      for (const child of tpl.children) {
        if (child.kind === "db") {
          const dbPage = await api.createDatabasePage();
          if (child.title) await api.renamePage(dbPage.id, child.title);
          await api.setPageIcon(dbPage.id, child.icon);
          await fillTemplateDb(dbPage.id, child.columns, child.rows);
          await api.movePage(dbPage.id, root.id, 1_000);
        } else {
          await createDocFromTemplate(root.id, child.title, child.icon, child.build);
        }
      }
      expanded.add(root.id);
      persistExpanded();
    }
    pages = await api.listPages();
    const fresh = await api.getPage(root.id);
    if (fresh) {
      showPage(fresh, false);
      toast(
        tpl.children
          ? `Kursus "${tpl.label}" dibuat (${tpl.children.length} halaman)`
          : `Halaman "${tpl.label}" dibuat`,
      );
    } else {
      renderSidebar();
    }
  } catch {
    toast("Gagal membuat halaman dari templat");
  }
}

async function importMarkdown(): Promise<void> {
  try {
    const picked = await openDialog({
      multiple: false,
      title: "Impor Markdown",
      filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }],
    });
    if (!picked || Array.isArray(picked)) return;
    const content = await api.readTextFile(picked);
    const parsed = await api.parseMarkdownBlocks(content).catch(() => markdownToBlocks(content));
    const blocks = normalizeBlocks(parsed && parsed.length > 0 ? parsed : markdownToBlocks(content));
    const title = basename(picked).replace(/\.[^.]+$/, "").trim() || "Impor Markdown";
    await flushSave();
    const created = await api.createPage(null);
    await api.saveBlocks(created.id, blocks);
    await api.renamePage(created.id, title);
    await api.setPageIcon(created.id, "📥");
    pages = await api.listPages();
    const fresh = await api.getPage(created.id);
    if (fresh) {
      showPage(fresh, false);
      toast(`"${title}" diimpor`);
    } else {
      renderSidebar();
    }
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal mengimpor Markdown");
  }
}

async function exportCurrentMarkdown(): Promise<void> {
  const page = current;
  if (!page) {
    toast("Buka halaman dulu");
    return;
  }
  try {
    await flushSave();
    if (page.kind === "map") await pageMapView?.flushPlacements();
    const title = page.title.trim() || "Tanpa judul";
    const dest = await saveDialog({
      title: "Ekspor ke Markdown",
      defaultPath: `${safeFileName(title)}.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (!dest) return;
    let mdContent = await api.renderPageMarkdown(page.id).catch(() => null);
    if (!mdContent) {
      if (page.kind === "db") {
        mdContent = databaseToMarkdown(page.title, visibleRows(page.id).map(dbRowData));
      } else if (page.kind === "map") {
        const mapData = await buildMapMarkdownData(page.id);
        mdContent = mapToMarkdown(page.title, mapData.nodes, mapData.relations, mapData.relationTypes);
      } else {
        mdContent = blocksToMarkdown(page.title, editor.blocks, pages);
      }
    }
    await api.writeTextFile(dest, mdContent);
    toast("Halaman diekspor ke Markdown");
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal mengekspor halaman");
  }
}

async function exportAllMarkdown(): Promise<void> {
  try {
    const dir = await openDialog({ directory: true, multiple: false, title: "Pilih folder Vault ekspor" });
    if (!dir || Array.isArray(dir)) return;
    await flushSave();
    const stats = await api.exportWorkspaceVault(dir);
    toast(`${stats.filesWritten} berkas Markdown diekspor ke Vault`);
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal mengekspor semua halaman");
  }
}

async function backupEncryptedE2ee(): Promise<void> {
  const pass = window.prompt("Masukkan kata sandi enkripsi (AES-256-GCM) untuk cadangan ini:");
  if (!pass) return;
  if (pass.length < 6) {
    toast("Kata sandi minimal 6 karakter");
    return;
  }
  try {
    const dest = await saveDialog({
      title: "Simpan Cadangan Terenkripsi (AES-256-GCM)",
      defaultPath: "ennoia-backup.ennoia-enc",
      filters: [{ name: "Cadangan Terenkripsi Ennoia", extensions: ["ennoia-enc"] }],
    });
    if (!dest) return;
    await flushSave();
    await api.exportEncryptedBackup(dest, pass);
    toast("Cadangan terenkripsi (AES-256-GCM) tersimpan");
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal mengenkripsi cadangan");
  }
}

async function restoreEncryptedE2ee(): Promise<void> {
  try {
    const picked = await openDialog({
      multiple: false,
      title: "Pilih Cadangan Terenkripsi Ennoia",
      filters: [{ name: "Cadangan Terenkripsi Ennoia", extensions: ["ennoia-enc"] }],
    });
    if (!picked || Array.isArray(picked)) return;
    const pass = window.prompt("Masukkan kata sandi dekripsi untuk cadangan ini:");
    if (!pass) return;
    await flushSave();
    const stats = await api.importEncryptedBackup(picked, pass);
    await refreshUiAfterPull();
    toast(`Dipulihkan ${stats.pagesMerged} halaman & ${stats.blocksMerged} blok`);
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Kata sandi salah atau berkas rusak");
  }
}

async function backupDb(): Promise<void> {
  try {
    const dest = await saveDialog({
      title: "Cadangkan basis data Ennoia",
      defaultPath: "ennoia-backup.db",
      filters: [{ name: "Basis data Ennoia", extensions: ["db"] }],
    });
    if (!dest) return;
    await flushSave();
    await api.backupDatabase(dest);
    toast("Cadangan basis data tersimpan");
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal mencadangkan basis data");
  }
}

async function restoreDb(): Promise<void> {
  try {
    const src = await openDialog({
      multiple: false,
      title: "Pulihkan basis data dari cadangan",
      filters: [{ name: "Basis data Ennoia", extensions: ["db"] }],
    });
    if (!src || Array.isArray(src)) return;
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    pendingBlocks = false;
    pendingTitle = false;
    await api.restoreDatabase(src);
    sections = await api.listSections();
    pages = await api.listPages();
    current = null;
    closeEmojiPicker();
    closePageCtx();
    if (!findPanel.hidden) closeFind();
    if (historyOpen) closeHistory();
    if (relPanelOpen) closeRelPanel();
    if (stylePanelOpen) closeStylePanel();
    globalGraphOpen = false;
    libraryOpen = false;
    libraryViewEl.hidden = true;
    homeOpen = false;
    homeViewEl.hidden = true;
    openTabs = [];
    globalMapWrap.hidden = true;
    globalMapView?.setActive(false);
    pageMapView?.setActive(false);
    await closeSidePeek();
    pageTab = "content";
    editor.clear();
    const visible = pages.filter((p) => isPageVisible(pages, p));
    const last = localStorage.getItem(LAST_PAGE_KEY);
    const target = visible.find((p) => p.id === last) ?? visible[0];
    if (target) {
      await openPage(target.id);
      if (current) toast("Basis data dipulihkan");
    } else {
      const page = await createPage(null);
      if (page) showPage(page, true);
      else showEmptyState();
      toast("Basis data dipulihkan");
    }
  } catch (e) {
    toast(typeof e === "string" && e ? e : "Gagal memulihkan basis data");
  }
}

// ------------------------------------------------------------------ new page buttons

async function newPageAndOpen(): Promise<void> {
  const page = await createPage(null);
  if (page) showPage(page, true);
  else toast("Gagal membuat halaman");
}

newPageBtn.addEventListener("click", () => void newPageAndOpen());
emptyNew.addEventListener("click", () => void newPageAndOpen());

// ------------------------------------------------------------------ emoji picker

function renderEmojiPicker(): void {
  emojiPicker.innerHTML =
    `<div class="emoji-grid">` +
    EMOJIS.map((emoji) => `<button type="button" class="emoji-opt" data-emoji="${emoji}">${emoji}</button>`).join("") +
    `</div><button type="button" class="emoji-remove" data-emoji="">Hapus ikon</button>`;
}

function closeEmojiPicker(): void {
  emojiPicker.hidden = true;
}

pageIcon.addEventListener("click", (e) => {
  e.stopPropagation();
  emojiPicker.hidden = !emojiPicker.hidden;
});

emojiPicker.addEventListener("click", async (e) => {
  e.stopPropagation();
  const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-emoji]");
  if (!btn || !current) return;
  const page = current;
  const icon = btn.dataset.emoji ?? "";
  page.icon = icon;
  const meta = pages.find((p) => p.id === page.id);
  if (meta) meta.icon = icon;
  setIconButton(icon);
  closeEmojiPicker();
  renderSidebar();
  try {
    await api.setPageIcon(page.id, icon);
  } catch {
    toast("Gagal menyimpan ikon");
  }
});

// ------------------------------------------------------------------ misc wiring

pageTail.addEventListener("click", () => {
  if (current && current.kind !== "db" && current.kind !== "map" && pageTab === "content") editor.addParagraphAtEnd();
});

document.addEventListener("mousedown", (e) => {
  const target = e.target as HTMLElement;
  if (!target.closest("#emoji-picker") && !target.closest("#page-icon")) closeEmojiPicker();
  if (!target.closest("#app-menu") && !target.closest("#app-menu-btn")) closeAppMenu();
  if (!target.closest("#page-ctx")) closePageCtx();
  if (relPanelOpen && !target.closest("#rel-panel") && !target.closest("#rel-toggle")) closeRelPanel();
  if (stylePanelOpen && !target.closest("#style-panel") && !target.closest("#style-btn")) closeStylePanel();
  if (pageMoreOpen && !target.closest("#page-more-menu") && !target.closest("#page-more-btn")) closePageMoreMenu();
  if (sharePopOpen && !target.closest("#share-popover") && !target.closest("#share-btn")) closeSharePopover();
  if (customizePopOpen && !target.closest("#side-customize-pop") && !target.closest("#side-customize-btn")) closeCustomizePop();
  if (!dbColsPopEl.hidden && !target.closest("#db-cols-pop") && !target.closest("#db-cols-btn")) closeDbColsPop();
});

document.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  const target = e.target as HTMLElement | null;
  const inTextField = !!target?.closest?.("input, textarea, [contenteditable='true']");

  // Quick step between sibling database rows inside Side Peek (Alt+↑ / Alt+↓)
  if (e.altKey && !mod && peekPage && !sidePeekEl.hidden) {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      stepPeekRow(-1);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      stepPeekRow(1);
      return;
    }
  }

  // Confirm or cancel Trash "Yakin?" directly with Enter / Escape
  if (pendingDelete && pendingDelete.until > Date.now() && !inTextField) {
    if (e.key === "Enter") {
      e.preventDefault();
      void handlePurge(pendingDelete.id);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      pendingDelete = null;
      renderSidebar();
      return;
    }
  }

  if (e.key === "Escape") {
    if (!settingsModalEl.hidden) {
      closeSettings();
      return;
    }
    if (!authModalEl.hidden) {
      closeAuthModal();
      return;
    }
    if (!quickModalEl.hidden) {
      closeQuickSwitcher();
      return;
    }
    if (!moveModalEl.hidden) {
      closeMoveModal();
      return;
    }
    if (!tplModalEl.hidden) {
      closeTplModal();
      return;
    }
    if (!shortcutsModalEl.hidden) {
      toggleShortcutsModal(false);
      return;
    }
    closeAppMenu();
    closePageCtx();
    closeCustomizePop();
    closeDbColsPop();
    if (sharePopOpen) {
      closeSharePopover();
      return;
    }
    if (pageMoreOpen) {
      closePageMoreMenu();
      return;
    }
    if (stylePanelOpen) {
      closeStylePanel();
      return;
    }
    if (relPanelOpen) {
      closeRelPanel();
      return;
    }
    if (!sidePeekEl.hidden && !inTextField) {
      void closeSidePeek();
      return;
    }
    return;
  }

  // F2: Quick inline rename of active page in sidebar
  if (e.key === "F2" && !mod && !e.altKey && !inTextField && current && !renamingPageId) {
    e.preventDefault();
    if (sideCollapsed) {
      sideCollapsed = false;
      localStorage.setItem(SIDE_KEY, "0");
      applySidebarCollapsed();
    }
    startSidebarRename(current.id);
    return;
  }

  // Alt+Left / Alt+Right: Back / Forward
  if (e.altKey && !mod) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      void goBack();
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      void goForward();
      return;
    }
    return;
  }

  if (!mod || e.altKey) return;

  // Ctrl+, : Open Settings (standard desktop shortcut)
  if (e.key === "," && !e.shiftKey) {
    e.preventDefault();
    if (!settingsModalEl.hidden) closeSettings();
    else openSettings("profile");
    return;
  }

  // Ctrl+\ : Toggle sidebar (Notion standard)
  if (e.key === "\\" && !e.shiftKey) {
    e.preventDefault();
    sideCollapsed = !sideCollapsed;
    localStorage.setItem(SIDE_KEY, sideCollapsed ? "1" : "0");
    applySidebarCollapsed();
    return;
  }

  // Ctrl+Shift+L : Toggle light/dark theme (Notion standard)
  if (key === "l" && e.shiftKey) {
    e.preventDefault();
    setThemeMode(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    return;
  }

  // Ctrl+Shift+P : Move current page to another group/page (Notion standard)
  if (key === "p" && e.shiftKey && current) {
    e.preventDefault();
    openMoveModal();
    return;
  }

  // Ctrl+L : Copy current page link (Notion standard)
  if (key === "l" && !e.shiftKey && current) {
    e.preventDefault();
    void copyText(`ennoia://page/${current.id}`).then((ok) => {
      if (ok) toast("Tautan halaman disalin");
    });
    return;
  }

  // Ctrl+[ / Ctrl+] : Back / Forward (Notion standard)
  if (e.key === "[" && !e.shiftKey) {
    e.preventDefault();
    void goBack();
    return;
  }
  if (e.key === "]" && !e.shiftKey) {
    e.preventDefault();
    void goForward();
    return;
  }

  // Ctrl+/ : Shortcuts reference modal
  if (e.key === "/" && !e.shiftKey) {
    e.preventDefault();
    toggleShortcutsModal();
    return;
  }

  // Ctrl+Shift+P : Close Side Peek (or open first child in Side Peek)
  if (key === "p" && e.shiftKey) {
    e.preventDefault();
    if (!sidePeekEl.hidden) {
      void closeSidePeek();
    } else if (current) {
      const child = pages.find((p) => p.parentId === current?.id && isPageVisible(pages, p));
      if (child) void openSidePeek(child.id);
      else toast("Buka Side Peek lewat klik ↗ baris database, ◧ di Graph, atau Alt+Klik halaman");
    }
    return;
  }

  if (key === "s" && !e.shiftKey) {
    e.preventDefault();
    void Promise.all([
      flushSave(),
      flushPeekSave(),
      pageMapView?.flushPlacements(),
      globalMapView?.flushPlacements(),
    ]).then(() => toast("Semua perubahan tersimpan"));
    return;
  }
  if (key === "g" && !e.shiftKey) {
    e.preventDefault();
    if (globalGraphOpen) {
      const visible = pages.filter((p) => isPageVisible(pages, p));
      const last = localStorage.getItem(LAST_PAGE_KEY);
      const dest = visible.find((p) => p.id === last) ?? visible[0];
      if (dest) void openPage(dest.id);
    } else {
      void openGlobalGraph({ focusPageId: current?.id ?? null });
    }
    return;
  }
  if (key === "n" && !e.shiftKey) {
    e.preventDefault();
    void newPageAndOpen();
    return;
  }
  if (key === "d" && !e.shiftKey && current && !inTextField) {
    e.preventDefault();
    void duplicatePage(current.id);
    return;
  }
  if (key === "f" && !e.shiftKey) {
    if (!current || current.kind === "db" || current.kind === "map" || pageTab === "graph" || target?.closest("#find-panel")) return;
    e.preventDefault();
    openFind();
    return;
  }
  // Ctrl+K / Ctrl+P : Floating Notion Quick Switcher / Command Palette
  if ((key === "k" || key === "p") && !e.shiftKey) {
    e.preventDefault();
    if (!quickModalEl.hidden) closeQuickSwitcher();
    else openQuickSwitcher();
  }
});

window.addEventListener("beforeunload", () => {
  void flushSave();
  void flushPeekSave();
  void pageMapView?.flushPlacements();
  void globalMapView?.flushPlacements();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    void flushSave();
    void flushPeekSave();
    void pageMapView?.flushPlacements();
    void globalMapView?.flushPlacements();
  }
});

// ------------------------------------------------------------------ Cloud Account, Sync (Laptop <-> Android) & Dedicated Android Mobile Shell

const syncBtn = $<HTMLButtonElement>("#sync-btn");
const syncBtnLabelEl = $("#sync-btn-label");
const authModalEl = $("#auth-modal");
const authBodyEl = $("#auth-body");
const mobileMenuBtn = $<HTMLButtonElement>("#mobile-menu-btn");
const mobileBackdropEl = $("#mobile-backdrop");
const mobileHubEl = $("#mobile-hub");
const mobileHubScrollEl = $("#m-hub-scroll");
const mobileAvatarBtn = $<HTMLButtonElement>("#m-avatar-btn");
const mobileAvatarLetterEl = $("#m-avatar-letter");
const mobileAvatarDotEl = $("#m-avatar-dot");
const mobileCloudDotEl = $("#m-cloud-dot");
const mobileDockSearchBtn = $<HTMLButtonElement>("#m-dock-search");
const mobileDockBarBtn = $<HTMLButtonElement>("#m-dock-bar");
const mobileDockNewBtn = $<HTMLButtonElement>("#m-dock-new");
const mobileSearchSheetEl = $("#mobile-search-sheet");
const mobileSearchBackBtn = $<HTMLButtonElement>("#m-search-back");
const mobileSearchInputEl = $<HTMLInputElement>("#m-search-input");
const mobileSearchClearBtn = $<HTMLButtonElement>("#m-search-clear");
const mobileSearchBodyEl = $("#m-search-body");
const mobileActionSheetEl = $("#mobile-action-sheet");
const mobileSheetBodyEl = $("#m-sheet-body");

let cloudUser: User | null = null;
let cloudSyncing = false;
let cloudAuthTab: "login" | "signup" = "login";
let cloudAuthError = "";
let cloudAuthNotice = "";
let cloudProgress: SyncProgress | null = null;
let cloudLastSyncAt = Number(localStorage.getItem("ennoia.lastSyncAt") || 0);
let cloudChannel: RealtimeChannel | null = null;
let autoSyncTimer: number | null = null;
let remotePullTimer: number | null = null;

let mInReader = false;
let mSuppressReaderSwitch = false;
let mRecentsCollapsed = localStorage.getItem("ennoia.m.recentsCol") === "1";
let mWidgetsCollapsed = localStorage.getItem("ennoia.m.widgetsCol") === "1";
let mFavCollapsed = localStorage.getItem("ennoia.m.favCol") === "1";
let mSearchTimer: number | null = null;
let mSheetKind: "page" | "workspace" | "section" | "trash" | "widgets" | null = null;
let mSheetTargetId = "";

type MobileWidgetId =
  | "dailyfocus"
  | "todo"
  | "roadmap"
  | "habits"
  | "flashcard"
  | "upcoming"
  | "focus"
  | "countdown"
  | "graphpulse"
  | "quicknote"
  | "pins"
  | "stats";

interface MobileWidgetDef {
  id: MobileWidgetId;
  title: string;
  desc: string;
  size: string;
}

const MOBILE_WIDGET_CATALOG: MobileWidgetDef[] = [
  { id: "dailyfocus", title: "1 Fokus Utama Hari Ini", desc: "Tetapkan satu target paling penting hari ini", size: "4×1" },
  { id: "todo", title: "To-Do Hari Ini", desc: "Daftar tugas cepat dengan centang & tambah instan", size: "4×2" },
  { id: "roadmap", title: "Progress Roadmap", desc: "Lacak progres modul & lanjutkan materi berikutnya", size: "4×2" },
  { id: "habits", title: "Habit Tracker Mingguan", desc: "Pantau kebiasaan harian dengan progres 7 hari", size: "4×2" },
  { id: "flashcard", title: "Flashcard Active Recall", desc: "Kartu belajar cepat — ketuk untuk balik jawaban", size: "4×2" },
  { id: "upcoming", title: "Agenda & Deadline", desc: "Jadwal & tanggal target terdekat dari database", size: "4×2" },
  { id: "focus", title: "Timer Fokus", desc: "Pomodoro tenang 25/50 menit untuk sesi belajar", size: "2×2" },
  { id: "countdown", title: "Hitung Mundur Target", desc: "Hitung hari tersisa menuju ujian atau deadline", size: "4×2" },
  { id: "graphpulse", title: "Peta & Relasi Project", desc: "Ringkasan project aktif + akses cepat Graph", size: "4×2" },
  { id: "quicknote", title: "Catatan Cepat", desc: "Tangkap ide kilat lalu simpan jadi halaman", size: "4×2" },
  { id: "pins", title: "Pintasan Cepat", desc: "Grid 2×2 akses 1-ketuk ke project utama", size: "4×1" },
  { id: "stats", title: "Streak & Ringkasan", desc: "Rekap tugas selesai, sesi fokus, dan streak harian", size: "2×2" },
];

interface QuickTodoItem {
  id: string;
  text: string;
  done: boolean;
}

interface HabitItem {
  id: string;
  name: string;
  days: boolean[]; // 7 days Mon..Sun
}

interface FlashcardItem {
  id: string;
  q: string;
  a: string;
  tag: string;
  mastered: boolean;
}

interface CountdownItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
}

function loadEnabledWidgets(): MobileWidgetId[] {
  try {
    const raw = JSON.parse(localStorage.getItem("ennoia.m.widgets") || "null");
    if (Array.isArray(raw)) {
      return raw.filter((id): id is MobileWidgetId => MOBILE_WIDGET_CATALOG.some((w) => w.id === id));
    }
  } catch { /* fallback */ }
  return ["dailyfocus", "todo", "roadmap", "flashcard"];
}

let enabledWidgets: MobileWidgetId[] = loadEnabledWidgets();

function saveEnabledWidgets(): void {
  localStorage.setItem("ennoia.m.widgets", JSON.stringify(enabledWidgets));
}

function loadQuickTodos(): QuickTodoItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem("ennoia.m.todos") || "null");
    if (Array.isArray(raw)) return raw;
  } catch { /* fallback */ }
  return [
    { id: "t1", text: "Selesaikan Sesi 1 Modul Quantum Computing", done: false },
    { id: "t2", text: "Review catatan & kuis hari ini", done: false },
    { id: "t3", text: "Rapikan target mingguan di Roadmap", done: true },
  ];
}

let quickTodos: QuickTodoItem[] = loadQuickTodos();
function saveQuickTodos(): void {
  localStorage.setItem("ennoia.m.todos", JSON.stringify(quickTodos));
}

let dailyFocusText = localStorage.getItem("ennoia.m.dailyFocusText") || "Tuntaskan Modul 3: Vektor, Matriks & Notasi Dirac";
let dailyFocusDone = localStorage.getItem("ennoia.m.dailyFocusDone") === "1";

function loadHabits(): HabitItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem("ennoia.m.habits") || "null");
    if (Array.isArray(raw) && raw.length > 0) return raw;
  } catch { /* fallback */ }
  return [
    { id: "h1", name: "Belajar 1 jam tanpa distraksi", days: [true, true, true, true, true, false, false] },
    { id: "h2", name: "Review 3 flashcard aktif", days: [true, true, false, true, true, false, false] },
    { id: "h3", name: "Catat ringkasan harian di Ennoia", days: [true, false, true, true, false, false, false] },
  ];
}

let habitList: HabitItem[] = loadHabits();
function saveHabits(): void {
  localStorage.setItem("ennoia.m.habits", JSON.stringify(habitList));
}

function loadFlashcards(): FlashcardItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem("ennoia.m.flashcards") || "null");
    if (Array.isArray(raw) && raw.length > 0) return raw;
  } catch { /* fallback */ }
  return [
    {
      id: "fc1",
      tag: "Quantum · Modul 4",
      q: "Apa arti syarat normalisasi |α|² + |β|² = 1 pada sebuah qubit?",
      a: "Total probabilitas mengukur state |0⟩ dan |1⟩ harus selalu tepat 100% (1).",
      mastered: false,
    },
    {
      id: "fc2",
      tag: "Quantum · Modul 6",
      q: "Apa yang dilakukan gerbang Hadamard (H) pada state |0⟩?",
      a: "Membawa |0⟩ ke superposisi seimbang |+⟩ = (|0⟩ + |1⟩) / √2 (peluang 50% |0⟩, 50% |1⟩).",
      mastered: false,
    },
    {
      id: "fc3",
      tag: "Quantum · Modul 3",
      q: "Apa beda ket |ψ⟩ dan bra ⟨ψ| dalam notasi Dirac?",
      a: "Ket |ψ⟩ adalah vektor kolom, sedangkan bra ⟨ψ| adalah conjugate transpose (vektor baris) dari |ψ⟩.",
      mastered: false,
    },
    {
      id: "fc4",
      tag: "Quantum · Modul 7",
      q: "Mengapa state Bell |Φ+⟩ = (|00⟩ + |11⟩)/√2 disebut entangled?",
      a: "Karena tidak dapat difaktorkan menjadi hasil tensor dua qubit terpisah; mengukur satu qubit langsung menentukan qubit lainnya.",
      mastered: false,
    },
    {
      id: "fc5",
      tag: "Quantum · Modul 10",
      q: "Berapa percepatan algoritma Grover dibanding pencarian klasik untuk N item?",
      a: "O(√N) kueri vs O(N) klasik — percepatan kuadratik untuk pencarian data tak terurut.",
      mastered: false,
    },
  ];
}

let flashcards: FlashcardItem[] = loadFlashcards();
let flashcardIdx = 0;
let flashcardFlipped = false;
function saveFlashcards(): void {
  localStorage.setItem("ennoia.m.flashcards", JSON.stringify(flashcards));
}

function loadCountdowns(): CountdownItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem("ennoia.m.countdowns") || "null");
    if (Array.isArray(raw) && raw.length > 0) return raw;
  } catch { /* fallback */ }
  return [
    { id: "cd1", title: "Target Modul 3 Dirac", date: "2026-12-30" },
    { id: "cd2", title: "Selesai 14 Modul Quantum", date: "2027-03-25" },
  ];
}

let countdowns: CountdownItem[] = loadCountdowns();
function saveCountdowns(): void {
  localStorage.setItem("ennoia.m.countdowns", JSON.stringify(countdowns));
}

function daysUntilIso(iso: string): number {
  const target = new Date(`${iso}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

let quickNoteDraft = localStorage.getItem("ennoia.m.quickNote") || "";
let focusPresetMin = 25;
let focusRemainingSec = 25 * 60;
let focusRunning = false;
let focusInterval: number | null = null;
let focusSessionsToday = Number(localStorage.getItem("ennoia.m.focusToday") || 0);

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function stopFocusTimer(): void {
  focusRunning = false;
  if (focusInterval !== null) {
    clearInterval(focusInterval);
    focusInterval = null;
  }
}

function toggleFocusTimer(): void {
  if (focusRunning) {
    stopFocusTimer();
    renderMobileHub();
    return;
  }
  focusRunning = true;
  if (focusRemainingSec <= 0) focusRemainingSec = focusPresetMin * 60;
  renderMobileHub();
  focusInterval = window.setInterval(() => {
    focusRemainingSec = Math.max(0, focusRemainingSec - 1);
    const numEl = mobileHubScrollEl.querySelector<HTMLElement>(".mw-timer-num");
    if (numEl) numEl.textContent = formatClock(focusRemainingSec);
    if (focusRemainingSec === 0) {
      stopFocusTimer();
      if (focusPresetMin >= 15) {
        focusSessionsToday += 1;
        localStorage.setItem("ennoia.m.focusToday", String(focusSessionsToday));
      }
      toast("Sesi fokus selesai!");
      renderMobileHub();
    }
  }, 1000);
}

function renderMobileWidgetsSection(visible: PageMeta[]): string {
  const cards: string[] = [];

  for (const wid of enabledWidgets) {
    if (wid === "dailyfocus") {
      cards.push(`<article class="mw-card mw-span-2" data-widget="dailyfocus">
        <div class="mw-head">
          <span class="mw-title">1 Fokus Utama Hari Ini</span>
          <span class="mw-meta">${dailyFocusDone ? "Tuntas" : "Prioritas #1"}</span>
        </div>
        <div class="mw-df-row${dailyFocusDone ? " is-done" : ""}">
          <button type="button" class="mw-check" data-wact="df-toggle" aria-label="Tandai fokus utama selesai">${dailyFocusDone ? "✓" : ""}</button>
          <input type="text" class="mw-df-in" data-wdf="1" value="${escapeHtml(dailyFocusText)}" placeholder="Tulis 1 hal terpenting hari ini…" maxlength="140" />
        </div>
      </article>`);
    } else if (wid === "todo") {
      const doneCount = quickTodos.filter((t) => t.done).length;
      const itemsHtml =
        quickTodos.length === 0
          ? `<div class="mw-muted">Semua tugas beres. Tambahkan tugas baru di bawah.</div>`
          : quickTodos
              .slice(0, 6)
              .map(
                (t) => `<div class="mw-todo-item${t.done ? " is-done" : ""}" data-wtodo-id="${escapeHtml(t.id)}">
                  <button type="button" class="mw-check" data-wact="todo-toggle" aria-label="Tandai selesai">${t.done ? "✓" : ""}</button>
                  <span class="mw-todo-txt">${escapeHtml(t.text)}</span>
                  <button type="button" class="mw-del" data-wact="todo-del" aria-label="Hapus tugas">×</button>
                </div>`,
              )
              .join("");
      cards.push(`<article class="mw-card mw-span-2" data-widget="todo">
        <div class="mw-head">
          <span class="mw-title">To-Do Hari Ini</span>
          <span class="mw-meta">${doneCount}/${quickTodos.length} selesai</span>
        </div>
        <div class="mw-todo-list">${itemsHtml}</div>
        <form class="mw-todo-form" data-wform="todo">
          <input type="text" name="text" placeholder="Tambah tugas baru…" maxlength="120" autocomplete="off" />
          <button type="submit" aria-label="Tambah">＋</button>
        </form>
      </article>`);
    } else if (wid === "roadmap") {
      const dbs = visible.filter((p) => p.kind === "db");
      const roadmapDb =
        dbs.find((d) => d.title.toLowerCase().includes("roadmap")) ??
        dbs.find((d) => visible.some((r) => r.parentId === d.id)) ??
        null;
      const rows = roadmapDb ? sortPages(visible.filter((p) => p.parentId === roadmapDb.id)) : [];
      const done = rows.filter((r) => rowStatus(r) === "selesai").length;
      const total = rows.length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      const nextMod =
        rows.find((r) => rowStatus(r) === "jalan") ??
        rows.find((r) => rowStatus(r) !== "selesai") ??
        rows[0] ??
        null;
      cards.push(`<article class="mw-card mw-span-2" data-widget="roadmap">
        <div class="mw-head">
          <span class="mw-title">${escapeHtml(roadmapDb?.title || "Progress Roadmap")}</span>
          <span class="mw-meta">${done}/${total} · ${pct}%</span>
        </div>
        <div class="mw-prog-track"><span class="mw-prog-fill" style="width:${pct}%"></span></div>
        ${
          nextMod
            ? `<button type="button" class="mw-next-row" data-mopen="${nextMod.id}">
                <span class="mw-next-lbl">Lanjutkan</span>
                <span class="mw-next-title">${escapeHtml(nextMod.title.trim() || "Tanpa judul")}</span>
                <span class="mw-next-arr">→</span>
              </button>`
            : `<div class="mw-muted">Belum ada modul di database.</div>`
        }
      </article>`);
    } else if (wid === "upcoming") {
      const upcoming = visible
        .filter((p) => {
          const d = rowDueDate(p).slice(0, 10);
          return /^\d{4}-\d{2}-\d{2}$/.test(d) && rowStatus(p) !== "selesai";
        })
        .sort((a, b) => rowDueDate(a).localeCompare(rowDueDate(b)))
        .slice(0, 4);
      cards.push(`<article class="mw-card mw-span-2" data-widget="upcoming">
        <div class="mw-head">
          <span class="mw-title">Agenda & Deadline</span>
          <span class="mw-meta">${upcoming.length} terdekat</span>
        </div>
        <div class="mw-up-list">
          ${
            upcoming.length === 0
              ? `<div class="mw-muted">Belum ada tanggal target mendatang.</div>`
              : upcoming
                  .map(
                    (p) => `<button type="button" class="mw-up-row" data-mopen="${p.id}">
                      <span class="mw-up-date">${escapeHtml(formatDueDateShort(rowDueDate(p)))}</span>
                      <span class="mw-up-title">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
                    </button>`,
                  )
                  .join("")
          }
        </div>
      </article>`);
    } else if (wid === "focus") {
      cards.push(`<article class="mw-card mw-span-2" data-widget="focus">
        <div class="mw-head">
          <span class="mw-title">Timer Fokus</span>
          <span class="mw-meta">${focusSessionsToday} sesi hari ini</span>
        </div>
        <div class="mw-focus-body">
          <div class="mw-timer-num">${formatClock(focusRemainingSec)}</div>
          <div class="mw-focus-col">
            <div class="mw-presets">
              <button type="button" class="mw-preset${focusPresetMin === 25 ? " active" : ""}" data-wact="focus-preset" data-min="25">25m</button>
              <button type="button" class="mw-preset${focusPresetMin === 50 ? " active" : ""}" data-wact="focus-preset" data-min="50">50m</button>
              <button type="button" class="mw-preset${focusPresetMin === 5 ? " active" : ""}" data-wact="focus-preset" data-min="5">5m</button>
            </div>
            <div class="mw-focus-btns">
              <button type="button" class="mw-btn-primary" data-wact="focus-toggle">${focusRunning ? "Jeda" : "Mulai"}</button>
              <button type="button" class="mw-btn-ghost" data-wact="focus-reset">Reset</button>
            </div>
          </div>
        </div>
      </article>`);
    } else if (wid === "quicknote") {
      cards.push(`<article class="mw-card mw-span-2" data-widget="quicknote">
        <div class="mw-head">
          <span class="mw-title">Catatan Cepat</span>
          <button type="button" class="mw-link-btn" data-wact="qnote-save">Jadikan halaman →</button>
        </div>
        <textarea class="mw-qnote-in" rows="2" placeholder="Tulis ide singkat atau pengingat…" data-wqnote="1">${escapeHtml(quickNoteDraft)}</textarea>
      </article>`);
    } else if (wid === "pins") {
      const favs = visible.filter((p) => p.favorite);
      const roots = sortPages(visible.filter((p) => p.parentId === null));
      const pinned = [...favs, ...roots.filter((r) => !favs.some((f) => f.id === r.id))].slice(0, 4);
      cards.push(`<article class="mw-card mw-span-2" data-widget="pins">
        <div class="mw-head">
          <span class="mw-title">Pintasan Cepat</span>
          <span class="mw-meta">${pinned.length} item</span>
        </div>
        <div class="mw-pins-grid">
          ${pinned
            .map(
              (p) => `<button type="button" class="mw-pin-tile" data-mopen="${p.id}">
                <span class="m-row-ico">${mPageIconHtml(p)}</span>
                <span class="mw-pin-txt">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
              </button>`,
            )
            .join("")}
        </div>
      </article>`);
    } else if (wid === "habits") {
      const dayLabels = ["S", "S", "R", "K", "J", "S", "M"];
      const todayIdx = (new Date().getDay() + 6) % 7;
      const doneToday = habitList.filter((h) => h.days[todayIdx]).length;
      cards.push(`<article class="mw-card mw-span-2" data-widget="habits">
        <div class="mw-head">
          <span class="mw-title">Habit Tracker</span>
          <span class="mw-meta">${doneToday}/${habitList.length} hari ini</span>
        </div>
        <div class="mw-habit-list">
          ${habitList
            .map((h) => {
              const checked = Boolean(h.days[todayIdx]);
              return `<div class="mw-habit-row" data-whabit-id="${escapeHtml(h.id)}">
                <button type="button" class="mw-check${checked ? " is-checked" : ""}" data-wact="habit-toggle" aria-label="Centang habit hari ini">${checked ? "✓" : ""}</button>
                <div class="mw-habit-col">
                  <span class="mw-habit-name${checked ? " is-done" : ""}">${escapeHtml(h.name)}</span>
                  <div class="mw-habit-days">
                    ${dayLabels
                      .map(
                        (dl, i) =>
                          `<span class="mw-hday${h.days[i] ? " on" : ""}${i === todayIdx ? " now" : ""}">${dl}</span>`,
                      )
                      .join("")}
                  </div>
                </div>
              </div>`;
            })
            .join("")}
        </div>
        <form class="mw-todo-form" data-wform="habit">
          <input type="text" name="name" placeholder="Tambah kebiasaan baru…" maxlength="60" autocomplete="off" />
          <button type="submit" aria-label="Tambah habit">＋</button>
        </form>
      </article>`);
    } else if (wid === "flashcard") {
      const safeIdx = flashcards.length > 0 ? flashcardIdx % flashcards.length : 0;
      const card = flashcards[safeIdx];
      const masteredCount = flashcards.filter((c) => c.mastered).length;
      cards.push(`<article class="mw-card mw-span-2" data-widget="flashcard">
        <div class="mw-head">
          <span class="mw-title">Flashcard · Active Recall</span>
          <span class="mw-meta">${masteredCount}/${flashcards.length} paham</span>
        </div>
        ${
          card
            ? `<button type="button" class="mw-fc-box${flashcardFlipped ? " flipped" : ""}" data-wact="fc-flip">
                <span class="mw-fc-tag">${escapeHtml(card.tag)} · ${flashcardFlipped ? "Jawaban" : "Pertanyaan"}</span>
                <span class="mw-fc-text">${escapeHtml(flashcardFlipped ? card.a : card.q)}</span>
                <span class="mw-fc-hint">${flashcardFlipped ? "Ketuk untuk kembali ke pertanyaan" : "Ketuk kartu untuk lihat jawaban"}</span>
              </button>
              <div class="mw-fc-acts">
                <button type="button" class="mw-btn-ghost" data-wact="fc-prev">←</button>
                <button type="button" class="${card.mastered ? "mw-btn-primary" : "mw-btn-ghost"}" data-wact="fc-master">${card.mastered ? "✓ Paham" : "Tandai paham"}</button>
                <button type="button" class="mw-btn-ghost" data-wact="fc-next">Berikutnya →</button>
              </div>`
            : `<div class="mw-muted">Belum ada kartu flashcard.</div>`
        }
      </article>`);
    } else if (wid === "countdown") {
      cards.push(`<article class="mw-card mw-span-2" data-widget="countdown">
        <div class="mw-head">
          <span class="mw-title">Hitung Mundur Target</span>
          <span class="mw-meta">${countdowns.length} target</span>
        </div>
        <div class="mw-cd-grid">
          ${countdowns
            .map((cd) => {
              const d = daysUntilIso(cd.date);
              const label = d > 0 ? `H-${d}` : d === 0 ? "Hari ini" : `H+${Math.abs(d)}`;
              return `<div class="mw-cd-tile">
                <span class="mw-cd-num">${label}</span>
                <span class="mw-cd-title">${escapeHtml(cd.title)}</span>
                <span class="mw-cd-date">${escapeHtml(formatDueDateShort(cd.date))}</span>
              </div>`;
            })
            .join("")}
        </div>
      </article>`);
    } else if (wid === "graphpulse") {
      const scopes = listProjectScopes(visible).slice(0, 3);
      cards.push(`<article class="mw-card mw-span-2" data-widget="graphpulse">
        <div class="mw-head">
          <span class="mw-title">Peta & Relasi Project</span>
          <button type="button" class="mw-link-btn" data-wact="open-graph">Buka Graph →</button>
        </div>
        <div class="mw-gp-list">
          ${
            scopes.length === 0
              ? `<div class="mw-muted">Belum ada project aktif.</div>`
              : scopes
                  .map((entry) => {
                    const proj = entry.page;
                    const count = entry.childCount + 1;
                    return `<button type="button" class="mw-gp-row" data-wact="open-graph-proj" data-proj="${proj.id}">
                      <span class="m-row-ico">${mPageIconHtml(proj)}</span>
                      <span class="mw-gp-title">${escapeHtml(proj.title.trim() || "Tanpa judul")}</span>
                      <span class="mw-gp-cnt">${count} hal</span>
                    </button>`;
                  })
                  .join("")
          }
        </div>
      </article>`);
    } else if (wid === "stats") {
      const doneCount = quickTodos.filter((t) => t.done).length;
      const days = ["S", "S", "R", "K", "J", "S", "M"];
      const todayIdx = (new Date().getDay() + 6) % 7;
      cards.push(`<article class="mw-card mw-span-2" data-widget="stats">
        <div class="mw-head">
          <span class="mw-title">Streak & Ringkasan</span>
          <span class="mw-meta">${visible.length} halaman</span>
        </div>
        <div class="mw-stats-row">
          <div class="mw-stat-box"><span class="mw-stat-val">${doneCount}</span><span class="mw-stat-lbl">Tugas selesai</span></div>
          <div class="mw-stat-box"><span class="mw-stat-val">${focusSessionsToday}</span><span class="mw-stat-lbl">Sesi fokus</span></div>
          <div class="mw-streak-dots">
            ${days
              .map(
                (d, i) =>
                  `<span class="mw-sdot${i === todayIdx ? " today" : i < todayIdx ? " done" : ""}" title="${d}">${d}</span>`,
              )
              .join("")}
          </div>
        </div>
      </article>`);
    }
  }

  return `<section class="m-sec m-sec-widgets">
    <div class="m-sec-bar">
      <button type="button" class="m-sec-toggle" data-msec="widgets" aria-expanded="${!mWidgetsCollapsed}">
        <span>Widget</span>
        <span class="m-sec-chev${mWidgetsCollapsed ? " collapsed" : ""}">${ICONS.chevronDown}</span>
      </button>
      <button type="button" class="mw-manage-btn" data-wact="open-gallery">＋ Atur</button>
    </div>
    ${
      mWidgetsCollapsed
        ? ""
        : cards.length > 0
          ? `<div class="mw-grid">${cards.join("")}</div>`
          : `<div class="m-empty-note">Belum ada widget aktif. Ketuk <b>＋ Atur</b> untuk menambahkan.</div>`
    }
  </section>`;
}

function openMobileWidgetGallery(): void {
  mSheetKind = "widgets";
  mSheetTargetId = "";
  mobileSheetBodyEl.innerHTML = `
    <div class="m-sheet-head">
      <div class="m-sheet-col">
        <span class="m-sheet-title">Galeri Widget Ennoia</span>
        <span class="m-sheet-sub">Pilih widget yang tampil di Beranda Android</span>
      </div>
    </div>
    <div class="m-sheet-list">
      ${MOBILE_WIDGET_CATALOG.map((w) => {
        const active = enabledWidgets.includes(w.id);
        return `<button type="button" class="mw-gal-row${active ? " active" : ""}" data-msact="toggle-widget" data-wid="${w.id}">
          <div class="mw-gal-info">
            <div class="mw-gal-top">
              <span class="mw-gal-title">${escapeHtml(w.title)}</span>
              <span class="mw-gal-size">${w.size}</span>
            </div>
            <span class="mw-gal-desc">${escapeHtml(w.desc)}</span>
          </div>
          <span class="mw-switch${active ? " on" : ""}" aria-hidden="true"><span></span></span>
        </button>`;
      }).join("")}
    </div>`;
  mobileActionSheetEl.hidden = false;
}

function isMobileViewport(): boolean {
  return window.innerWidth <= 768;
}

function setMobileSidebarOpen(open: boolean): void {
  app.classList.toggle("mobile-side-open", open);
  mobileBackdropEl.hidden = !open;
}

function setMobileView(view: "hub" | "reader"): void {
  mInReader = view === "reader";
  app.classList.toggle("m-in-reader", mInReader);
  if (view === "hub") {
    renderMobileHub();
  }
}

function mPageIconHtml(page: PageMeta): string {
  const icon = (page.icon || "").trim();
  if (!icon || icon === "📄" || icon === "📝") {
    if (page.kind === "db") return `<span class="m-ico-svg">${ICONS.database}</span>`;
    if (page.kind === "map") return `<span class="m-ico-svg">${ICONS.map}</span>`;
    return `<span class="m-ico-svg">${ICONS.pageDoc}</span>`;
  }
  if (page.kind === "db" && icon === "🗂️") return `<span class="m-ico-svg">${ICONS.database}</span>`;
  if (page.kind === "map" && icon === "🗺️") return `<span class="m-ico-svg">${ICONS.map}</span>`;
  return `<span class="m-ico-emoji">${escapeHtml(icon)}</span>`;
}

function mRenderTreeNodes(parentId: string | null, level: number, visible: PageMeta[]): string {
  return sortPages(visible.filter((p) => p.parentId === parentId))
    .map((page) => {
      const children = visible.filter((c) => c.parentId === page.id);
      const hasKids = children.length > 0;
      const open = expanded.has(page.id);
      const title = escapeHtml(page.title.trim() || "Tanpa judul");
      const indent = Math.min(level, 4) * 20;
      const row = `<div class="m-row" data-mid="${page.id}" style="--m-indent:${indent}px">
        <button type="button" class="m-row-chev${hasKids ? "" : " leaf"}${open ? " open" : ""}" data-mact="toggle" aria-label="${hasKids ? (open ? "Tutup sub-halaman" : "Buka sub-halaman") : ""}"${hasKids ? "" : ' tabindex="-1"'}>${hasKids ? ICONS.chevronRight : ""}</button>
        <button type="button" class="m-row-main" data-mact="open">
          <span class="m-row-ico">${mPageIconHtml(page)}</span>
          <span class="m-row-title">${title}</span>
        </button>
        <div class="m-row-acts">
          <button type="button" class="m-row-btn" data-mact="more" aria-label="Opsi halaman">${ICONS.dots}</button>
          <button type="button" class="m-row-btn" data-mact="add-child" aria-label="Tambah sub-halaman">${ICONS.plus}</button>
        </div>
      </div>`;
      return hasKids && open ? row + mRenderTreeNodes(page.id, level + 1, visible) : row;
    })
    .join("");
}

function renderMobileHub(): void {
  if (!mobileHubScrollEl) return;
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const recents = [...visible]
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, 10);
  const favorites = visible.filter((p) => p.favorite);
  const trashedCount = pages.filter((p) => p.trashed).length;
  const secs =
    sections.length > 0
      ? sections
      : [{ id: "pribadi", name: "Pribadi", position: 1, collapsed: false }];

  // Sync top avatar & indicator dots
  mobileAvatarDotEl.hidden = !cloudUser;
  mobileAvatarDotEl.classList.toggle("syncing", cloudSyncing);
  mobileCloudDotEl.hidden = !cloudUser && !cloudSyncing;
  mobileCloudDotEl.classList.toggle("syncing", cloudSyncing);

  const recentsHtml =
    recents.length > 0
      ? `<section class="m-sec m-sec-recents">
          <button type="button" class="m-sec-toggle" data-msec="recents" aria-expanded="${!mRecentsCollapsed}">
            <span>Terbaru</span>
            <span class="m-sec-chev${mRecentsCollapsed ? " collapsed" : ""}">${ICONS.chevronDown}</span>
          </button>
          ${
            mRecentsCollapsed
              ? ""
              : `<div class="m-recents-strip" role="list">
                  ${recents
                    .map((p) => {
                      const title = escapeHtml(p.title.trim() || "Tanpa judul");
                      const bandClass = p.kind === "db" ? " is-db" : p.kind === "map" ? " is-map" : "";
                      return `<button type="button" class="m-rcard" data-mopen="${p.id}" role="listitem">
                        <div class="m-rcard-band${bandClass}"></div>
                        <div class="m-rcard-ico">${mPageIconHtml(p)}</div>
                        <div class="m-rcard-title">${title}</div>
                      </button>`;
                    })
                    .join("")}
                </div>`
          }
        </section>`
      : "";

  const favHtml =
    favorites.length > 0
      ? `<section class="m-sec">
          <div class="m-sec-bar">
            <button type="button" class="m-sec-toggle" data-msec="favs" aria-expanded="${!mFavCollapsed}">
              <span>Favorit</span>
              <span class="m-sec-chev${mFavCollapsed ? " collapsed" : ""}">${ICONS.chevronDown}</span>
            </button>
          </div>
          ${
            mFavCollapsed
              ? ""
              : `<div class="m-tree">
                  ${favorites
                    .map(
                      (p) => `<div class="m-row" data-mid="${p.id}" style="--m-indent:0px">
                        <span class="m-row-chev leaf"></span>
                        <button type="button" class="m-row-main" data-mact="open">
                          <span class="m-row-ico">${mPageIconHtml(p)}</span>
                          <span class="m-row-title">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
                        </button>
                        <div class="m-row-acts">
                          <button type="button" class="m-row-btn" data-mact="more" aria-label="Opsi halaman">${ICONS.dots}</button>
                        </div>
                      </div>`,
                    )
                    .join("")}
                </div>`
          }
        </section>`
      : "";

  const sectionsHtml = secs
    .map((sec) => {
      const roots = sortPages(
        visible.filter((p) => p.parentId === null && effectiveSectionId(p) === sec.id),
      );
      const treeHtml = sec.collapsed
        ? ""
        : roots
            .map((page) => {
              const children = visible.filter((c) => c.parentId === page.id);
              const hasKids = children.length > 0;
              const open = expanded.has(page.id);
              const title = escapeHtml(page.title.trim() || "Tanpa judul");
              const row = `<div class="m-row" data-mid="${page.id}" style="--m-indent:0px">
                <button type="button" class="m-row-chev${hasKids ? "" : " leaf"}${open ? " open" : ""}" data-mact="toggle" aria-label="${hasKids ? (open ? "Tutup sub-halaman" : "Buka sub-halaman") : ""}"${hasKids ? "" : ' tabindex="-1"'}>${hasKids ? ICONS.chevronRight : ""}</button>
                <button type="button" class="m-row-main" data-mact="open">
                  <span class="m-row-ico">${mPageIconHtml(page)}</span>
                  <span class="m-row-title">${title}</span>
                </button>
                <div class="m-row-acts">
                  <button type="button" class="m-row-btn" data-mact="more" aria-label="Opsi halaman">${ICONS.dots}</button>
                  <button type="button" class="m-row-btn" data-mact="add-child" aria-label="Tambah sub-halaman">${ICONS.plus}</button>
                </div>
              </div>`;
              return hasKids && open ? row + mRenderTreeNodes(page.id, 1, visible) : row;
            })
            .join("");

      return `<section class="m-sec" data-msec-id="${escapeHtml(sec.id)}">
        <div class="m-sec-bar">
          <button type="button" class="m-sec-toggle" data-msec-toggle="${escapeHtml(sec.id)}" aria-expanded="${!sec.collapsed}">
            <span>${escapeHtml(sec.name)}</span>
            <span class="m-sec-chev${sec.collapsed ? " collapsed" : ""}">${ICONS.chevronDown}</span>
          </button>
          <div class="m-sec-acts">
            <button type="button" class="m-row-btn" data-msec-more="${escapeHtml(sec.id)}" aria-label="Opsi grup">${ICONS.dots}</button>
            <button type="button" class="m-row-btn" data-msec-add="${escapeHtml(sec.id)}" aria-label="Halaman baru di grup ini">${ICONS.plus}</button>
          </div>
        </div>
        ${
          sec.collapsed
            ? ""
            : `<div class="m-tree">${treeHtml || `<div class="m-empty-note">Belum ada halaman di grup ini. Ketuk ＋ untuk membuat.</div>`}</div>`
        }
      </section>`;
    })
    .join("");

  const footerHtml = `<div class="m-hub-foot">
    <button type="button" class="m-foot-link" data-mfoot="trash">
      <span class="m-ico-svg">${ICONS.trash}</span>
      <span>Sampah${trashedCount > 0 ? ` (${trashedCount})` : ""}</span>
    </button>
  </div>`;

  const widgetsHtml = renderMobileWidgetsSection(visible);
  mobileHubScrollEl.innerHTML = recentsHtml + widgetsHtml + favHtml + sectionsHtml + footerHtml;
}

// Mobile Hub Top Pill Navigation
mobileHubEl.querySelector(".m-nav-pills")?.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-mtab]");
  if (!btn) return;
  const tab = btn.dataset.mtab;
  if (tab === "home") {
    setMobileView("hub");
    mobileHubScrollEl.scrollTo({ top: 0, behavior: "smooth" });
  } else if (tab === "graph") {
    setMobileView("reader");
    void openGlobalGraph();
  } else if (tab === "library") {
    setMobileView("reader");
    void openLibrary();
  } else if (tab === "cloud") {
    openAuthModal();
  }
});

mobileAvatarBtn.addEventListener("click", () => openMobileWorkspaceSheet());

// Mobile Hub Content Clicks
mobileHubScrollEl.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;

  const openCard = t.closest<HTMLElement>("[data-mopen]")?.dataset.mopen;
  if (openCard) {
    setMobileView("reader");
    void openPage(openCard);
    return;
  }

  const secToggleKind = t.closest<HTMLElement>("[data-msec]")?.dataset.msec;
  if (secToggleKind === "recents") {
    mRecentsCollapsed = !mRecentsCollapsed;
    localStorage.setItem("ennoia.m.recentsCol", mRecentsCollapsed ? "1" : "0");
    renderMobileHub();
    return;
  }
  if (secToggleKind === "widgets") {
    mWidgetsCollapsed = !mWidgetsCollapsed;
    localStorage.setItem("ennoia.m.widgetsCol", mWidgetsCollapsed ? "1" : "0");
    renderMobileHub();
    return;
  }
  if (secToggleKind === "favs") {
    mFavCollapsed = !mFavCollapsed;
    localStorage.setItem("ennoia.m.favCol", mFavCollapsed ? "1" : "0");
    renderMobileHub();
    return;
  }

  const wactEl = t.closest<HTMLElement>("[data-wact]");
  if (wactEl) {
    const wact = wactEl.dataset.wact;
    if (wact === "open-gallery") {
      openMobileWidgetGallery();
      return;
    }
    if (wact === "df-toggle") {
      dailyFocusDone = !dailyFocusDone;
      localStorage.setItem("ennoia.m.dailyFocusDone", dailyFocusDone ? "1" : "0");
      renderMobileHub();
      return;
    }
    if (wact === "habit-toggle") {
      const hid = wactEl.closest<HTMLElement>("[data-whabit-id]")?.dataset.whabitId;
      const h = habitList.find((x) => x.id === hid);
      if (h) {
        const todayIdx = (new Date().getDay() + 6) % 7;
        h.days[todayIdx] = !h.days[todayIdx];
        saveHabits();
        renderMobileHub();
      }
      return;
    }
    if (wact === "fc-flip") {
      flashcardFlipped = !flashcardFlipped;
      renderMobileHub();
      return;
    }
    if (wact === "fc-next") {
      flashcardIdx = (flashcardIdx + 1) % Math.max(1, flashcards.length);
      flashcardFlipped = false;
      renderMobileHub();
      return;
    }
    if (wact === "fc-prev") {
      flashcardIdx = (flashcardIdx - 1 + Math.max(1, flashcards.length)) % Math.max(1, flashcards.length);
      flashcardFlipped = false;
      renderMobileHub();
      return;
    }
    if (wact === "fc-master") {
      const card = flashcards[flashcardIdx % Math.max(1, flashcards.length)];
      if (card) {
        card.mastered = !card.mastered;
        saveFlashcards();
        renderMobileHub();
      }
      return;
    }
    if (wact === "open-graph") {
      setMobileView("reader");
      void openGlobalGraph();
      return;
    }
    if (wact === "open-graph-proj") {
      const pid = wactEl.dataset.proj ?? null;
      setMobileView("reader");
      void openGlobalGraph({ projectId: pid });
      return;
    }
    if (wact === "todo-toggle") {
      const tid = wactEl.closest<HTMLElement>("[data-wtodo-id]")?.dataset.wtodoId;
      const item = quickTodos.find((x) => x.id === tid);
      if (item) {
        item.done = !item.done;
        saveQuickTodos();
        renderMobileHub();
      }
      return;
    }
    if (wact === "todo-del") {
      const tid = wactEl.closest<HTMLElement>("[data-wtodo-id]")?.dataset.wtodoId;
      quickTodos = quickTodos.filter((x) => x.id !== tid);
      saveQuickTodos();
      renderMobileHub();
      return;
    }
    if (wact === "focus-preset") {
      const min = Number(wactEl.dataset.min || 25);
      stopFocusTimer();
      focusPresetMin = min;
      focusRemainingSec = min * 60;
      renderMobileHub();
      return;
    }
    if (wact === "focus-toggle") {
      toggleFocusTimer();
      return;
    }
    if (wact === "focus-reset") {
      stopFocusTimer();
      focusRemainingSec = focusPresetMin * 60;
      renderMobileHub();
      return;
    }
    if (wact === "qnote-save") {
      const text = quickNoteDraft.trim();
      if (!text) {
        toast("Tulis catatan dulu sebelum menyimpan");
        return;
      }
      void (async () => {
        const page = await createPage(null);
        if (!page) {
          toast("Mode preview baca-saja — catatan tersimpan lokal di widget");
          return;
        }
        const firstLine = text.split(/\r?\n/)[0].slice(0, 80);
        await api.renamePage(page.id, firstLine || "Catatan Cepat");
        const lines = text.split(/\r?\n/).filter(Boolean);
        await api.saveBlocks(
          page.id,
          lines.map((l) => ({ ...newBlock("paragraph"), content: l })),
        );
        quickNoteDraft = "";
        localStorage.setItem("ennoia.m.quickNote", "");
        pages = await api.listPages();
        renderSidebar();
        setMobileView("reader");
        await openPage(page.id);
        toast("Disimpan menjadi halaman baru");
      })();
      return;
    }
  }

  const secToggleId = t.closest<HTMLElement>("[data-msec-toggle]")?.dataset.msecToggle;
  if (secToggleId) {
    const sec = sections.find((s) => s.id === secToggleId);
    if (sec) {
      sec.collapsed = !sec.collapsed;
      void api.setSectionCollapsed(sec.id, sec.collapsed);
      renderMobileHub();
      renderSidebar();
    }
    return;
  }

  const secAddId = t.closest<HTMLElement>("[data-msec-add]")?.dataset.msecAdd;
  if (secAddId) {
    void (async () => {
      const page = await createPage(null);
      if (!page) return;
      await api.setPageSection(page.id, secAddId);
      const meta = pages.find((p) => p.id === page.id);
      if (meta) meta.sectionId = secAddId;
      setMobileView("reader");
      showPage(page, true);
    })();
    return;
  }

  const secMoreId = t.closest<HTMLElement>("[data-msec-more]")?.dataset.msecMore;
  if (secMoreId) {
    openMobileSectionSheet(secMoreId);
    return;
  }

  if (t.closest("[data-mfoot='trash']")) {
    openMobileTrashSheet();
    return;
  }

  const row = t.closest<HTMLElement>(".m-row");
  if (!row) return;
  const pageId = row.dataset.mid ?? "";
  if (!pageId) return;
  const act = t.closest<HTMLElement>("[data-mact]")?.dataset.mact;
  if (act === "toggle") {
    if (expanded.has(pageId)) expanded.delete(pageId);
    else expanded.add(pageId);
    persistExpanded();
    renderMobileHub();
    renderSidebar();
  } else if (act === "open") {
    setMobileView("reader");
    void openPage(pageId);
  } else if (act === "more") {
    openMobilePageSheet(pageId);
  } else if (act === "add-child") {
    void (async () => {
      const page = await createPage(pageId);
      if (page) {
        setMobileView("reader");
        showPage(page, true);
      } else {
        toast("Gagal membuat sub-halaman");
      }
    })();
  }
});

mobileHubScrollEl.addEventListener("submit", (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>("[data-wform]");
  if (!form) return;
  e.preventDefault();
  if (form.dataset.wform === "todo") {
    const input = form.querySelector<HTMLInputElement>("input[name='text']");
    const txt = (input?.value ?? "").trim();
    if (!txt) return;
    quickTodos = [{ id: uid(), text: txt, done: false }, ...quickTodos];
    saveQuickTodos();
    renderMobileHub();
  } else if (form.dataset.wform === "habit") {
    const input = form.querySelector<HTMLInputElement>("input[name='name']");
    const name = (input?.value ?? "").trim();
    if (!name) return;
    habitList = [...habitList, { id: uid(), name, days: [false, false, false, false, false, false, false] }];
    saveHabits();
    renderMobileHub();
  }
});

mobileHubScrollEl.addEventListener("input", (e) => {
  const t = e.target as HTMLElement;
  const ta = t.closest<HTMLTextAreaElement>("[data-wqnote]");
  if (ta) {
    quickNoteDraft = ta.value;
    localStorage.setItem("ennoia.m.quickNote", quickNoteDraft);
    return;
  }
  const df = t.closest<HTMLInputElement>("[data-wdf]");
  if (df) {
    dailyFocusText = df.value;
    localStorage.setItem("ennoia.m.dailyFocusText", dailyFocusText);
  }
});

// Mobile Bottom Thumb Dock
function openMobileSearch(): void {
  mobileSearchSheetEl.hidden = false;
  mobileSearchInputEl.value = "";
  mobileSearchClearBtn.hidden = true;
  renderMobileSearchResults("", []);
  setTimeout(() => mobileSearchInputEl.focus(), 40);
}

function closeMobileSearch(): void {
  mobileSearchSheetEl.hidden = true;
  mobileSearchInputEl.blur();
}

function renderMobileSearchResults(query: string, hits: SearchHit[]): void {
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const q = query.trim();
  if (!q) {
    const recents = [...visible].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)).slice(0, 12);
    mobileSearchBodyEl.innerHTML =
      `<div class="m-search-label">Baru dibuka</div>` +
      recents
        .map(
          (p) => `<button type="button" class="m-srow" data-msearch-open="${p.id}">
            <span class="m-row-ico">${mPageIconHtml(p)}</span>
            <span class="m-srow-col">
              <span class="m-srow-title">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
              <span class="m-srow-sub">${escapeHtml(formatRelativeTimeId(p.updatedAt ?? 0))}</span>
            </span>
          </button>`,
        )
        .join("");
    return;
  }
  const lower = q.toLowerCase();
  const seen = new Set<string>();
  const items: Array<{ page: PageMeta; snippet: string }> = [];
  for (const h of hits) {
    const p = pages.find((x) => x.id === h.page.id) ?? h.page;
    if (!isPageVisible(pages, p) || seen.has(p.id)) continue;
    seen.add(p.id);
    items.push({ page: p, snippet: h.inTitle ? "" : h.snippet });
  }
  for (const p of visible) {
    if (seen.has(p.id)) continue;
    if ((p.title.trim() || "Tanpa judul").toLowerCase().includes(lower)) {
      seen.add(p.id);
      items.push({ page: p, snippet: "" });
    }
  }
  if (items.length === 0) {
    mobileSearchBodyEl.innerHTML = `<div class="m-empty-note">Tidak ada hasil untuk "${escapeHtml(q)}".</div>`;
    return;
  }
  mobileSearchBodyEl.innerHTML =
    `<div class="m-search-label">${items.length} hasil ditemukan</div>` +
    items
      .slice(0, 40)
      .map(
        ({ page, snippet }) => `<button type="button" class="m-srow" data-msearch-open="${page.id}">
          <span class="m-row-ico">${mPageIconHtml(page)}</span>
          <span class="m-srow-col">
            <span class="m-srow-title">${escapeHtml(page.title.trim() || "Tanpa judul")}</span>
            ${snippet ? `<span class="m-srow-snip">${highlightSnippet(snippet, q)}</span>` : ""}
          </span>
        </button>`,
      )
      .join("");
}

mobileDockSearchBtn.addEventListener("click", openMobileSearch);
mobileDockBarBtn.addEventListener("click", openMobileSearch);
mobileDockNewBtn.addEventListener("click", () => {
  void (async () => {
    const page = await createPage(null);
    if (page) {
      setMobileView("reader");
      showPage(page, true);
    } else {
      toast("Gagal membuat halaman baru");
    }
  })();
});
mobileSearchBackBtn.addEventListener("click", closeMobileSearch);
mobileSearchClearBtn.addEventListener("click", () => {
  mobileSearchInputEl.value = "";
  mobileSearchClearBtn.hidden = true;
  renderMobileSearchResults("", []);
  mobileSearchInputEl.focus();
});
mobileSearchInputEl.addEventListener("input", () => {
  const q = mobileSearchInputEl.value;
  mobileSearchClearBtn.hidden = !q;
  if (mSearchTimer !== null) clearTimeout(mSearchTimer);
  if (!q.trim()) {
    renderMobileSearchResults("", []);
    return;
  }
  renderMobileSearchResults(q, []);
  mSearchTimer = window.setTimeout(() => {
    mSearchTimer = null;
    void api
      .searchPages(q.trim())
      .then((hits) => {
        if (mobileSearchInputEl.value === q) renderMobileSearchResults(q, hits);
      })
      .catch(() => {});
  }, 140);
});
mobileSearchBodyEl.addEventListener("click", (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>("[data-msearch-open]")?.dataset.msearchOpen;
  if (!id) return;
  closeMobileSearch();
  setMobileView("reader");
  void openPage(id);
});

// Mobile Bottom Sheets (Page Actions, Workspace/Theme, Section, Trash)
function closeMobileSheet(): void {
  mobileActionSheetEl.hidden = true;
  mSheetKind = null;
  mSheetTargetId = "";
}

function openMobilePageSheet(pageId: string): void {
  const meta = pages.find((p) => p.id === pageId);
  if (!meta) return;
  mSheetKind = "page";
  mSheetTargetId = pageId;
  const title = meta.title.trim() || "Tanpa judul";
  mobileSheetBodyEl.innerHTML = `
    <div class="m-sheet-head">
      <span class="m-row-ico">${mPageIconHtml(meta)}</span>
      <span class="m-sheet-title">${escapeHtml(title)}</span>
    </div>
    <form id="m-rename-form" class="m-sheet-rename">
      <input type="text" name="title" value="${escapeHtml(meta.title)}" placeholder="Judul halaman…" maxlength="200" autocomplete="off" />
      <button type="submit" class="m-sheet-save">Simpan</button>
    </form>
    <div class="m-sheet-list">
      <button type="button" class="m-sheet-item" data-msact="add-child"><span class="m-ico-svg">${ICONS.plus}</span><span>Tambah sub-halaman</span></button>
      <button type="button" class="m-sheet-item" data-msact="favorite"><span class="m-ico-svg">${meta.favorite ? ICONS.starFilled : ICONS.star}</span><span>${meta.favorite ? "Hapus dari favorit" : "Tambahkan ke favorit"}</span></button>
      <button type="button" class="m-sheet-item" data-msact="graph"><span class="m-ico-svg">${ICONS.graph}</span><span>Lihat di Graph Project</span></button>
      <button type="button" class="m-sheet-item" data-msact="duplicate"><span class="m-ico-svg">${ICONS.duplicate}</span><span>Duplikat halaman</span></button>
      <button type="button" class="m-sheet-item danger" data-msact="trash"><span class="m-ico-svg">${ICONS.trash}</span><span>Pindahkan ke sampah</span></button>
    </div>`;
  mobileActionSheetEl.hidden = false;
}

function openMobileWorkspaceSheet(): void {
  mSheetKind = "workspace";
  mSheetTargetId = "";
  const isDark = document.documentElement.dataset.theme === "dark";
  const email = cloudUser?.email ?? "";
  mobileSheetBodyEl.innerHTML = `
    <div class="m-sheet-head">
      <span class="m-ws-logo">${ICONS.ennoiaLogo}</span>
      <div class="m-sheet-col">
        <span class="m-sheet-title">${escapeHtml(localProfile.name.trim() || email || "ἔννοια Workspace")}</span>
        <span class="m-sheet-sub">${cloudUser ? "Terhubung ke Supabase Cloud" : "Mode lokal offline · Ketuk untuk masuk Cloud"}</span>
      </div>
    </div>
    <div class="m-sheet-list">
      <button type="button" class="m-sheet-item" data-msact="open-settings"><span class="m-ico-svg">${ICONS.settings}</span><span>Pengaturan (Settings)</span></button>
      <button type="button" class="m-sheet-item" data-msact="local-profile"><span class="m-ico-svg">${ICONS.home}</span><span>Profil, Ulang Tahun & Tema Awal</span></button>
      <button type="button" class="m-sheet-item" data-msact="cloud"><span class="m-ico-svg">${ICONS.cloud}</span><span>${cloudUser ? "Akun & Sinkronisasi Cloud" : "Masuk / Daftar Akun Cloud"}</span></button>
      ${cloudUser ? `<button type="button" class="m-sheet-item" data-msact="sync-now"><span class="m-ico-svg">${ICONS.history}</span><span>Sinkronkan sekarang</span></button>` : ""}
      <button type="button" class="m-sheet-item" data-msact="theme-chalk"><span class="m-ico-svg">${ICONS.sun}</span><span>Warm Chalk (Kertas Hangat)${!isDark && lightStyleId === "chalk" ? " · Aktif" : ""}</span></button>
      <button type="button" class="m-sheet-item" data-msact="theme-graphite"><span class="m-ico-svg">${ICONS.moon}</span><span>Gelap Matte (Graphite)${isDark && darkStyleId === "graphite" ? " · Aktif" : ""}</span></button>
      <button type="button" class="m-sheet-item" data-msact="theme-amoled"><span class="m-ico-svg">${ICONS.moon}</span><span>Gelap OLED Hitam Pekat${isDark && darkStyleId === "amoled" ? " · Aktif" : ""}</span></button>
      <button type="button" class="m-sheet-item" data-msact="theme-light"><span class="m-ico-svg">${ICONS.sun}</span><span>Mode Terang${!isDark ? " · Aktif" : ""}</span></button>
      <button type="button" class="m-sheet-item" data-msact="new-db"><span class="m-ico-svg">${ICONS.database}</span><span>Buat Database baru</span></button>
      <button type="button" class="m-sheet-item" data-msact="new-map"><span class="m-ico-svg">${ICONS.map}</span><span>Buat Peta Relasi baru</span></button>
      <button type="button" class="m-sheet-item" data-msact="trash-open"><span class="m-ico-svg">${ICONS.trash}</span><span>Buka Sampah</span></button>
      <button type="button" class="m-sheet-item" data-msact="voice"><span class="m-ico-svg" aria-hidden="true">🎧</span><span>Voice English — latihan suara</span></button>
    </div>`;
  mobileActionSheetEl.hidden = false;
}

function openMobileSectionSheet(secId: string): void {
  const sec = sections.find((s) => s.id === secId);
  if (!sec) return;
  mSheetKind = "section";
  mSheetTargetId = secId;
  mobileSheetBodyEl.innerHTML = `
    <div class="m-sheet-head">
      <span class="m-sheet-title">${escapeHtml(sec.name)}</span>
    </div>
    <div class="m-sheet-list">
      <button type="button" class="m-sheet-item" data-msact="sec-new-page"><span class="m-ico-svg">${ICONS.compose}</span><span>Halaman baru di grup ini</span></button>
      <button type="button" class="m-sheet-item" data-msact="new-db"><span class="m-ico-svg">${ICONS.database}</span><span>Database baru</span></button>
      <button type="button" class="m-sheet-item" data-msact="new-map"><span class="m-ico-svg">${ICONS.map}</span><span>Peta Relasi baru</span></button>
      <button type="button" class="m-sheet-item" data-msact="new-section"><span class="m-ico-svg">${ICONS.plus}</span><span>Buat grup pembatas baru</span></button>
    </div>`;
  mobileActionSheetEl.hidden = false;
}

function openMobileTrashSheet(): void {
  mSheetKind = "trash";
  mSheetTargetId = "";
  const trashed = sortPages(pages.filter((p) => p.trashed));
  mobileSheetBodyEl.innerHTML = `
    <div class="m-sheet-head">
      <span class="m-ico-svg">${ICONS.trash}</span>
      <span class="m-sheet-title">Sampah (${trashed.length})</span>
    </div>
    <div class="m-sheet-list">
      ${
        trashed.length === 0
          ? `<div class="m-empty-note">Sampah kosong.</div>`
          : trashed
              .map(
                (p) => `<div class="m-trash-row" data-mtrash-id="${p.id}">
                  <span class="m-row-ico">${mPageIconHtml(p)}</span>
                  <span class="m-row-title">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
                  <button type="button" class="m-trash-btn" data-msact="restore" data-tid="${p.id}">Pulihkan</button>
                </div>`,
              )
              .join("")
      }
    </div>`;
  mobileActionSheetEl.hidden = false;
}

mobileActionSheetEl.addEventListener("click", (e) => {
  if (e.target === mobileActionSheetEl) {
    closeMobileSheet();
    return;
  }
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-msact]");
  if (!btn) return;
  const act = btn.dataset.msact ?? "";
  const kind = mSheetKind;
  const targetId = mSheetTargetId;

  if (act === "restore") {
    const tid = btn.dataset.tid ?? "";
    if (tid) {
      void restorePage(tid).then(() => openMobileTrashSheet());
    }
    return;
  }

  if (act === "toggle-widget") {
    const wid = btn.dataset.wid as MobileWidgetId | undefined;
    if (wid) {
      if (enabledWidgets.includes(wid)) {
        enabledWidgets = enabledWidgets.filter((x) => x !== wid);
      } else {
        enabledWidgets = [...enabledWidgets, wid];
      }
      saveEnabledWidgets();
      renderMobileHub();
      openMobileWidgetGallery();
    }
    return;
  }

  closeMobileSheet();

  if (kind === "page" && targetId) {
    if (act === "add-child") {
      void (async () => {
        const page = await createPage(targetId);
        if (page) {
          setMobileView("reader");
          showPage(page, true);
        }
      })();
      return;
    }
    if (act === "favorite") {
      void toggleFavorite(targetId);
      return;
    }
    if (act === "graph") {
      setMobileView("reader");
      void openGlobalGraph({ focusPageId: targetId });
      return;
    }
    if (act === "duplicate") {
      void duplicatePage(targetId);
      return;
    }
    if (act === "trash") {
      void trashPage(targetId);
      return;
    }
  }

  if (act === "open-settings") openSettings("profile");
  else if (act === "local-profile") openOnboarding(true);
  else if (act === "cloud") openAuthModal();
  else if (act === "sync-now") void runCloudSync("both");
  else if (act === "theme-chalk") setLightStyle("chalk");
  else if (act === "theme-graphite") setDarkStyle("graphite");
  else if (act === "theme-amoled") setDarkStyle("amoled");
  else if (act === "theme-light") setThemeMode("light");
  else if (act === "new-db") {
    setMobileView("reader");
    void createDatabasePage();
  } else if (act === "new-map") {
    setMobileView("reader");
    void createMapPage(null);
  } else if (act === "trash-open") {
    openMobileTrashSheet();
  } else if (act === "voice") {
    voice?.toggle();
  } else if (act === "sec-new-page" && targetId) {
    void (async () => {
      const page = await createPage(null);
      if (!page) return;
      await api.setPageSection(page.id, targetId);
      const meta = pages.find((p) => p.id === page.id);
      if (meta) meta.sectionId = targetId;
      setMobileView("reader");
      showPage(page, true);
    })();
  } else if (act === "new-section") {
    void (async () => {
      const created = await api.createSection("Grup baru");
      sections.push(created);
      renderSidebar();
      toast("Grup baru dibuat");
    })();
  }
});

mobileSheetBodyEl.addEventListener("submit", (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>("#m-rename-form");
  if (!form || !mSheetTargetId) return;
  e.preventDefault();
  const nextTitle = String(new FormData(form).get("title") ?? "").trim();
  const id = mSheetTargetId;
  closeMobileSheet();
  void (async () => {
    await api.renamePage(id, nextTitle);
    const meta = pages.find((p) => p.id === id);
    if (meta) meta.title = nextTitle;
    if (current?.id === id) {
      current.title = nextTitle;
      titleEl.value = nextTitle;
      autoGrowTitle();
      renderBreadcrumbs();
    }
    renderSidebar();
    scheduleAutoSync();
    toast("Judul halaman diperbarui");
  })();
});

// Topbar Back Button on Mobile (returns cleanly to Hub)
mobileMenuBtn.addEventListener("click", () => {
  if (isMobileViewport()) {
    void flushSave();
    setMobileView("hub");
  } else {
    sideCollapsed = !sideCollapsed;
    localStorage.setItem(SIDE_KEY, sideCollapsed ? "1" : "0");
    applySidebarCollapsed();
  }
});

mobileBackdropEl.addEventListener("click", () => setMobileSidebarOpen(false));

// Native Android hardware/gesture Back Button handler
(window as unknown as { __ennoiaHandleBack?: () => boolean }).__ennoiaHandleBack = () => {
  if (!settingsModalEl.hidden) {
    closeSettings();
    return true;
  }
  if (!mobileActionSheetEl.hidden) {
    closeMobileSheet();
    return true;
  }
  if (!mobileSearchSheetEl.hidden) {
    closeMobileSearch();
    return true;
  }
  if (!authModalEl.hidden) {
    closeAuthModal();
    return true;
  }
  if (pageMoreOpen) {
    closePageMoreMenu();
    return true;
  }
  if (sharePopOpen) {
    closeSharePopover();
    return true;
  }
  if (stylePanelOpen) {
    closeStylePanel();
    return true;
  }
  if (relPanelOpen) {
    closeRelPanel();
    return true;
  }
  if (historyOpen) {
    closeHistory();
    return true;
  }
  if (!emojiPicker.hidden) {
    closeEmojiPicker();
    return true;
  }
  if (peekPage) {
    void closeSidePeek();
    return true;
  }
  if (isMobileViewport() && mInReader) {
    void flushSave();
    setMobileView("hub");
    return true;
  }
  return false;
};

function updateSyncPill(): void {
  syncBtn.classList.toggle("connected", Boolean(cloudUser));
  syncBtn.classList.toggle("syncing", cloudSyncing);
  if (cloudSyncing) {
    syncBtnLabelEl.textContent = "Sinkron…";
  } else if (cloudUser) {
    syncBtnLabelEl.textContent = "Tersinkron";
  } else {
    syncBtnLabelEl.textContent = "Masuk Cloud";
  }
  renderMobileHub();
}

function renderAuthModal(): void {
  if (!isCloudConfigured()) {
    authBodyEl.innerHTML = `
      <div class="auth-tip">
        <b>Mode 100% Lokal (Offline-First)</b><br/>
        Untuk mengaktifkan Sinkronisasi Cloud antar perangkat, salin <code>.env.example</code> menjadi <code>.env</code>, isi <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> dari proyek Supabase milikmu, lalu jalankan migrasi SQL di <code>supabase/migrations/001_ennoia_sync_schema.sql</code>.
      </div>`;
    return;
  }
  if (cloudUser) {
    const email = cloudUser.email ?? "Akun Ennoia";
    const lastTxt = cloudLastSyncAt > 0 ? formatRelativeTimeId(cloudLastSyncAt) : "Belum pernah disinkronkan";
    const progHtml =
      cloudSyncing && cloudProgress
        ? `<div class="auth-prog-box">
            <div class="auth-prog-lbl">${escapeHtml(cloudProgress.phase)} (${cloudProgress.percent}%)</div>
            <div class="auth-prog-track"><span class="auth-prog-fill" style="width:${cloudProgress.percent}%"></span></div>
          </div>`
        : "";
    authBodyEl.innerHTML = `
      <div class="auth-user-card">
        <span class="auth-avatar">${escapeHtml(email.slice(0, 1).toUpperCase())}</span>
        <div class="auth-user-info">
          <div class="auth-user-email">${escapeHtml(email)}</div>
          <div class="auth-user-sub">● Terhubung ke Supabase Cloud · Terakhir sinkron: ${escapeHtml(lastTxt)}</div>
        </div>
      </div>
      ${progHtml}
      ${cloudAuthError ? `<div class="auth-err">${escapeHtml(cloudAuthError)}</div>` : ""}
      ${cloudAuthNotice ? `<div class="auth-ok">${escapeHtml(cloudAuthNotice)}</div>` : ""}
      <div class="auth-actions">
        <button type="button" class="primary-btn auth-main-btn" data-cloud-act="sync-both"${cloudSyncing ? " disabled" : ""}>☁️ Sinkron sekarang (Otomatis)</button>
        <div class="auth-sub-actions">
          <button type="button" class="rmap-btn" data-cloud-act="sync-push"${cloudSyncing ? " disabled" : ""} title="Kirim semua halaman, modul & graph di perangkat ini ke Cloud">⬆ Unggah semua ke Cloud</button>
          <button type="button" class="rmap-btn" data-cloud-act="sync-pull"${cloudSyncing ? " disabled" : ""} title="Ambil semua halaman & modul terbaru dari Cloud ke perangkat ini">⬇ Ambil dari Cloud</button>
        </div>
        <button type="button" class="rmap-btn" data-cloud-act="e2ee-key"${cloudSyncing ? " disabled" : ""}>🔐 Enkripsi End-to-End Rust (AES-256-GCM): <b>${getE2eePassphrase() ? "Aktif" : "Nonaktif"}</b></button>
      </div>
      <div class="auth-tip">Masuk dengan akun <b>${escapeHtml(email)}</b> yang sama di Laptop (<code>.exe</code>) dan HP Android (<code>.apk</code>) — semua catatan, database, komentar, dan Graph akan otomatis sinkron.</div>
      <div class="auth-foot">
        <button type="button" class="rmap-btn danger" data-cloud-act="signout"${cloudSyncing ? " disabled" : ""}>Keluar dari akun</button>
      </div>`;
    return;
  }

  const isLogin = cloudAuthTab === "login";
  authBodyEl.innerHTML = `
    <div class="auth-tabs">
      <button type="button" class="auth-tab${isLogin ? " active" : ""}" data-auth-tab="login">Masuk</button>
      <button type="button" class="auth-tab${!isLogin ? " active" : ""}" data-auth-tab="signup">Daftar Akun Baru</button>
    </div>
    ${cloudAuthError ? `<div class="auth-err">${escapeHtml(cloudAuthError)}</div>` : ""}
    ${cloudAuthNotice ? `<div class="auth-ok">${escapeHtml(cloudAuthNotice)}</div>` : ""}
    <form id="auth-form" class="auth-form">
      <label class="auth-field">
        <span>Email</span>
        <input type="email" name="email" placeholder="nama@email.com" required autocomplete="email" />
      </label>
      <label class="auth-field">
        <span>Kata sandi</span>
        <input type="password" name="password" placeholder="Minimal 6 karakter" required minlength="6" autocomplete="${isLogin ? "current-password" : "new-password"}" />
      </label>
      <button type="submit" class="primary-btn auth-submit">${isLogin ? "Masuk & Sinkronkan" : "Buat Akun & Sinkronkan"}</button>
    </form>
    <div class="auth-tip">Data tetap 100% tersimpan lokal (offline-first) di SQLite laptop & Android. Akun Cloud hanya untuk menyinkronkan perangkatmu sendiri dengan enkripsi & Row Level Security.</div>`;
}

function openAuthModal(): void {
  cloudAuthError = "";
  cloudAuthNotice = "";
  renderAuthModal();
  authModalEl.hidden = false;
  authBodyEl.querySelector<HTMLInputElement>("input[name='email']")?.focus();
}

function closeAuthModal(): void {
  authModalEl.hidden = true;
}

syncBtn.addEventListener("click", openAuthModal);
$("#auth-close").addEventListener("click", closeAuthModal);
authModalEl.addEventListener("click", (e) => {
  if (e.target === authModalEl) closeAuthModal();
});

async function refreshUiAfterPull(): Promise<void> {
  const stayOnHub = isMobileViewport() && !mInReader;
  if (stayOnHub) mSuppressReaderSwitch = true;
  try {
    sections = await api.listSections();
    pages = await api.listPages();
    renderSidebar();
    if (current) {
      const fresh = await api.getPage(current.id);
      if (fresh && !fresh.trashed) {
        current = fresh;
        if (fresh.kind === "db") renderDbView();
        else if (fresh.kind === "map" || pageTab === "graph") void pageMapView?.reloadPagesOnly();
        else {
          titleEl.value = fresh.title;
          autoGrowTitle();
          editor.load(fresh);
        }
        renderBreadcrumbs();
      } else {
        const visible = pages.filter((p) => isPageVisible(pages, p));
        if (visible[0]) await openPage(visible[0].id);
      }
    } else {
      const visible = pages.filter((p) => isPageVisible(pages, p));
      if (visible[0]) await openPage(visible[0].id);
    }
    if (homeOpen) renderHome();
    if (libraryOpen) renderLibrary();
  } finally {
    if (stayOnHub) mSuppressReaderSwitch = false;
  }
}

async function runCloudSync(mode: "both" | "push" | "pull", silent = false): Promise<void> {
  if (!cloudUser || cloudSyncing) return;
  await flushSave();
  await flushPeekSave();
  cloudSyncing = true;
  cloudAuthError = "";
  cloudAuthNotice = "";
  cloudProgress = { phase: "Memulai sinkronisasi…", percent: 5 };
  updateSyncPill();
  if (!authModalEl.hidden) renderAuthModal();
  try {
    const result = await syncWithCloud(mode, (p) => {
      cloudProgress = p;
      if (!authModalEl.hidden) renderAuthModal();
    });
    cloudLastSyncAt = result.timestamp;
    localStorage.setItem("ennoia.lastSyncAt", String(cloudLastSyncAt));
    if (result.pulled.pagesMerged > 0 || mode === "pull") {
      await refreshUiAfterPull();
    }
    const summary =
      mode === "push"
        ? `Terkirim ${result.pushedPages} halaman & ${result.pushedBlocks} blok ke Cloud`
        : mode === "pull"
          ? `Diambil ${result.pulled.pagesMerged} halaman & ${result.pulled.blocksMerged} blok dari Cloud`
          : `Sinkron selesai (↑${result.pushedPages} · ↓${result.pulled.pagesMerged} halaman)`;
    cloudAuthNotice = summary;
    if (!silent) toast(summary);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Sinkronisasi gagal";
    cloudAuthError = msg;
    if (!silent) toast(msg);
  } finally {
    cloudSyncing = false;
    cloudProgress = null;
    updateSyncPill();
    if (!authModalEl.hidden) renderAuthModal();
  }
}

function scheduleAutoSync(): void {
  if (!cloudUser || !navigator.onLine) return;
  if (autoSyncTimer !== null) clearTimeout(autoSyncTimer);
  autoSyncTimer = window.setTimeout(() => {
    autoSyncTimer = null;
    void runCloudSync("both", true);
  }, 4500);
}

function attachCloudRealtime(user: User | null): void {
  if (cloudChannel && supabase) {
    void supabase.removeChannel(cloudChannel);
    cloudChannel = null;
  }
  if (!user) return;
  cloudChannel = subscribeCloudChanges(user.id, () => {
    if (cloudSyncing) return;
    if (remotePullTimer !== null) clearTimeout(remotePullTimer);
    remotePullTimer = window.setTimeout(() => {
      remotePullTimer = null;
      void runCloudSync("both", true);
    }, 1500);
  });
}

authBodyEl.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const tab = target.closest<HTMLButtonElement>("[data-auth-tab]")?.dataset.authTab;
  if (tab === "login" || tab === "signup") {
    cloudAuthTab = tab;
    cloudAuthError = "";
    cloudAuthNotice = "";
    renderAuthModal();
    return;
  }
  const act = target.closest<HTMLButtonElement>("[data-cloud-act]")?.dataset.cloudAct;
  if (!act) return;
  if (act === "sync-both") void runCloudSync("both");
  else if (act === "sync-push") void runCloudSync("push");
  else if (act === "sync-pull") void runCloudSync("pull");
  else if (act === "e2ee-key") {
    const cur = getE2eePassphrase();
    const next = window.prompt(
      cur
        ? "Kunci E2EE AES-256-GCM sedang AKTIF. Masukkan kunci baru (atau kosongkan untuk menonaktifkan E2EE):"
        : "Masukkan kunci rahasia E2EE (AES-256-GCM di Rust). Gunakan kunci yang SAMA di Laptop & Android (kosongkan untuk batal):",
      "",
    );
    if (next !== null) {
      setE2eePassphrase(next);
      renderAuthModal();
      toast(next.trim() ? "Enkripsi E2EE AES-256-GCM diaktifkan" : "Enkripsi E2EE dinonaktifkan");
    }
  } else if (act === "signout") {
    void (async () => {
      await signOutAccount();
      cloudUser = null;
      attachCloudRealtime(null);
      updateSyncPill();
      renderAuthModal();
      toast("Keluar dari akun Ennoia Cloud");
    })();
  }
});

authBodyEl.addEventListener("submit", (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>("#auth-form");
  if (!form) return;
  e.preventDefault();
  const fd = new FormData(form);
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  if (!email || password.length < 6) return;
  const submitBtn = form.querySelector<HTMLButtonElement>("button[type='submit']");
  if (submitBtn) submitBtn.disabled = true;
  cloudAuthError = "";
  cloudAuthNotice = "";
  void (async () => {
    if (cloudAuthTab === "login") {
      const res = await signInEmail(email, password);
      if (res.error) {
        cloudAuthError = res.error;
        renderAuthModal();
        return;
      }
      cloudUser = res.user;
      attachCloudRealtime(cloudUser);
      updateSyncPill();
      renderAuthModal();
      toast("Berhasil masuk — menyinkronkan data…");
      await runCloudSync("both");
    } else {
      const res = await signUpEmail(email, password);
      if (res.error) {
        cloudAuthError = res.error;
        renderAuthModal();
        return;
      }
      if (res.needsConfirm) {
        cloudAuthNotice = "Akun berhasil dibuat! Cek inbox emailmu untuk konfirmasi, lalu klik Masuk.";
        cloudAuthTab = "login";
        renderAuthModal();
        return;
      }
      cloudUser = res.user;
      attachCloudRealtime(cloudUser);
      updateSyncPill();
      renderAuthModal();
      toast("Akun dibuat — mengunggah data ke Cloud…");
      await runCloudSync("both");
    }
  })();
});

window.addEventListener("online", () => {
  if (cloudUser) void runCloudSync("both", true);
});

async function initCloudAuth(): Promise<void> {
  try {
    const session = await getAuthSession();
    cloudUser = session?.user ?? null;
    updateSyncPill();
    attachCloudRealtime(cloudUser);
    if (cloudUser && navigator.onLine) {
      void runCloudSync("both", true);
    }
  } catch {
    updateSyncPill();
  }
}

// ------------------------------------------------------------------ Local Profile, First-Launch Onboarding & Birthday Greeting (Device Storage Only)

const LOCAL_PROFILE_KEY = "ennoia.profile.v1";
const BDAY_DISMISSED_KEY = "ennoia.bdayDismissedDate";

interface LocalProfile {
  name: string;
  birthday: string; // YYYY-MM-DD (optional)
  onboarded: boolean;
}

function loadLocalProfile(): LocalProfile {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_PROFILE_KEY) ?? "null") as Partial<LocalProfile> | null;
    if (raw && typeof raw === "object") {
      return {
        name: typeof raw.name === "string" ? raw.name : "",
        birthday: typeof raw.birthday === "string" ? raw.birthday : "",
        onboarded: Boolean(raw.onboarded),
      };
    }
  } catch {
    /* ignore */
  }
  return { name: "", birthday: "", onboarded: false };
}

let localProfile: LocalProfile = loadLocalProfile();

function saveLocalProfile(): void {
  localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(localProfile));
}

const onboardingModalEl = $("#onboarding-modal");
const onbHeadingEl = $("#onb-heading");
const onbSubEl = $("#onb-sub");
const onbFormEl = $<HTMLFormElement>("#onb-form");
const onbNameEl = $<HTMLInputElement>("#onb-name");
const onbBirthdayEl = $<HTMLInputElement>("#onb-birthday");
const onbCancelBtn = $<HTMLButtonElement>("#onb-cancel");
const onbSubmitBtn = $<HTMLButtonElement>("#onb-submit");
const birthdayBannerEl = $("#birthday-banner");

function todayIsoLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function checkBirthdayToday(isoBirthday: string): { isToday: boolean; age: number | null } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoBirthday.trim());
  if (!m) return { isToday: false, age: null };
  const now = new Date();
  const bm = Number(m[2]);
  const bd = Number(m[3]);
  if (now.getMonth() + 1 !== bm || now.getDate() !== bd) return { isToday: false, age: null };
  const by = Number(m[1]);
  const age = now.getFullYear() - by;
  return { isToday: true, age: age > 0 && age < 130 ? age : null };
}

function renderBirthdayBanner(): void {
  const { isToday, age } = checkBirthdayToday(localProfile.birthday);
  const todayKey = todayIsoLocal();
  if (!isToday || localStorage.getItem(BDAY_DISMISSED_KEY) === todayKey) {
    birthdayBannerEl.hidden = true;
    return;
  }
  const who = localProfile.name.trim() || "Ennoia";
  const ageTxt = age ? (getLang() === "id" ? ` ke-${age}` : ` #${age}`) : "";
  birthdayBannerEl.hidden = false;
  birthdayBannerEl.innerHTML = `
    <div class="bday-banner-left">
      <span class="bday-banner-icon" aria-hidden="true">🎂</span>
      <div class="bday-banner-text">
        <b>${escapeHtml(t("bdayTitle"))}${escapeHtml(ageTxt)}, ${escapeHtml(who)}!</b>
        <span class="bday-banner-sub">${escapeHtml(t("bdaySub"))}</span>
      </div>
    </div>
    <button type="button" class="bday-close" data-bday-close="1">${escapeHtml(t("close"))}</button>`;
}

birthdayBannerEl.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("[data-bday-close]")) {
    localStorage.setItem(BDAY_DISMISSED_KEY, todayIsoLocal());
    birthdayBannerEl.hidden = true;
  }
});

function applyProfileToUi(): void {
  const wsLabel = appMenuBtn.querySelector<HTMLElement>(".ws-label");
  if (wsLabel) {
    wsLabel.textContent = localProfile.name.trim() || "ἔννοια";
  }
  renderBirthdayBanner();
  if (homeOpen) renderHome();
  renderMobileHub();
}

function syncOnboardingThemeCards(): void {
  for (const btn of Array.from(onboardingModalEl.querySelectorAll<HTMLButtonElement>("[data-onb-theme]"))) {
    const key = btn.dataset.onbTheme;
    const active =
      key === "chalk"
        ? themeMode === "light" && lightStyleId === "chalk"
        : key === "light"
          ? themeMode === "light" && lightStyleId !== "chalk"
          : key === themeMode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
}

function switchLanguage(lang: Lang): void {
  if (getLang() === lang) return;
  setLang(lang);
  applyI18nToDom();
  for (const btn of Array.from(onboardingModalEl.querySelectorAll<HTMLButtonElement>("[data-onb-lang]"))) {
    btn.setAttribute("aria-pressed", String(btn.dataset.onbLang === lang));
  }
  if (!onboardingModalEl.hidden) {
    const editing = !onbCancelBtn.hidden;
    onbHeadingEl.textContent = editing ? t("onbEditTitle") : t("onbWelcome");
    onbSubEl.textContent = editing ? t("onbEditSub") : t("onbWelcomeSub");
    onbSubmitBtn.textContent = editing ? t("onbSave") : t("onbStart");
  }
  if (!settingsModalEl.hidden) renderSettingsModal();
  renderBirthdayBanner();
  renderSidebar();
  if (homeOpen) renderHome();
  toast(t("langSwitched"));
}

function openOnboarding(editing = false): void {
  onbHeadingEl.textContent = editing ? t("onbEditTitle") : t("onbWelcome");
  onbSubEl.textContent = editing ? t("onbEditSub") : t("onbWelcomeSub");
  onbSubmitBtn.textContent = editing ? t("onbSave") : t("onbStart");
  onbCancelBtn.hidden = !editing;
  onbNameEl.value = localProfile.name;
  onbBirthdayEl.value = localProfile.birthday;
  for (const btn of Array.from(onboardingModalEl.querySelectorAll<HTMLButtonElement>("[data-onb-lang]"))) {
    btn.setAttribute("aria-pressed", String(btn.dataset.onbLang === getLang()));
  }
  syncOnboardingThemeCards();
  onboardingModalEl.hidden = false;
  setTimeout(() => onbNameEl.focus(), 40);
}

onboardingModalEl.addEventListener("click", (e) => {
  const langBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-onb-lang]");
  if (langBtn?.dataset.onbLang) {
    const l = langBtn.dataset.onbLang;
    if (l === "en" || l === "id") switchLanguage(l);
    return;
  }
  const themeBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-onb-theme]");
  if (themeBtn?.dataset.onbTheme) {
    const mode = themeBtn.dataset.onbTheme;
    if (mode === "chalk") {
      lightStyleId = "chalk";
      localStorage.setItem(LIGHT_STYLE_KEY, "chalk");
      setThemeMode("light");
      syncOnboardingThemeCards();
    } else if (mode === "light" || mode === "dark" || mode === "system") {
      if (mode === "light") {
        lightStyleId = "pure";
        localStorage.setItem(LIGHT_STYLE_KEY, "pure");
      } else if (mode === "dark") {
        darkStyleId = "obsidian";
        localStorage.setItem(DARK_STYLE_KEY, "obsidian");
      }
      setThemeMode(mode);
      syncOnboardingThemeCards();
    }
    return;
  }
  if (e.target === onboardingModalEl && localProfile.onboarded) {
    onboardingModalEl.hidden = true;
  }
});

// ------------------------------------------------------------------ dedicated 6-tab Settings Modal

type SettingsTabId = "profile" | "appearance" | "editor" | "cloud" | "data" | "about";
function settingsTabTitle(tab: SettingsTabId): string {
  switch (tab) {
    case "profile": return t("setTabProfile");
    case "appearance": return t("setTabAppearance");
    case "editor": return t("setTabEditor");
    case "cloud": return t("setTabCloud");
    case "data": return t("setTabData");
    case "about": return t("setTabAbout");
  }
}

const sideSettingsBtn = $<HTMLButtonElement>("#side-settings-btn");
const settingsModalEl = $("#settings-modal");
const setTitleEl = $("#set-title");
const setBodyEl = $("#set-body");
const setCloseBtn = $<HTMLButtonElement>("#set-close");
let activeSettingsTab: SettingsTabId = "profile";

function closeSettings(): void {
  settingsModalEl.hidden = true;
}

function openSettings(tab: SettingsTabId = "profile"): void {
  activeSettingsTab = tab;
  renderSettingsModal();
  settingsModalEl.hidden = false;
}

function renderSettingsModal(): void {
  const modeLabel = (id: ThemeMode) =>
    id === "light" ? t("modeLight") : id === "dark" ? t("modeDark") : t("modeSystem");
  setTitleEl.textContent = settingsTabTitle(activeSettingsTab);
  for (const btn of Array.from(settingsModalEl.querySelectorAll<HTMLButtonElement>("[data-set-tab]"))) {
    const on = btn.dataset.setTab === activeSettingsTab;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-current", on ? "page" : "false");
  }

  if (activeSettingsTab === "profile") {
    const { isToday } = checkBirthdayToday(localProfile.birthday);
    setBodyEl.innerHTML = `
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setProfileTitle"))}</div>
        <div class="set-group-desc">${escapeHtml(t("setProfileDesc"))}</div>
        <form id="set-profile-form" class="auth-form" style="margin-top:4px">
          <div class="onb-fields">
            <label class="onb-field">
              <span>${escapeHtml(t("onbNameLabel"))}</span>
              <input id="set-prof-name" type="text" value="${escapeHtml(localProfile.name)}" placeholder="${escapeHtml(t("onbNamePlaceholder"))}" maxlength="60" required autocomplete="off" />
            </label>
            <label class="onb-field">
              <span>${escapeHtml(t("setProfileBdayHint"))}</span>
              <input id="set-prof-bday" type="date" value="${escapeHtml(localProfile.birthday)}" />
            </label>
          </div>
          ${isToday ? `<div class="onb-privacy">🎂 ${escapeHtml(t("setProfileTodayBday"))}</div>` : ""}
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px">
            <button type="button" class="set-action-btn" data-set-act="reopen-onboarding">${escapeHtml(t("setProfileReopenOnb"))}</button>
            <button type="submit" class="onb-submit">${escapeHtml(t("setProfileSaveBtn"))}</button>
          </div>
        </form>
      </div>`;
    return;
  }

  if (activeSettingsTab === "appearance") {
    setBodyEl.innerHTML = `
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setLangTitle"))}</div>
        <div class="set-group-desc">${escapeHtml(t("setLangDesc"))}</div>
        <div class="theme-mode-row" role="group" aria-label="Language">
          ${LANGUAGES.map(
            (l) =>
              `<button type="button" class="theme-mode-btn" data-set-lang="${l.id}" aria-pressed="${getLang() === l.id}"><span aria-hidden="true">${l.flag}</span>${escapeHtml(l.native)}</button>`,
          ).join("")}
        </div>
      </div>
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setModeTitle"))}</div>
        <div class="theme-mode-row" role="group" aria-label="Theme mode">
          ${THEME_MODES.map(
            (m) =>
              `<button type="button" class="theme-mode-btn" data-set-mode="${m.id}" aria-pressed="${themeMode === m.id}"><span aria-hidden="true">${m.icon}</span>${escapeHtml(modeLabel(m.id))}</button>`,
          ).join("")}
        </div>
      </div>
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setLightTitle"))}</div>
        <div class="set-group-desc">${escapeHtml(t("setLightDesc"))}</div>
        <div class="set-swatch-grid">
          ${LIGHT_STYLES.map(
            (l) => `<button type="button" class="set-swatch-btn${themeMode !== "dark" && lightStyleId === l.id ? " active" : ""}" data-set-light="${l.id}">
              <span class="set-swatch-chip"><span style="background:${l.side}"></span><span style="background:${l.bg}"></span></span>
              <span style="display:flex;flex-direction:column;min-width:0">
                <span>${escapeHtml(l.label)}</span>
                <span style="font-size:11px;color:var(--faint);font-weight:400">${escapeHtml(l.desc)}</span>
              </span>
            </button>`,
          ).join("")}
        </div>
      </div>
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setDarkTitle"))}</div>
        <div class="set-swatch-grid">
          ${DARK_STYLES.map(
            (d) => `<button type="button" class="set-swatch-btn${themeMode === "dark" && darkStyleId === d.id ? " active" : ""}" data-set-dark="${d.id}">
              <span class="set-swatch-chip"><span style="background:${d.bg}"></span><span style="background:${d.glow}"></span></span>
              <span>${escapeHtml(d.label)}</span>
            </button>`,
          ).join("")}
        </div>
      </div>
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setAccentTitle"))}</div>
        <div class="accent-row" role="group" aria-label="Accent color">
          ${ACCENTS.map(
            (a) =>
              `<button type="button" class="accent-swatch" data-set-accent="${a.id}" aria-pressed="${accentId === a.id}" title="${a.label}" aria-label="${a.label}" style="--swatch:${a.color}"></button>`,
          ).join("")}
        </div>
      </div>`;
    return;
  }

  if (activeSettingsTab === "editor") {
    setBodyEl.innerHTML = `
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setTypoTitle"))}</div>
        <div class="set-row">
          <div class="set-row-info">
            <span class="set-row-lbl">${escapeHtml(t("setFontLabel"))}</span>
            <span class="set-row-sub">${escapeHtml(t("setFontSub"))}</span>
          </div>
          <div class="theme-mode-row" style="width:auto">
            ${(["sans", "serif", "mono"] as const)
              .map(
                (f) =>
                  `<button type="button" class="theme-mode-btn" data-set-font="${f}" aria-pressed="${pageStyle.font === f}">${f === "sans" ? "Sans" : f === "serif" ? "Serif" : "Mono"}</button>`,
              )
              .join("")}
          </div>
        </div>
        <label class="set-row" style="cursor:pointer">
          <div class="set-row-info">
            <span class="set-row-lbl">${escapeHtml(t("setSmallTextLabel"))}</span>
            <span class="set-row-sub">${escapeHtml(t("setSmallTextSub"))}</span>
          </div>
          <input type="checkbox" data-set-pstyle="smallText"${pageStyle.smallText ? " checked" : ""} />
        </label>
        <label class="set-row" style="cursor:pointer">
          <div class="set-row-info">
            <span class="set-row-lbl">${escapeHtml(t("setFullWidthLabel"))}</span>
            <span class="set-row-sub">${escapeHtml(t("setFullWidthSub"))}</span>
          </div>
          <input type="checkbox" data-set-pstyle="fullWidth"${pageStyle.fullWidth ? " checked" : ""} />
        </label>
        <label class="set-row" style="cursor:pointer">
          <div class="set-row-info">
            <span class="set-row-lbl">${escapeHtml(t("setOutlineLabel"))}</span>
            <span class="set-row-sub">${escapeHtml(t("setOutlineSub"))}</span>
          </div>
          <input type="checkbox" data-set-pstyle="showOutline"${pageStyle.showOutline ? " checked" : ""} />
        </label>
      </div>
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setSidebarTitle"))}</div>
        <label class="set-row" style="cursor:pointer">
          <div class="set-row-info"><span class="set-row-lbl">${escapeHtml(t("upcomingAgenda"))}</span><span class="set-row-sub">${escapeHtml(t("setUpcomingSub"))}</span></div>
          <input type="checkbox" data-set-sidepref="showUpcoming"${sidebarPrefs.showUpcoming ? " checked" : ""} />
        </label>
        <label class="set-row" style="cursor:pointer">
          <div class="set-row-info"><span class="set-row-lbl">${escapeHtml(t("recents"))}</span><span class="set-row-sub">${escapeHtml(t("setRecentsSub"))}</span></div>
          <input type="checkbox" data-set-sidepref="showRecents"${sidebarPrefs.showRecents ? " checked" : ""} />
        </label>
        <label class="set-row" style="cursor:pointer">
          <div class="set-row-info"><span class="set-row-lbl">${escapeHtml(t("favorites"))}</span><span class="set-row-sub">${escapeHtml(t("setFavsSub"))}</span></div>
          <input type="checkbox" data-set-sidepref="showFavs"${sidebarPrefs.showFavs ? " checked" : ""} />
        </label>
      </div>`;
    return;
  }

  if (activeSettingsTab === "cloud") {
    const e2eeOn = Boolean(getE2eePassphrase());
    setBodyEl.innerHTML = `
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setCloudTitle"))}</div>
        <div class="set-group-desc">${cloudUser ? `${escapeHtml(t("setCloudConnected"))} <b>${escapeHtml(cloudUser.email ?? "")}</b>. ${escapeHtml(t("setCloudConnectedSub"))}` : escapeHtml(t("setCloudOffline"))}</div>
        <div class="set-action-grid">
          <button type="button" class="set-action-btn" data-set-act="open-cloud">☁️ ${escapeHtml(cloudUser ? t("setCloudManage") : t("setCloudSignIn"))}</button>
          ${cloudUser ? `<button type="button" class="set-action-btn" data-set-act="sync-now">🔄 ${escapeHtml(t("setCloudSyncNow"))}</button>` : ""}
        </div>
      </div>
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setE2eeTitle"))}</div>
        <div class="set-group-desc">${escapeHtml(t("setE2eeDesc"))} <b>${escapeHtml(e2eeOn ? t("setE2eeActive") : t("setE2eeOff"))}</b>.</div>
        <div class="set-action-grid">
          <button type="button" class="set-action-btn" data-set-act="set-e2ee">🔐 ${escapeHtml(e2eeOn ? t("setE2eeBtnOn") : t("setE2eeBtnOff"))}</button>
        </div>
      </div>`;
    return;
  }

  if (activeSettingsTab === "data") {
    setBodyEl.innerHTML = `
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setMdTitle"))}</div>
        <div class="set-group-desc">${escapeHtml(t("setMdDesc"))}</div>
        <div class="set-action-grid">
          <button type="button" class="set-action-btn" data-set-act="export-all">🗂 ${escapeHtml(t("setExportAll"))}</button>
          <button type="button" class="set-action-btn" data-set-act="import-md">📥 ${escapeHtml(t("setImportMd"))}</button>
        </div>
      </div>
      <div class="set-group">
        <div class="set-group-title">${escapeHtml(t("setDbTitle"))}</div>
        <div class="set-group-desc">${escapeHtml(t("setDbDesc"))}</div>
        <div class="set-action-grid">
          <button type="button" class="set-action-btn" data-set-act="backup-db">💾 ${escapeHtml(t("setBackupDb"))}</button>
          <button type="button" class="set-action-btn" data-set-act="restore-db">♻ ${escapeHtml(t("setRestoreDb"))}</button>
          <button type="button" class="set-action-btn" data-set-act="backup-e2ee">🔐 ${escapeHtml(t("setBackupE2ee"))}</button>
          <button type="button" class="set-action-btn" data-set-act="restore-e2ee">🔓 ${escapeHtml(t("setRestoreE2ee"))}</button>
        </div>
      </div>`;
    return;
  }

  setBodyEl.innerHTML = `
    <div class="set-group">
      <div style="display:flex;align-items:center;gap:12px">
        <span class="onb-logo">${ICONS.ennoiaLogo}</span>
        <div>
          <div style="font-size:16px;font-weight:700">ἔννοια — Ennoia v0.1.0</div>
          <div style="font-size:12.5px;color:var(--faint)">${escapeHtml(t("setAboutSub"))}</div>
        </div>
      </div>
      <div class="set-group-desc" style="margin-top:6px">${escapeHtml(t("setAboutEngines"))}</div>
      <div class="set-action-grid">
        <button type="button" class="set-action-btn" data-set-act="open-voice">🎧 ${escapeHtml(t("setVoiceBtn"))}</button>
        <button type="button" class="set-action-btn" data-set-act="shortcuts">⌨️ ${escapeHtml(t("setShortcutsBtn"))}</button>
        <a class="set-action-btn" href="https://github.com/hilalhibrizii/ennoia" target="_blank" rel="noopener noreferrer" style="text-decoration:none">🌐 ${escapeHtml(t("setGithubBtn"))}</a>
      </div>
    </div>`;
}

sideSettingsBtn.addEventListener("click", () => openSettings("profile"));
setCloseBtn.addEventListener("click", closeSettings);
settingsModalEl.addEventListener("click", (e) => {
  if (e.target === settingsModalEl) {
    closeSettings();
    return;
  }
  const target = e.target as HTMLElement;
  const tabBtn = target.closest<HTMLButtonElement>("[data-set-tab]");
  if (tabBtn?.dataset.setTab) {
    activeSettingsTab = tabBtn.dataset.setTab as SettingsTabId;
    renderSettingsModal();
    return;
  }
  const langBtn = target.closest<HTMLButtonElement>("[data-set-lang]");
  if (langBtn?.dataset.setLang) {
    const l = langBtn.dataset.setLang;
    if (l === "en" || l === "id") switchLanguage(l);
    return;
  }
  const modeBtn = target.closest<HTMLButtonElement>("[data-set-mode]");
  if (modeBtn?.dataset.setMode) {
    const m = modeBtn.dataset.setMode;
    if (m === "light" || m === "dark" || m === "system") {
      setThemeMode(m);
      renderSettingsModal();
    }
    return;
  }
  const lightBtn = target.closest<HTMLButtonElement>("[data-set-light]");
  if (lightBtn?.dataset.setLight) {
    setLightStyle(lightBtn.dataset.setLight);
    renderSettingsModal();
    return;
  }
  const darkBtn = target.closest<HTMLButtonElement>("[data-set-dark]");
  if (darkBtn?.dataset.setDark) {
    setDarkStyle(darkBtn.dataset.setDark);
    renderSettingsModal();
    return;
  }
  const accBtn = target.closest<HTMLButtonElement>("[data-set-accent]");
  if (accBtn?.dataset.setAccent) {
    setAccent(accBtn.dataset.setAccent);
    renderSettingsModal();
    return;
  }
  const fontBtn = target.closest<HTMLButtonElement>("[data-set-font]");
  if (fontBtn?.dataset.setFont) {
    const f = fontBtn.dataset.setFont;
    if (f === "sans" || f === "serif" || f === "mono") {
      pageStyle.font = f;
      savePageStyle();
      renderSettingsModal();
    }
    return;
  }
  const actBtn = target.closest<HTMLButtonElement>("[data-set-act]");
  if (actBtn?.dataset.setAct) {
    const act = actBtn.dataset.setAct;
    if (act === "reopen-onboarding") {
      closeSettings();
      openOnboarding(true);
    } else if (act === "open-cloud") {
      closeSettings();
      openAuthModal();
    } else if (act === "sync-now") {
      void runCloudSync("both");
    } else if (act === "set-e2ee") {
      const current = getE2eePassphrase() ?? "";
      const next = window.prompt(
        "Masukkan sandi Enkripsi End-to-End (AES-256-GCM).\nKosongkan untuk menonaktifkan E2EE:",
        current,
      );
      if (next !== null) {
        setE2eePassphrase(next.trim());
        toast(next.trim() ? "Enkripsi E2EE AES-256-GCM aktif" : "Enkripsi E2EE dinonaktifkan");
        renderSettingsModal();
      }
    } else if (act === "export-all") {
      closeSettings();
      void exportAllMarkdown();
    } else if (act === "import-md") {
      closeSettings();
      void importMarkdown();
    } else if (act === "backup-db") {
      closeSettings();
      void backupDb();
    } else if (act === "restore-db") {
      closeSettings();
      void restoreDb();
    } else if (act === "backup-e2ee") {
      closeSettings();
      void backupEncryptedE2ee();
    } else if (act === "restore-e2ee") {
      closeSettings();
      void restoreEncryptedE2ee();
    } else if (act === "open-voice") {
      closeSettings();
      voice?.toggle();
    } else if (act === "shortcuts") {
      closeSettings();
      toggleShortcutsModal(true);
    }
  }
});

settingsModalEl.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  if (input.dataset.setPstyle) {
    const key = input.dataset.setPstyle as "smallText" | "fullWidth" | "showOutline";
    pageStyle[key] = input.checked;
    savePageStyle();
  } else if (input.dataset.setSidepref) {
    const key = input.dataset.setSidepref as "showUpcoming" | "showRecents" | "showFavs";
    sidebarPrefs[key] = input.checked;
    saveSidebarPrefs();
    renderSidebar();
  }
});

settingsModalEl.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  if (form.id !== "set-profile-form") return;
  e.preventDefault();
  const nameInput = form.querySelector<HTMLInputElement>("#set-prof-name");
  const bdayInput = form.querySelector<HTMLInputElement>("#set-prof-bday");
  const name = nameInput?.value.trim() ?? "";
  if (!name) {
    nameInput?.focus();
    return;
  }
  localProfile = {
    name,
    birthday: bdayInput?.value.trim() ?? "",
    onboarded: true,
  };
  saveLocalProfile();
  applyProfileToUi();
  renderSettingsModal();
  toast("Profil lokal diperbarui");
});

onbCancelBtn.addEventListener("click", () => {
  onboardingModalEl.hidden = true;
});

onbFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = onbNameEl.value.trim();
  if (!name) {
    onbNameEl.focus();
    return;
  }
  localProfile = {
    name,
    birthday: onbBirthdayEl.value.trim(),
    onboarded: true,
  };
  saveLocalProfile();
  onboardingModalEl.hidden = true;
  applyProfileToUi();
  const { isToday } = checkBirthdayToday(localProfile.birthday);
  toast(isToday ? `🎂 Selamat ulang tahun, ${name}!` : `Selamat datang, ${name}!`);
});

// ------------------------------------------------------------------ init

async function init(): Promise<void> {
  initTheme();
  applyI18nToDom();
  applyPageStyle();
  if (isMobileViewport()) {
    setMobileSidebarOpen(false);
  }
  applySidebarCollapsed();
  renderEmojiPicker();
  initDbControls();
  try {
    sections = await api.listSections();
    pages = await api.listPages();
  } catch {
    sections = [{ id: "pribadi", name: "Pribadi", position: 1, collapsed: false }];
    pages = [];
    toast("Gagal memuat data dari penyimpanan");
  }
  const visible = pages.filter((p) => isPageVisible(pages, p));
  const last = localStorage.getItem(LAST_PAGE_KEY);
  const target = visible.find((p) => p.id === last) ?? visible[0];
  if (isMobileViewport()) {
    mSuppressReaderSwitch = true;
    if (target) {
      await openPage(target.id);
    } else {
      const page = await createPage(null);
      if (page) showPage(page, false);
      else showEmptyState();
    }
    mSuppressReaderSwitch = false;
    setMobileView("hub");
  } else if (target) {
    await openPage(target.id);
  } else {
    const page = await createPage(null);
    if (page) showPage(page, true);
    else showEmptyState();
  }
  renderSidebar();
  updateNavButtons();
  applyProfileToUi();
  if (!localProfile.onboarded) {
    openOnboarding(false);
  }
  void initCloudAuth();
}

void init();
