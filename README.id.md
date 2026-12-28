<div align="center">
  <img src="public/ennoia-app-icon.png" alt="Logo Ennoia" width="128" height="128" />
  <h1>ἔννοια — Ennoia</h1>
  <p>
    <strong>Ruang tenang untuk berpikir, memetakan, dan berkarya.</strong><br/>
    Ruang kerja &amp; teman belajar lokal (<em>offline-first</em>) lintas platform dibangun dengan <strong>Rust, Tauri 2 &amp; SQLite</strong> — catatan blok, rumus KaTeX offline, database multi-tampilan, peta relasi per-project, Widget Layar Utama Android asli, Voice English, dan enkripsi AES-256-GCM.
  </p>
  <p>
    <a href="README.md">Read in English</a>
  </p>
</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/showcase/ennoia-portfolio-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/showcase/ennoia-portfolio-light.png" />
    <img src="docs/showcase/ennoia-portfolio-dark.png" alt="Pratinjau Workspace ἔννοια — Ennoia" width="100%" />
  </picture>
</p>

---

## Galeri Tampilan

| Mode Terang (*Warm Chalk*) | Mode Gelap (*Obsidian*) |
| :---: | :---: |
| <img src="docs/showcase/ennoia-portfolio-light.png" alt="Ennoia Warm Chalk Light Mode" width="100%" /> | <img src="docs/showcase/ennoia-portfolio-dark.png" alt="Ennoia Obsidian Dark Mode" width="100%" /> |

| Peta Relasi &amp; Graph (*Warm Chalk*) | Peta Relasi &amp; Graph (*Obsidian Dark*) |
| :---: | :---: |
| <img src="docs/showcase/ennoia-portfolio-graph-light.png" alt="Ennoia Graph Warm Chalk" width="100%" /> | <img src="docs/showcase/ennoia-portfolio-graph-dark.png" alt="Ennoia Graph Obsidian Dark" width="100%" /> |

| Aplikasi Android &amp; Widget Layar Utama | Banner Brand Ennoia |
| :---: | :---: |
| <img src="docs/showcase/ennoia-portfolio-mobile-dual.png" alt="Ennoia Android & Home Screen Widgets" width="100%" /> | <img src="docs/showcase/ennoia-brand-banner.jpg" alt="Banner Brand Ennoia" width="100%" /> |

---

## Fitur Utama

- **Editor Blok & Matematika Offline (KaTeX)**: lebih dari 20 jenis blok (H1–H3, daftar, to-do, toggle, callout, blok kode `highlight.js`, tabel, tanggal, gambar, lampiran, mention `@`, daftar isi) serta rumus LaTeX inline (`$...$`) & display (`$$...$$`) 100% offline.
- **Database Multi-Tampilan & Inline Database**: 6 tampilan (**Tabel** dengan kolom *drag-resize*, **Kanban**, **Galeri**, **Daftar**, **Kalender**, **Timeline**), properti kustom tanpa batas, dan **Side Peek** geser.
- **Graph & Kanvas Mapping per Project**: peta relasi terisolasi tiap project dengan tata letak *Force-Directed* & *Layered Flow* di mesin Rust.
- **Aplikasi Android Khusus + 17 Widget**: 12 widget interaktif di dalam aplikasi + **5 Widget Layar Utama Android asli** (*To-Do Hari Ini*, *Progress Roadmap*, *Agenda*, *Timer Fokus*, *Aksi Cepat*).
- **Multi-Bahasa & 9 Pilihan Tema**: Bahasa **English (default)** & **Bahasa Indonesia**, 4 tema terang (*Warm Chalk*, *Warm Pure*, *Sepia Paper*, *Cool Mist*) + 5 tema gelap (*Obsidian Black*, *Graphite Matte*, *Pitch OLED*, *Emerald Nocturne*, *Aurora Nebula*), serta modal **Pengaturan 6 Tab (`Ctrl+,`)**.
- **Sinkronisasi Cloud & Enkripsi E2EE (Opsional)**: dukung Supabase milik sendiri via `.env` dengan RLS ketat dan enkripsi **AES-256-GCM** di mesin Rust.

## Menjalankan & Pengujian

```bash
npm install
npm run tauri dev                               # Mode pengembangan Desktop
npm test                                        # 25 tes unit Frontend
cargo test --manifest-path src-tauri/Cargo.toml # 21 tes unit Rust (SQLite, FTS5, Graph, Crypto)
npx tsc --noEmit                                # Pemeriksaan tipe TypeScript
npx tauri build                                 # Bangun aplikasi Desktop (.exe / MSI / NSIS)
npx tauri android build --apk --target aarch64  # Bangun APK Android
```

## Sinkronisasi Cloud (Opsional)

Secara default Ennoia berjalan **100% lokal tanpa internet**. Untuk mengaktifkan sinkronisasi Laptop ↔ Android:
1. Jalankan SQL di [`supabase/migrations/001_ennoia_sync_schema.sql`](supabase/migrations/001_ennoia_sync_schema.sql) pada proyek Supabase milikmu.
2. Salin `.env.example` menjadi `.env` lalu isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. File `.env`, keystore (`*.keystore`), dan database lokal (`*.db`) otomatis diabaikan oleh `.gitignore` agar tidak pernah bocor ke repository.

## Lisensi

Lisensi MIT — lihat [`LICENSE`](LICENSE).
