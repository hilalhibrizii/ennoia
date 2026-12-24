<div align="center">
  <img src="public/ennoia-app-icon.png" alt="Logo Ennoia" width="128" height="128" />
  <h1>Ennoia</h1>
  <p>
    <strong>Ruang kerja &amp; catatan lokal (offline-first) lintas platform yang menggabungkan editor blok &amp; database multi-tampilan ala Notion dengan Graph &amp; Kanvas Mapping per-project ala Obsidian, Widget Layar Utama Android, serta Sinkronisasi Cloud opsional.</strong>
  </p>
  <p>
    <a href="README.md">Read in English</a>
  </p>
</div>

---

## Fitur Utama

- **Editor Blok & Matematika Offline (KaTeX)**: lebih dari 20 jenis blok (H1–H3, daftar, to-do, toggle, callout, blok kode `highlight.js`, tabel, tanggal, gambar, lampiran, mention `@`, daftar isi) serta rumus LaTeX inline (`$...$`) & display (`$$...$$`) 100% offline.
- **Database Multi-Tampilan & Inline Database**: 6 tampilan (**Tabel** dengan kolom *drag-resize*, **Kanban**, **Galeri**, **Daftar**, **Kalender**, **Timeline**), properti kustom tanpa batas, dan **Side Peek** geser.
- **Graph & Kanvas Mapping per Project**: peta relasi terisolasi tiap project dengan preset model kesinambungan **Pembelajaran** dan **Project/Fitur**, tipe relasi kustom tanpa batas, serta kartu kanvas yang bisa dipromosikan jadi halaman.
- **Aplikasi Android Khusus + Widget**:
  - Antarmuka khusus HP Android (tema gelap matte `#191919`, *bottom dock* ergonomis, tombol Back native, *bottom sheet*).
  - **12 Widget Interaktif di dalam aplikasi** (*1 Fokus Utama*, *To-Do*, *Progress Roadmap*, *Habit Tracker*, *Flashcard Active Recall*, *Agenda*, *Timer Fokus*, *Hitung Mundur*, *Peta Project*, *Catatan Cepat*, *Pintasan*, *Streak*).
  - **5 Widget Layar Utama (Home Screen) Android asli** (*To-Do Hari Ini*, *Progress Roadmap*, *Agenda & Target*, *Timer Fokus*, *Aksi Cepat*).
- **Sinkronisasi Cloud Opsional (Laptop ↔ Android)**: dukung Supabase milik sendiri via `.env` dengan kebijakan **Row Level Security (RLS)** ketat per akun dan pembaruan *Realtime*.
- **Portabilitas & AI Opsional**: ekspor/impor Markdown, ekspor halaman web HTML mandiri, cetak PDF, cadangan SQLite, riwayat versi, serta asisten AI opsional (BYOK via Groq).

## Menjalankan & Pengujian

```bash
npm install
npm run tauri dev                               # Mode pengembangan Desktop
npm test                                        # 19 tes unit Frontend
cargo test --manifest-path src-tauri/Cargo.toml # 16 tes SQLite & Sync Rust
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
