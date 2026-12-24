# ἔννοια — Ennoia Application Overview

**Ennoia (`ἔννοια`)** is a local-first, cross-platform knowledge workspace built with **Rust + Tauri 2 + bundled SQLite** and a lightweight, zero-framework **TypeScript + Vite** frontend. It combines Notion-style structured blocks and multi-view databases with Obsidian-style per-project Graphs and Relation Maps, native Android Home Screen Widgets, Voice English practice, and optional end-to-end encrypted Cloud Sync.

---

## 1. Core Architecture

| Layer | Technology | Responsibility |
| --- | --- | --- |
| **Native Backend & Compute** | Rust + Tauri 2 (`src-tauri/src/`) | Local SQLite persistence, FTS5 full-text search, Markdown/HTML/Vault export, Force-Directed & DAG graph layout, AES-256-GCM encryption |
| **Database** | Bundled SQLite 3 (`rusqlite`, Schema v7) | Pages, blocks, sidebar sections, versions, comments, relations, canvas positions, FTS5 virtual search index |
| **Desktop & Web UI** | Vanilla TypeScript + Vite (`src/`) | Block editor, multi-view databases, interactive Graph/Relation Canvas, Side Peek, 6-tab Settings modal, i18n (EN/ID) |
| **Math & Code Rendering** | Offline KaTeX + `highlight.js` | Inline (`$...$`) & display (`$$...$$`) LaTeX math and syntax-highlighted code blocks 100% offline |
| **Android Native** | Tauri Android + Kotlin (`EnnoiaWidgets.kt`) | Dedicated mobile UI, hardware Back button bridge, 12 in-app widgets, 5 native Android Home Screen `AppWidgetProvider`s |
| **Optional Cloud Sync** | Supabase (PostgreSQL + RLS + Realtime) | Optional cross-device sync (Desktop ↔ Android) with strict Row-Level Security and client-side Rust AES-256-GCM E2EE |

---

## 2. Native Rust Compute Engines (`src-tauri/src/`)

- **`db.rs`** — Schema migrations (`SCHEMA_V1`–`SCHEMA_V7`), transactional CRUD for pages, blocks, database rows/columns, comments, page versions, sidebar sections, relation links, and database backup/restore.
- **`search.rs`** — **SQLite FTS5 + BM25** full-text search index with snippet highlighting and fast fallback query tokenization.
- **`markdown_engine.rs`** — Parses Markdown into Ennoia blocks, exports individual pages or entire vaults to standard Markdown folders (Obsidian-compatible), and exports standalone styled HTML documents.
- **`graph_engine.rs`** — Computes deterministic **Force-Directed** (Fruchterman–Reingold) and **Layered DAG Flow** layouts for project relation graphs and canvases.
- **`crypto.rs`** — **AES-256-GCM** authenticated encryption with **PBKDF2-HMAC-SHA256** key derivation (`ENNOIA-E2EE-V1` compact format) for both E2EE cloud sync payloads and `.ennoia-enc` encrypted vault backups.
- **`lib.rs`** — Tauri IPC command registry exposing all Rust engines safely to Desktop & Android frontends.

---

## 3. Feature Breakdown

### A. Block Editor & Knowledge Authoring
- 20+ block types: Paragraphs, Headings (`H1`–`H3`), Bulleted/Numbered/To-Do lists, Toggles, Callouts, Quotes, Dividers, Code blocks with syntax highlighting, Tables, Inline & Display LaTeX Equations (`KaTeX`), Bookmarks, Images, File Attachments, `@` Page Mentions, and Table of Contents.
- Slash commands (`/`), live Markdown shortcuts (`#`, `-`, `[]`, `>`, `` ``` ``), drag-and-drop block reordering, inline formatting bar, **Side Peek** drawer for nested reading, right-hand **Outline & Backlinks** panel, page locking, comments, and version history snapshots.

### B. Multi-View Databases & Inline Databases
- 6 synchronized views over the same data: **Table** (with drag-resizable columns), **Kanban Board**, **Gallery**, **List**, **Calendar**, and **Timeline**.
- Unlimited custom columns (text, select, status, priority, number, date, checkbox, URL) plus inline database embeds inside any note page.

### C. Per-Project Graph & Relation Map
- Isolated knowledge graphs per project (plus Global view) with switchable continuity models (**Learning Path** and **Project/Feature Mapping**) and unlimited custom relation types.
- Interactive canvas with draggable cards, typed directional edges, Rust-computed auto-layout (Force-Directed & Layered Flow), and one-click promotion of canvas cards into full pages.

### D. Dedicated Android App & Widgets
- Ergonomic dark-matte mobile UI with bottom dock, pull-up action sheets, and native Android hardware Back button support.
- **12 Interactive In-App Widgets**: Primary Focus, To-Do, Roadmap Progress, Habit Tracker, Active Recall Flashcards, Upcoming Agenda, Focus Timer, Countdown, Project Map, Quick Capture, Shortcuts, and Streak.
- **5 Native Android Home Screen Widgets**: Today's To-Do, Roadmap Progress, Upcoming & Deadlines, Focus Timer, and Quick Actions.

### E. Voice English & Optional AI Assistant
- **Voice English (`src/voice.ts`, `src/speech.ts`)**: Listen to English notes/courses with sentence chunking and practice speaking/pitching with live pronunciation/word-overlap scoring.
- **Optional BYOK AI Chat (`src/ai.ts`, `src/chat.ts`)**: Context-aware workspace assistant using your own API key (zero telemetry, disabled by default).

### F. Personalization, Multi-Language & Privacy
- **Multi-Language (`src/i18n.ts`)**: **English (Default)** and **Bahasa Indonesia**, switchable live without reload in Onboarding or Settings.
- **Themes**:
  - **4 Light Presets**: *Warm Chalk* (`#F3F2EE` / `#ECEAE3`), *Warm Pure*, *Sepia Paper*, *Cool Mist*.
  - **5 Dark Presets**: *Obsidian Black* (`#121214`), *Graphite Matte*, *Pitch OLED*, *Emerald Nocturne*, *Aurora Nebula*.
  - **6 Accent Colors** + System theme sync.
- **Local-Only Onboarding & Profile**: Stores display name and optional birthday strictly in device `localStorage` (never transmitted to any server) for personalized greetings and an automatic birthday banner.
- **Dedicated 6-Tab Settings Modal (`Ctrl+,`)**: *Profile & Identity*, *Appearance & Language*, *Editor & Sidebar*, *Cloud & E2EE*, *Data & Backup*, and *About & Shortcuts*.

---

## 4. Key Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` | Quick Switcher & FTS5 Search |
| `Ctrl+N` | Create New Page |
| `Ctrl+,` | Open Settings |
| `Ctrl+G` | Open Graph & Relation Map |
| `Ctrl+\` | Toggle Sidebar |
| `Ctrl+Shift+L` | Toggle Light / Dark Theme |
| `Ctrl+/` | Open Keyboard Shortcuts Reference |
| `F2` | Inline Rename Active Page in Sidebar |
| `Alt+Left` / `Alt+Right` | Navigate Back / Forward |
