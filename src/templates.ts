import type { Block, BlockType } from "./api.ts";
import { PITCHING_COURSE } from "./course.ts";
import { newBlock } from "./lib.ts";

export interface DbTemplateRow {
  title: string;
  icon?: string;
  status?: "belum" | "jalan" | "tertunda" | "selesai";
  priority?: "tinggi" | "sedang" | "rendah";
  note?: string;
  dueDateOffsetDays?: number;
  custom?: Record<string, string>;
}

export interface TemplateChild {
  title: string;
  icon: string;
  kind: "doc" | "db";
  columns?: string[];
  rows?: DbTemplateRow[];
  build: () => Block[];
}

export interface PageTemplate {
  id: string;
  label: string;
  hint: string;
  icon: string;
  title: string;
  category?: "dokumen" | "database";
  kind?: "doc" | "db";
  columns?: string[];
  rows?: DbTemplateRow[];
  /** Optional sub-pages created under the root page (multi-page course templates). */
  children?: TemplateChild[];
  build: () => Block[];
}

function b(type: BlockType, content = "", extra: Partial<Block> = {}): Block {
  return { ...newBlock(type), content, ...extra };
}

function callout(emoji: string, content: string): Block {
  return b("callout", content, { meta: JSON.stringify({ emoji }) });
}

function todayLabel(): string {
  return new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(),
  );
}

export const TEMPLATES: PageTemplate[] = [
  {
    id: "kosong",
    label: "Halaman kosong",
    hint: "Mulai dari nol",
    icon: "📄",
    title: "",
    build: () => [b("paragraph")],
  },
  {
    id: "rapat",
    label: "Catatan rapat",
    hint: "Agenda, keputusan, tindak lanjut",
    icon: "🗓️",
    title: "Catatan Rapat",
    build: () => [
      callout("📌", "Tanggal: — · Peserta: — · Pimpinan rapat: —"),
      b("h2", "Agenda"),
      b("bulleted", "Pembahasan pertama"),
      b("bulleted", "Pembahasan kedua"),
      b("h2", "Keputusan"),
      b("paragraph", "Tulis keputusan yang disepakati di sini."),
      b("h2", "Tindak lanjut"),
      b("todo", "Tugas — penanggung jawab — tenggat"),
      b("todo", "Tugas — penanggung jawab — tenggat"),
    ],
  },
  {
    id: "proyek",
    label: "Rencana proyek",
    hint: "Tujuan, tonggak, risiko, tugas",
    icon: "🚀",
    title: "Rencana Proyek",
    build: () => [
      callout("🎯", "Tujuan proyek: jelaskan hasil akhir yang ingin dicapai."),
      b("h2", "Ringkasan"),
      b("paragraph", "Latar belakang dan ruang lingkup proyek."),
      b("h2", "Tonggak waktu"),
      b("todo", "Riset dan validasi kebutuhan"),
      b("todo", "Rancang solusi"),
      b("todo", "Bangun dan uji"),
      b("todo", "Rilis dan evaluasi"),
      b("h2", "Pembagian tugas"),
      b(
        "table",
        JSON.stringify({
          rows: [
            ["Tugas", "Penanggung jawab", "Status"],
            ["Riset", "", "Belum"],
            ["Desain", "", "Belum"],
            ["Implementasi", "", "Belum"],
          ],
        }),
      ),
      b("h2", "Risiko"),
      b("toggle", "Risiko utama", { collapsed: false }),
      b("paragraph", "Jelaskan kemungkinan hambatan dan rencana cadangannya.", { depth: 1 }),
      b("toggle", "Catatan tambahan", { collapsed: true }),
      b("paragraph", "Detail yang bisa dibuka saat diperlukan.", { depth: 1 }),
    ],
  },
  {
    id: "jurnal",
    label: "Jurnal harian",
    hint: "Syukur, fokus, refleksi",
    icon: "📅",
    title: `Jurnal ${todayLabel()}`,
    build: () => [
      b("h2", "Yang saya syukuri"),
      b("bulleted", "Tulis tiga hal baik hari ini"),
      b("bulleted", ""),
      b("h2", "Fokus hari ini"),
      b("todo", "Satu hal terpenting yang harus selesai"),
      b("todo", "Hal penting berikutnya"),
      b("h2", "Catatan & refleksi"),
      b("paragraph", "Apa yang berjalan baik? Apa yang bisa diperbaiki besok?"),
      b("divider"),
      b("quote", "Tulis kutipan atau pengingat untuk dirimu sendiri."),
    ],
  },
  {
    id: "tugas",
    label: "Daftar tugas",
    hint: "To-do terkelompok",
    icon: "✅",
    title: "Daftar Tugas",
    build: () => [
      b("h2", "Hari ini"),
      b("todo", "Tugas prioritas pertama"),
      b("todo", "Tugas prioritas kedua"),
      b("h2", "Minggu ini"),
      b("todo", "Tugas yang belum mendesak"),
      b("todo", "Tugas yang belum mendesak"),
      b("h2", "Nanti"),
      b("todo", "Ide yang bisa ditunda"),
      callout("💡", "Centang tugas yang selesai — semuanya tersimpan otomatis."),
    ],
  },
  {
    id: "belajar",
    label: "Materi belajar",
    hint: "Pertanyaan kunci, ringkasan, latihan",
    icon: "📚",
    title: "Materi Belajar",
    build: () => [
      callout("🎓", "Topik: — · Sumber: —"),
      b("h2", "Pertanyaan kunci"),
      b("numbered", "Apa inti dari materi ini?"),
      b("numbered", "Mengapa hal ini penting?"),
      b("numbered", "Bagaimana penerapannya dalam contoh nyata?"),
      b("h2", "Ringkasan"),
      b("paragraph", "Tulis penjelasan dengan bahasamu sendiri di sini."),
      b("h2", "Istilah penting"),
      b("toggle", "Istilah pertama"),
      b("paragraph", "Definisi singkat dan contohnya.", { depth: 1 }),
      b("toggle", "Istilah kedua"),
      b("paragraph", "Definisi singkat dan contohnya.", { depth: 1 }),
      b("h2", "Latihan"),
      b("numbered", "Tulis pertanyaan latihan di sini."),
      b("paragraph", "Jawaban: "),
      callout("✨", "Klik ✨ Tanya Ennoia lalu pilih Ringkas, Kuis, atau Flashcard untuk belajar dari halaman ini."),
    ],
  },
  {
    id: "english-pitching",
    label: "English for Client Pitching",
    hint: "Kursus 8 minggu: 30 kalimat emas, discovery, demo, negosiasi, roadmap & roleplay AI",
    icon: PITCHING_COURSE.rootIcon,
    title: PITCHING_COURSE.rootTitle,
    category: "dokumen",
    children: PITCHING_COURSE.children,
    build: PITCHING_COURSE.root,
  },
  {
    id: "wiki-spec",
    label: "Spesifikasi & Wiki",
    hint: "TOC otomatis, arsitektur, keputusan",
    icon: "🧭",
    title: "Spesifikasi Fitur",
    category: "dokumen",
    build: () => [
      b("toc"),
      callout("🧭", "Status: Draft · Pemilik: — · Target rilis: —"),
      b("h2", "Latar belakang & Masalah"),
      b("paragraph", "Jelaskan masalah yang ingin diselesaikan dan dampaknya bagi pengguna."),
      b("h2", "Solusi & Arsitektur"),
      b("bulleted", "Komponen utama 1"),
      b("bulleted", "Komponen utama 2"),
      b("code", "// Contoh struktur data atau API\ninterface Spec {\n  id: string;\n  status: 'draft' | 'ready';\n}", { lang: "typescript" }),
      b("h2", "Kriteria selesai"),
      b("todo", "Desain disetujui"),
      b("todo", "Implementasi & uji unit lolos"),
      b("todo", "Dokumentasi diperbarui"),
    ],
  },
  {
    id: "db-roadmap",
    label: "Roadmap Belajar (Database)",
    hint: "Modul bertahap, level, estimasi jam",
    icon: "🗺️",
    title: "Roadmap Belajar",
    category: "database",
    kind: "db",
    columns: ["Estimasi jam", "Level", "Skor kuis"],
    rows: [
      { title: "1. Orientasi & Dasar", icon: "🌱", status: "jalan", priority: "rendah", dueDateOffsetDays: 3, custom: { "Estimasi jam": "3", Level: "Dasar", "Skor kuis": "" } },
      { title: "2. Konsep Inti", icon: "📘", status: "belum", priority: "sedang", dueDateOffsetDays: 7, custom: { "Estimasi jam": "5", Level: "Dasar", "Skor kuis": "" } },
      { title: "3. Latihan & Studi Kasus", icon: "🧪", status: "belum", priority: "sedang", dueDateOffsetDays: 14, custom: { "Estimasi jam": "6", Level: "Menengah", "Skor kuis": "" } },
      { title: "4. Proyek Akhir", icon: "🚀", status: "belum", priority: "tinggi", dueDateOffsetDays: 21, custom: { "Estimasi jam": "8", Level: "Lanjut", "Skor kuis": "" } },
    ],
    build: () => [b("paragraph")],
  },
  {
    id: "db-kanban",
    label: "Pelacak Tugas / Kanban",
    hint: "Board tugas, tenggat, kategori",
    icon: "📋",
    title: "Pelacak Tugas",
    category: "database",
    kind: "db",
    columns: ["Kategori", "Estimasi"],
    rows: [
      { title: "Riset kebutuhan awal", icon: "🔍", status: "selesai", priority: "tinggi", dueDateOffsetDays: -1, custom: { Kategori: "Riset", Estimasi: "2 jam" } },
      { title: "Susun rancangan utama", icon: "✏️", status: "jalan", priority: "tinggi", dueDateOffsetDays: 2, custom: { Kategori: "Desain", Estimasi: "3 jam" } },
      { title: "Uji coba & perbaikan", icon: "🛠️", status: "belum", priority: "sedang", dueDateOffsetDays: 5, custom: { Kategori: "QA", Estimasi: "2 jam" } },
    ],
    build: () => [b("paragraph")],
  },
  {
    id: "db-habits",
    label: "Habit Tracker (Database)",
    hint: "Rutinitas harian & target streak",
    icon: "🔥",
    title: "Habit Tracker",
    category: "database",
    kind: "db",
    columns: ["Frekuensi", "Target", "Streak"],
    rows: [
      { title: "Membaca 20 menit", icon: "📖", status: "jalan", priority: "sedang", dueDateOffsetDays: 0, custom: { Frekuensi: "Harian", Target: "20 menit", Streak: "1 hari" } },
      { title: "Olahraga ringan", icon: "🏃", status: "belum", priority: "sedang", dueDateOffsetDays: 0, custom: { Frekuensi: "Harian", Target: "30 menit", Streak: "0 hari" } },
      { title: "Review catatan belajar", icon: "🧠", status: "belum", priority: "tinggi", dueDateOffsetDays: 1, custom: { Frekuensi: "Harian", Target: "15 menit", Streak: "0 hari" } },
    ],
    build: () => [b("paragraph")],
  },
  {
    id: "db-reading",
    label: "Daftar Bacaan (Database)",
    hint: "Buku, artikel, rating & penulis",
    icon: "📚",
    title: "Daftar Bacaan",
    category: "database",
    kind: "db",
    columns: ["Penulis", "Topik", "Rating"],
    rows: [
      { title: "Atomic Habits", icon: "📗", status: "jalan", priority: "tinggi", note: "Membangun sistem kebiasaan kecil", custom: { Penulis: "James Clear", Topik: "Produktivitas", Rating: "★★★★★" } },
      { title: "Deep Work", icon: "📘", status: "belum", priority: "sedang", note: "Fokus mendalam tanpa distraksi", custom: { Penulis: "Cal Newport", Topik: "Fokus", Rating: "" } },
    ],
    build: () => [b("paragraph")],
  },
];
