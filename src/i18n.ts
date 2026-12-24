// Lightweight multi-language (i18n) module for Ennoia.
// Default language is English ("en"), with full Bahasa Indonesia ("id") support.

export type Lang = "en" | "id";

export const LANG_KEY = "ennoia.lang";

export const LANGUAGES: Array<{ id: Lang; label: string; native: string; flag: string }> = [
  { id: "en", label: "English", native: "English (Default)", flag: "🇬🇧" },
  { id: "id", label: "Indonesian", native: "Bahasa Indonesia", flag: "🇮🇩" },
];

const EN = {
  // Sidebar & Navigation
  searchPlaceholder: "Search or ask…",
  home: "Home",
  newPage: "New page",
  askAi: "Ask AI",
  voiceEnglish: "Voice English",
  library: "Library",
  graphAndMap: "Graph & Map",
  upcomingAgenda: "Upcoming",
  recents: "Recents",
  favorites: "Favorites",
  customizeSidebar: "⚙ Customize sidebar",
  showInSidebar: "Show in sidebar",
  trash: "Trash",
  settings: "Settings",
  untitled: "Untitled",
  saved: "Saved",

  // Topbar & Editor
  share: "Share",
  outline: "Outline",
  backlinks: "Backlinks",
  noHeadings: "No headings yet",
  noBacklinks: "No backlinks yet",
  fullWidth: "Full width",
  smallText: "Small text",

  // Onboarding
  onbWelcome: "ἔννοια — Welcome",
  onbWelcomeSub: "Choose your language, default theme, and a short local profile to get started.",
  onbEditTitle: "Local Profile & Preferences",
  onbEditSub: "Update your language, theme, display name, or birthday.",
  onbLangLabel: "1. Language",
  onbThemeLabel: "2. Choose Default Theme",
  onbIdentityLabel: "3. Local Identity",
  onbNameLabel: "Display name",
  onbNamePlaceholder: "e.g. Hilal",
  onbBirthdayLabel: "Birthday (optional)",
  onbPrivacy: "🔒 Stored 100% locally on this device — never sent to any server. Your birthday is only used to show a personal birthday greeting in your workspace.",
  onbStart: "Start Workspace →",
  onbSave: "Save Changes",
  onbCancel: "Cancel",
  themeChalkDesc: "Warm linen paper",
  themePureDesc: "Clean & bright",
  themeObsidianDesc: "Dark & focused",
  themeSystemName: "System",
  themeSystemDesc: "Follow device",

  // Birthday Banner
  bdayTitle: "Happy Birthday",
  bdaySub: "Wishing you a year filled with brilliant ideas, good health, and meaningful breakthroughs.",
  close: "Close",

  // Settings Modal Tabs & Sections
  setNavTitle: "Settings",
  setTabProfile: "Profile & Identity",
  setTabAppearance: "Appearance & Language",
  setTabEditor: "Editor & Sidebar",
  setTabCloud: "Cloud & E2EE",
  setTabData: "Data & Backup",
  setTabAbout: "About & Shortcuts",

  setProfileTitle: "Local Device Identity",
  setProfileDesc: "Saved 100% locally on this device (localStorage) and never sent to any external server.",
  setProfileBdayHint: "Birthday (for birthday greeting)",
  setProfileReopenOnb: "✨ Open Welcome Setup",
  setProfileSaveBtn: "Save Profile",
  setProfileSavedToast: "Local profile updated",
  setProfileTodayBday: "Today is your birthday! Your greeting is displayed in the workspace.",

  setLangTitle: "Interface Language",
  setLangDesc: "Switch the workspace interface between English (default) and Bahasa Indonesia instantly.",
  setModeTitle: "Theme Mode",
  modeLight: "Light",
  modeDark: "Dark",
  modeSystem: "System",
  setLightTitle: "Light Theme Presets",
  setLightDesc: "Pick the paper tone that feels best on your eyes — including Warm Chalk (warm linen stone).",
  setDarkTitle: "Dark Theme Presets",
  setAccentTitle: "Accent Color",

  setTypoTitle: "Typography & Page Layout",
  setFontLabel: "Document font",
  setFontSub: "Applied across all note pages",
  setSmallTextLabel: "Small text",
  setSmallTextSub: "Show more lines on screen at once",
  setFullWidthLabel: "Full page width (100%)",
  setFullWidthSub: "Expand writing canvas and database tables",
  setOutlineLabel: "Right Panel (Outline & Backlinks)",
  setOutlineSub: "Show heading outline and linked pages on the right",
  setSidebarTitle: "Sidebar Sections",
  setUpcomingSub: "Tasks and upcoming due dates",
  setRecentsSub: "Recently opened pages",
  setFavsSub: "Starred pages",

  setCloudTitle: "Supabase Cloud Sync (Optional)",
  setCloudConnected: "Connected as",
  setCloudConnectedSub: "Data syncs securely with Row-Level Security.",
  setCloudOffline: "Currently running 100% local (offline-first). Sign in to Cloud to sync between Desktop & Android.",
  setCloudManage: "Manage Account & Sync",
  setCloudSignIn: "Sign In / Sign Up Cloud",
  setCloudSyncNow: "Sync Now",
  setE2eeTitle: "Rust End-to-End Encryption (AES-256-GCM)",
  setE2eeDesc: "Your passphrase stays only on your device — data is encrypted in Rust before leaving for Cloud. Status:",
  setE2eeActive: "Active 🔐",
  setE2eeOff: "Off",
  setE2eeBtnOn: "Change / Disable E2EE Key",
  setE2eeBtnOff: "Enable E2EE Key",

  setMdTitle: "Markdown & Vault (Rust Engine)",
  setMdDesc: "Export your entire workspace to standard Markdown files (compatible with Obsidian & any text editor) or import .md files.",
  setExportAll: "Export All to Markdown",
  setImportMd: "Import from Markdown",
  setDbTitle: "SQLite & AES-256 Encrypted Backups",
  setDbDesc: "Save a full local SQLite (.db) snapshot or an AES-256 encrypted archive (.ennoia-enc) safe for USB or cloud drives.",
  setBackupDb: "Backup Database (.db)",
  setRestoreDb: "Restore Database (.db)",
  setBackupE2ee: "Export Encrypted (.ennoia-enc)",
  setRestoreE2ee: "Restore Encrypted",

  setAboutSub: "Local-First Knowledge Workspace · Rust + Tauri 2 + SQLite",
  setAboutEngines: "Native Rust compute engines active: SQLite FTS5 BM25 Search, Markdown/Vault Exporter, Force-Directed & DAG Graph Layout, and AES-256-GCM + PBKDF2 E2EE.",
  setShortcutsBtn: "Keyboard Shortcuts (Ctrl+/)",
  setGithubBtn: "GitHub Open Source",
  setVoiceBtn: "Open Voice English Practice",

  // App Menu
  menuFromTemplate: "New page from template",
  menuSettings: "⚙️ Settings (Ctrl+,)",
  menuProfile: "👤 Profile, Birthday & Welcome Setup…",
  menuCloud: "☁️ Cloud Account & Sync…",
  menuVoice: "🎧 Voice English — speaking practice…",
  menuTplGallery: "📋 Template Gallery…",
  menuNewDb: "🗂️ New database page",
  menuNewMap: "🗺️ New relation map page",
  menuOpenGraph: "🕸️ Open Graph & Relation Map",
  menuExportPage: "⬇ Export page to Markdown",
  menuExportAll: "🗂 Export all pages",
  menuImportMd: "📥 Import from Markdown",
  menuBackupDb: "💾 Backup database",
  menuRestoreDb: "♻ Restore database",
  menuBackupE2ee: "🔐 Export encrypted backup (AES-256)…",
  menuRestoreE2ee: "🔓 Restore encrypted backup…",
  menuShortcuts: "⌨️ Keyboard shortcuts (Ctrl+/)",
  menuAppearance: "Appearance",
  menuLightStyles: "Light Theme",
  menuDarkStyles: "Dark Theme",
  menuAccent: "Accent",

  // Mobile Sheet
  mOfflineSub: "Offline local mode · Tap to sign in Cloud",
  mOnlineSub: "Connected to Supabase Cloud",
  mSettings: "Settings",
  mProfile: "Profile, Birthday & Theme",
  mCloudOn: "Cloud Account & Sync",
  mCloudOff: "Sign In / Sign Up Cloud",
  mSyncNow: "Sync now",
  mVoice: "Voice English — speaking practice",
  mNewDb: "New Database",
  mNewMap: "New Relation Map",
  mOpenTrash: "Open Trash",

  // Home greetings
  greetMorning: "Good morning",
  greetAfternoon: "Good afternoon",
  greetEvening: "Good evening",
  langSwitched: "Language switched to English",
} as const;

export type I18nKey = keyof typeof EN;

const ID: Record<I18nKey, string> = {
  // Sidebar & Navigation
  searchPlaceholder: "Cari atau tanya…",
  home: "Beranda",
  newPage: "Halaman baru",
  askAi: "Tanya AI",
  voiceEnglish: "Voice English",
  library: "Perpustakaan",
  graphAndMap: "Graph & Peta",
  upcomingAgenda: "Agenda mendatang",
  recents: "Terbaru",
  favorites: "Favorit",
  customizeSidebar: "⚙ Sesuaikan sidebar",
  showInSidebar: "Tampilkan di sidebar",
  trash: "Sampah",
  settings: "Pengaturan",
  untitled: "Tanpa judul",
  saved: "Tersimpan",

  // Topbar & Editor
  share: "Bagikan",
  outline: "Outline",
  backlinks: "Backlinks",
  noHeadings: "Belum ada heading",
  noBacklinks: "Belum ada backlink",
  fullWidth: "Lebar penuh",
  smallText: "Teks kecil",

  // Onboarding
  onbWelcome: "ἔννοια — Selamat datang",
  onbWelcomeSub: "Pilih bahasa, tema default, dan identitas lokal singkat sebelum mulai.",
  onbEditTitle: "Profil & Preferensi Lokal",
  onbEditSub: "Perbarui bahasa, tema default, nama panggilan, atau tanggal lahirmu.",
  onbLangLabel: "1. Bahasa / Language",
  onbThemeLabel: "2. Pilih Tema Default",
  onbIdentityLabel: "3. Identitas Lokal",
  onbNameLabel: "Nama panggilan",
  onbNamePlaceholder: "Contoh: Hilal",
  onbBirthdayLabel: "Tanggal lahir (opsional)",
  onbPrivacy: "🔒 Disimpan 100% lokal di perangkat ini — tidak pernah dikirim ke server mana pun. Tanggal lahir hanya dipakai untuk ucapan ulang tahun di ruang kerjamu.",
  onbStart: "Mulai Workspace →",
  onbSave: "Simpan Perubahan",
  onbCancel: "Batal",
  themeChalkDesc: "Kertas linen hangat",
  themePureDesc: "Terang & bersih",
  themeObsidianDesc: "Gelap & fokus",
  themeSystemName: "Sistem",
  themeSystemDesc: "Ikuti perangkat",

  // Birthday Banner
  bdayTitle: "Selamat Ulang Tahun",
  bdaySub: "Semoga tahun ini penuh ide brilian, kesehatan, dan pencapaian hebat.",
  close: "Tutup",

  // Settings Modal Tabs & Sections
  setNavTitle: "Pengaturan",
  setTabProfile: "Profil & Identitas",
  setTabAppearance: "Tampilan & Bahasa",
  setTabEditor: "Editor & Sidebar",
  setTabCloud: "Cloud & E2EE",
  setTabData: "Data & Cadangan",
  setTabAbout: "Tentang & Pintasan",

  setProfileTitle: "Identitas Lokal Perangkat",
  setProfileDesc: "Disimpan 100% di penyimpanan lokal perangkat ini (localStorage) dan tidak pernah dikirim ke server mana pun.",
  setProfileBdayHint: "Tanggal lahir (untuk ucapan ulang tahun)",
  setProfileReopenOnb: "✨ Buka Layar Pengaturan Awal",
  setProfileSaveBtn: "Simpan Profil",
  setProfileSavedToast: "Profil lokal diperbarui",
  setProfileTodayBday: "Hari ini ulang tahunmu! Ucapan otomatis tampil di ruang kerja.",

  setLangTitle: "Bahasa Antarmuka",
  setLangDesc: "Ganti bahasa antarmuka Ennoia antara English (default) dan Bahasa Indonesia secara instan.",
  setModeTitle: "Mode Tampilan",
  modeLight: "Terang",
  modeDark: "Gelap",
  modeSystem: "Sistem",
  setLightTitle: "Gaya Tema Terang (Light Presets)",
  setLightDesc: "Pilih nuansa kertas yang paling nyaman di matamu — termasuk Warm Chalk (krem linen hangat).",
  setDarkTitle: "Gaya Tema Gelap (Dark Presets)",
  setAccentTitle: "Warna Aksen",

  setTypoTitle: "Tipografi & Tata Letak Halaman",
  setFontLabel: "Gaya huruf dokumen",
  setFontSub: "Terapkan ke seluruh halaman catatan",
  setSmallTextLabel: "Teks kecil",
  setSmallTextSub: "Menampilkan lebih banyak baris dalam satu layar",
  setFullWidthLabel: "Lebar halaman penuh (100%)",
  setFullWidthSub: "Perluas area tulis & tabel database",
  setOutlineLabel: "Panel Kanan (Outline & Backlinks)",
  setOutlineSub: "Tampilkan daftar isi heading & halaman terkait di sisi kanan",
  setSidebarTitle: "Bagian Sidebar",
  setUpcomingSub: "Tugas & jadwal terdekat di sidebar",
  setRecentsSub: "Halaman yang baru dibuka",
  setFavsSub: "Daftar halaman berbintang",

  setCloudTitle: "Sinkronisasi Supabase Cloud (Opsional)",
  setCloudConnected: "Terhubung sebagai",
  setCloudConnectedSub: "Data disinkronkan secara aman dengan Row-Level Security.",
  setCloudOffline: "Saat ini bekerja 100% lokal (offline-first). Masuk akun Cloud jika ingin sinkronisasi Laptop & Android.",
  setCloudManage: "Kelola Akun & Sync",
  setCloudSignIn: "Masuk / Daftar Cloud",
  setCloudSyncNow: "Sinkronkan Sekarang",
  setE2eeTitle: "Enkripsi End-to-End Rust (AES-256-GCM)",
  setE2eeDesc: "Kunci sandi hanya disimpan di perangkatmu — data dienkripsi di mesin Rust sebelum dikirim ke Cloud. Status:",
  setE2eeActive: "Aktif 🔐",
  setE2eeOff: "Nonaktif",
  setE2eeBtnOn: "Ubah / Nonaktifkan Kunci E2EE",
  setE2eeBtnOff: "Aktifkan Kunci E2EE",

  setMdTitle: "Markdown & Vault (Mesin Rust)",
  setMdDesc: "Ekspor seluruh ruang kerja ke folder Markdown standar (kompatibel dengan Obsidian & editor teks lain) atau impor file .md.",
  setExportAll: "Ekspor Semua ke Markdown",
  setImportMd: "Impor dari Markdown",
  setDbTitle: "Cadangan SQLite & Terenkripsi AES-256",
  setDbDesc: "Simpan salinan penuh database lokal (.db) atau arsip terenkripsi (.ennoia-enc) yang aman disimpan di USB/Google Drive.",
  setBackupDb: "Cadangkan Basis Data (.db)",
  setRestoreDb: "Pulihkan Basis Data (.db)",
  setBackupE2ee: "Ekspor Terenkripsi (.ennoia-enc)",
  setRestoreE2ee: "Pulihkan Terenkripsi",

  setAboutSub: "Local-First Knowledge Workspace · Rust + Tauri 2 + SQLite",
  setAboutEngines: "Mesin komputasi native Rust aktif: SQLite FTS5 BM25 Search, Markdown/Vault Exporter, Force-Directed & DAG Graph Layout, dan AES-256-GCM + PBKDF2 E2EE.",
  setShortcutsBtn: "Pintasan Papan Tik (Ctrl+/)",
  setGithubBtn: "GitHub Open Source",
  setVoiceBtn: "Buka Latihan Voice English",

  // App Menu
  menuFromTemplate: "Halaman baru dari templat",
  menuSettings: "⚙️ Pengaturan (Ctrl+,)",
  menuProfile: "👤 Profil, Ulang Tahun & Tema Awal…",
  menuCloud: "☁️ Akun & Sinkronisasi Cloud…",
  menuVoice: "🎧 Voice English — latihan suara…",
  menuTplGallery: "📋 Galeri Templat Notion…",
  menuNewDb: "🗂️ Halaman database baru",
  menuNewMap: "🗺️ Halaman peta relasi baru",
  menuOpenGraph: "🕸️ Buka Graph & Peta Relasi",
  menuExportPage: "⬇ Ekspor halaman ke Markdown",
  menuExportAll: "🗂 Ekspor semua halaman",
  menuImportMd: "📥 Impor dari Markdown",
  menuBackupDb: "💾 Cadangkan basis data",
  menuRestoreDb: "♻ Pulihkan basis data",
  menuBackupE2ee: "🔐 Ekspor cadangan terenkripsi (AES-256)…",
  menuRestoreE2ee: "🔓 Pulihkan cadangan terenkripsi…",
  menuShortcuts: "⌨️ Pintasan papan tik (Ctrl+/)",
  menuAppearance: "Tampilan",
  menuLightStyles: "Gaya Tema Terang",
  menuDarkStyles: "Gaya Tema Gelap",
  menuAccent: "Aksen",

  // Mobile Sheet
  mOfflineSub: "Mode lokal offline · Ketuk untuk masuk Cloud",
  mOnlineSub: "Terhubung ke Supabase Cloud",
  mSettings: "Pengaturan (Settings)",
  mProfile: "Profil, Ulang Tahun & Tema Awal",
  mCloudOn: "Akun & Sinkronisasi Cloud",
  mCloudOff: "Masuk / Daftar Akun Cloud",
  mSyncNow: "Sinkronkan sekarang",
  mVoice: "Voice English — latihan suara",
  mNewDb: "Buat Database baru",
  mNewMap: "Buat Peta Relasi baru",
  mOpenTrash: "Buka Sampah",

  // Home greetings
  greetMorning: "Selamat pagi",
  greetAfternoon: "Selamat siang",
  greetEvening: "Selamat malam",
  langSwitched: "Bahasa diubah ke Bahasa Indonesia",
};

const DICTS: Record<Lang, Record<I18nKey, string>> = { en: EN, id: ID };

let currentLang: Lang = (() => {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === "en" || stored === "id") return stored;
  } catch {
    // ignore storage errors in tests/SSR
  }
  return "en";
})();

export function getLang(): Lang {
  return currentLang;
}

export function setLang(lang: Lang): void {
  currentLang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang;
  }
}

export function t(key: I18nKey): string {
  return DICTS[currentLang][key] ?? EN[key] ?? key;
}

export function applyI18nToDom(root: ParentNode = document): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = currentLang;
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-i18n]"))) {
    const key = el.dataset.i18n as I18nKey | undefined;
    if (key && key in EN) el.textContent = t(key);
  }
  for (const el of Array.from(root.querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]"))) {
    const key = el.dataset.i18nPlaceholder as I18nKey | undefined;
    if (key && key in EN) el.placeholder = t(key);
  }
}
