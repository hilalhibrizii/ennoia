<div align="center">
  <img src="public/ennoia-app-icon.png" alt="Ennoia Logo" width="128" height="128" />
  <h1>ἔννοια — Ennoia</h1>
  <p>
    <a href="https://github.com/hilalhibrizii/ennoia/actions/workflows/ci.yml"><img src="https://github.com/hilalhibrizii/ennoia/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/hilalhibrizii/ennoia/releases"><img src="https://img.shields.io/github/v/release/hilalhibrizii/ennoia?include_prereleases" alt="Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  </p>
  <p>
    <strong>Think clearly. Build calmly.</strong><br/>
    Local-first, cross-platform knowledge workspace &amp; study companion built with <strong>Rust, Tauri 2 &amp; SQLite</strong> — structured blocks, offline KaTeX math, multi-view databases, per-project visual graphs, native Android Home Screen Widgets, and AES-256-GCM E2EE sync.
  </p>
  <p>
    <a href="README.id.md">Baca dalam Bahasa Indonesia</a> ·
    <a href="#visual-showcase">Showcase</a> ·
    <a href="#features">Features</a> ·
    <a href="#getting-started">Getting Started</a> ·
    <a href="#optional-cloud-sync-supabase">Cloud Sync</a> ·
    <a href="#android-build">Android Build</a>
  </p>
</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/showcase/ennoia-portfolio-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/showcase/ennoia-portfolio-light.png" />
    <img src="docs/showcase/ennoia-portfolio-dark.png" alt="ἔννοια — Ennoia Workspace Preview" width="100%" />
  </picture>
</p>

---

## Visual Showcase

| Warm Chalk Light Mode | Obsidian Dark Mode |
| :---: | :---: |
| <img src="docs/showcase/ennoia-portfolio-light.png" alt="Ennoia Warm Chalk Light Mode" width="100%" /> | <img src="docs/showcase/ennoia-portfolio-dark.png" alt="Ennoia Obsidian Dark Mode" width="100%" /> |

| Per-Project Graph (Warm Chalk) | Per-Project Graph (Obsidian Dark) |
| :---: | :---: |
| <img src="docs/showcase/ennoia-portfolio-graph-light.png" alt="Ennoia Per-Project Graph Warm Chalk" width="100%" /> | <img src="docs/showcase/ennoia-portfolio-graph-dark.png" alt="Ennoia Per-Project Graph Obsidian Dark" width="100%" /> |

| Android App &amp; Native Home Screen Widgets | Brand Overview Banner |
| :---: | :---: |
| <img src="docs/showcase/ennoia-portfolio-mobile-dual.png" alt="Ennoia Android App & Home Screen Widgets" width="100%" /> | <img src="docs/showcase/ennoia-brand-banner.jpg" alt="Ennoia Brand Banner" width="100%" /> |

---

## Why Ennoia?

Most productivity workspaces force an unnecessary trade-off between structured planning, visual thinking, and true offline ownership.

**ἔννοια (Ennoia)** brings them together in a single lightweight **Rust + Tauri 2 + SQLite** binary (~4.3 MB desktop installer, ~15 MB native Android APK): your notes live 100% locally in SQLite with **FTS5 BM25 instant search**, offline **KaTeX** math rendering, **per-project visual graphs**, **9 curated themes** (including *Warm Chalk* and *Obsidian Black*), **English &amp; Indonesian UI**, **Voice English** practice, and optional **AES-256-GCM** end-to-end encrypted sync across Desktop and Android.

---

## Features

### 1. Rich Block Editor & Offline Math
- **20+ block types**: paragraphs, H1–H3, bulleted/numbered lists, checkable to-dos, collapsible toggles, callouts, quotes, dividers, syntax-highlighted code blocks (`highlight.js`), editable tables, dates, bookmarks, tables of contents, embedded images & attachments, and `@` page mentions.
- **Offline LaTeX / KaTeX**: full inline (`$...$`) and display (`$$...$$`) equation rendering bundled offline with zero external CDN requests.
- **Slash (`/`) commands**, Markdown shortcuts, multi-block selection, inline formatting toolbar, find & replace (`Ctrl+F`), and page locking.
- **Side Peek overlay**: open any database row, mention, or linked document in a resizable side drawer without losing context.

### 2. Multi-View Databases & Live Inline Databases
- **6 interactive views** per database: **Table** (with drag-resizable columns & custom column manager), **Kanban**, **Gallery**, **List**, **Calendar**, and **Timeline**.
- **Custom properties**: built-in Status, Priority, Due Date, Notes, plus unlimited custom columns (numeric, tag, or text).
- **Live Inline Databases**: embed live database tables inside regular documents and open individual rows directly in Side Peek.

### 3. Per-Project Knowledge Graph & Mapping Canvas
- **Scoped per project**: each project maintains its own isolated Graph & Mapping Canvas without global clutter.
- **Dual modes**: switch seamlessly between an automatic force-directed **Graph** and a freeform **Mapping Canvas**.
- **Flexible continuity models**: built-in presets for **Learning Paths** (*Prerequisite → Next*, *Concept → Practice*, *Deep Dive*, *Reference*) and **Product / Feature Mapping** (*Depends on*, *Blocks*, *Sub-feature*, *Data Flow*, *Bi-directional Integration*), plus **unlimited custom relation types** (color, line style, direction `→` / `↔` / `—`).
- **Promotable canvas cards**: brainstorm freeform feature/concept cards on the canvas and promote them into full Ennoia pages or database rows.

### 4. Dedicated Android Experience & Native Home Screen Widgets
- **Mobile-first Android shell**: matte charcoal design (`#191919`), thumb-zone bottom dock, native system-bar/IME insets, hardware Back button integration, and native bottom sheets for all actions.
- **12 interactive in-app widgets** with a toggleable Widget Gallery: *Daily #1 Focus*, *Today's To-Do*, *Roadmap Progress*, *Weekly Habit Tracker*, *Active Recall Flashcards*, *Upcoming Deadlines*, *Focus Pomodoro Timer*, *Target Countdown*, *Project Graph Pulse*, *Quick Capture Note*, *Quick Pins*, and *Streak & Summary*.
- **5 native Android Home Screen Widgets (`AppWidgetProvider`)**: *To-Do Hari Ini (4×2)*, *Progress Roadmap (4×2)*, *Agenda & Target (4×2)*, *Timer Fokus (2×2)*, and *Aksi Cepat (4×1)* reading directly from local `ennoia.db`.

### 5. Optional Self-Hosted Cloud Sync (Desktop ↔ Android)
- **Offline-first by default**: works completely offline out of the box with zero cloud account required.
- **Bring your own Supabase**: connect your own Supabase project via `.env` for bidirectional Last-Write-Wins sync, Realtime live updates, and strict PostgreSQL **Row Level Security (RLS)** so only your authenticated account can read or write your data.

### 6. Built-In Productivity Extras
- **Version history**: automatic & manual page snapshots with one-click restore.
- **Markdown & HTML portability**: import/export `.md`, export standalone `.html` web pages, print/save to PDF, and full SQLite database backup/restore.
- **Optional AI Assistant (BYOK via Groq)**: bring your own Groq API key for streaming summaries, quizzes, flashcards, and explanations grounded in your current page or workspace.

---

## Architecture

| Layer | Technology | Role |
| --- | --- | --- |
| **Desktop & Mobile Shell** | Rust + Tauri 2 | Native windowing, Android WebView + `AppWidgetProvider`, filesystem, SQLite IPC |
| **Local Storage** | Bundled SQLite (`rusqlite`) | Offline-first relational store with automatic schema migrations & sync bundling |
| **Frontend UI** | TypeScript + Vite | Zero-framework fast DOM editor, Canvas/SVG Graph engine, KaTeX, mobile shell |
| **Cloud Sync (Optional)** | Supabase (Auth + Postgres + Realtime) | Cross-device Last-Write-Wins sync protected by per-user RLS policies |

---

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) 20+
- [Rust & Cargo](https://rustup.rs/)
- Windows WebView2 (pre-installed on Windows 10/11) or platform equivalents for macOS/Linux

### Run Locally (Desktop)

```bash
git clone https://github.com/hilalhibrizii/ennoia.git
cd ennoia
npm install

# Start Desktop development mode
npm run tauri dev

# Build production desktop executable & installers
npx tauri build
```

### Run Unit Tests & Typecheck

```bash
npm test                                        # 19 TypeScript unit tests (node --test)
cargo test --manifest-path src-tauri/Cargo.toml # 16 Rust SQLite & sync tests
npx tsc --noEmit                                # Strict TypeScript verification
```

---

## Optional Cloud Sync (Supabase)

Ennoia runs **100% offline** without any `.env` file. To enable Laptop ↔ Android Cloud Sync:

1. Create a free project at [supabase.com](https://supabase.com).
2. Run the SQL migration in [`supabase/migrations/001_ennoia_sync_schema.sql`](supabase/migrations/001_ennoia_sync_schema.sql) in the Supabase SQL Editor.
3. Copy `.env.example` to `.env` and fill in your project's public URL and publishable key:
   ```bash
   cp .env.example .env
   ```
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
   ```
4. Rebuild or restart Ennoia — the **Cloud** button will connect securely to your Supabase instance with strict per-user RLS.

> **Security note:** `.env`, signing keystores (`*.keystore`), and local databases (`*.db`) are strictly gitignored. Never commit service-role keys or personal signing certificates.

---

## Android Build

Requires **JDK 17**, **Android SDK** (`ANDROID_HOME`), **NDK 27+** (`NDK_HOME`), and Rust Android targets (`rustup target add aarch64-linux-android`).

```bash
# Build release ARM64 APK
npx tauri android build --apk --target aarch64
```

To sign the generated APK for installation on Android devices, align with `zipalign` and sign with `apksigner` using your local keystore (never committed to git).

---

## Keyboard Shortcuts (Desktop)

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` / `Ctrl+P` | Quick Search / Command Switcher |
| `Ctrl+N` | New Page |
| `Ctrl+G` | Open Per-Project Graph & Mapping Canvas |
| `Ctrl+\` | Toggle Sidebar |
| `Ctrl+Shift+L` | Toggle Light / Dark Theme |
| `Ctrl+Shift+P` | Toggle Side Peek |
| `Alt+Click` | Open any page or row in Side Peek |
| `Ctrl+F` | Find & Replace in Page |
| `Ctrl+S` | Force Save Now |
| `/` and `@` | Slash Block Menu / Page Mention |
| `Ctrl+/` | Open Full Keyboard Shortcuts Reference |

---

## Contributing

Contributions are very welcome! Check out the [`good first issue`](https://github.com/hilalhibrizii/ennoia/labels/good%20first%20issue) and [`help wanted`](https://github.com/hilalhibrizii/ennoia/labels/help%20wanted) issues, and read [`CONTRIBUTING.md`](CONTRIBUTING.md) to get started.

## License

MIT License — see [`LICENSE`](LICENSE) for details.
