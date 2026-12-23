import type { Block, BlockType } from "./api.ts";
import { newBlock } from "./lib.ts";

function b(type: BlockType, content = "", extra: Partial<Block> = {}): Block {
  return { ...newBlock(type), content, ...extra };
}

function p(content: string): Block {
  return b("paragraph", content);
}

function h2(text: string): Block {
  return b("h2", text);
}

function h3(text: string): Block {
  return b("h3", text);
}

function callout(emoji: string, content: string): Block {
  return b("callout", content, { meta: JSON.stringify({ emoji }) });
}

function ul(items: string[]): Block[] {
  return items.map((item) => b("bulleted", item));
}

function ol(items: string[]): Block[] {
  return items.map((item) => b("numbered", item));
}

function todos(items: string[]): Block[] {
  return items.map((item) => b("todo", item));
}

function quotes(lines: string[]): Block[] {
  return lines.map((line) => b("quote", line));
}

function table(rows: string[][]): Block {
  return b("table", JSON.stringify({ rows }));
}

function divider(): Block {
  return b("divider");
}

/** English script followed by its Indonesian meaning (translation lines are skipped by the page reader). */
function phrase(en: string, id: string): Block[] {
  return [p(`<strong>${en}</strong>`), p(`<em>Artinya: ${id}</em>`)];
}

function phrases(items: Array<[string, string]>): Block[] {
  return items.flatMap(([en, id]) => phrase(en, id));
}

function pageLinkTip(extra = ""): Block {
  return callout(
    "🎧",
    `Cara latihan: buka <strong>Voice English</strong> (ikon 🎧 di sidebar/topbar), tekan <strong>▶ Dengarkan halaman</strong>, atau sorot kalimat bahasa Inggris lalu klik <strong>🔊</strong> di toolbar. Rekam suaramu dan raih skor ≥ 85%.${extra}`,
  );
}

function page(title: string, icon: string, build: () => Block[]): CourseChild {
  return { title, icon, kind: "doc", build };
}

export interface CourseChild {
  title: string;
  icon: string;
  kind: "doc" | "db";
  build: () => Block[];
  columns?: string[];
  rows?: Array<{
    title: string;
    icon?: string;
    status?: "belum" | "jalan" | "tertunda" | "selesai";
    priority?: "tinggi" | "sedang" | "rendah";
    note?: string;
    dueDateOffsetDays?: number;
    custom?: Record<string, string>;
  }>;
}

export interface CourseSpec {
  rootTitle: string;
  rootIcon: string;
  root: () => Block[];
  children: CourseChild[];
}

// ------------------------------------------------------------------ week 1

function week1(): Block[] {
  return [
    callout("🌱", "Minggu 1 — Written Pitching &amp; Skrip Inti. Output: 30 kalimat emas dihafal, direkam, dan bisa dipakai saat menghubungi klien."),
    h2("Cara latihan"),
    ...ol([
      "Buka Voice English, pilih kategori <strong>Opening</strong>, lalu dengarkan tiap kalimat.",
      "Tirukan 3 kali tanpa membaca teks (lihat artinya bila lupa).",
      "Rekam &amp; nilai di panel Voice — target skor ≥ 85%.",
      "Ganti [Name], [Company], dan [proses] dengan proyek yang sedang kamu tawarkan.",
    ]),
    h2("A. Membuka Percakapan (Opening)"),
    ...phrases([
      ["Hi [Name], this is [Your Name] from [Company]. Do you have two minutes?", "Halo [Nama], ini [Namamu] dari [Perusahaan]. Apakah ada waktu dua menit?"],
      ["Thanks for taking the time to talk. I know your schedule is busy.", "Terima kasih sudah meluangkan waktu. Saya tahu jadwal Anda sibuk."],
      ["I help [type of business] save time by automating their [process].", "Saya membantu [jenis bisnis] menghemat waktu dengan mengotomasi [proses] mereka."],
      ["I saw you are expanding to new markets. Congratulations.", "Saya melihat Anda sedang berekspansi ke pasar baru. Selamat."],
      ["Would it be helpful if I shared how a similar company solved this?", "Apakah akan membantu jika saya bagikan bagaimana perusahaan serupa menyelesaikan ini?"],
      ["I will keep this short: three quick questions, then I will show you what we can do.", "Saya akan singkat: tiga pertanyaan cepat, lalu saya tunjukkan apa yang bisa kami lakukan."],
    ]),
    h2("B. Pertanyaan Discovery"),
    ...phrases([
      ["What does your current [process] look like today?", "Seperti apa [proses] Anda saat ini?"],
      ["How much time does your team spend on [task] every week?", "Berapa banyak waktu tim Anda untuk [tugas] setiap minggu?"],
      ["Where does the process break down or slow down the most?", "Di bagian mana prosesnya paling sering macet atau melambat?"],
      ["What happens if this problem is not fixed in the next six months?", "Apa dampaknya jika masalah ini tidak diperbaiki dalam enam bulan ke depan?"],
      ["Who else is affected when this goes wrong?", "Siapa lagi yang terdampak ketika hal ini bermasalah?"],
      ["How are you solving this today: a spreadsheet, a tool, or a manual process?", "Bagaimana Anda menanganinya sekarang: spreadsheet, alat, atau proses manual?"],
    ]),
    h2("C. Menjelaskan Solusi"),
    ...phrases([
      ["I build automated systems that pull all your sales data into one live dashboard.", "Saya membangun sistem otomatis yang menarik semua data penjualan Anda ke satu dasbor langsung."],
      ["In simple terms, it connects your existing tools and removes manual data entry.", "Sederhananya, ini menghubungkan alat yang sudah ada dan menghilangkan input data manual."],
      ["That means your team gets accurate numbers every morning without chasing spreadsheets.", "Artinya tim Anda mendapat angka akurat setiap pagi tanpa harus mengejar spreadsheet."],
      ["The goal is simple: save your team ten hours a week and reduce reporting errors.", "Tujuannya sederhana: menghemat sepuluh jam kerja tim Anda per minggu dan mengurangi kesalahan laporan."],
      ["We can start small: one workflow first, then expand once you see the results.", "Kita bisa mulai kecil: satu alur kerja dulu, lalu diperluas setelah Anda melihat hasilnya."],
      ["Let me walk you through how it works in three steps.", "Mari saya jelaskan cara kerjanya dalam tiga langkah."],
    ]),
    h2("D. Harga dan Nilai"),
    ...phrases([
      ["Pricing depends on the scope, but similar projects start at [price].", "Harga tergantung lingkup, tetapi proyek serupa mulai dari [harga]."],
      ["Let us look at the return, not just the cost.", "Mari kita lihat imbal hasilnya, bukan hanya biayanya."],
      ["If this saves your team ten hours a week, the project pays for itself in [X] months.", "Jika ini menghemat sepuluh jam per minggu, proyek balik modal dalam [X] bulan."],
      ["I can prepare two options so you can choose the scope that fits your budget.", "Saya bisa siapkan dua opsi agar Anda memilih lingkup yang sesuai anggaran."],
      ["There is no hidden fee. You get a fixed quote before we start.", "Tidak ada biaya tersembunyi. Anda mendapat harga tetap sebelum kita mulai."],
      ["Would it make sense to start with the first phase and measure the results?", "Apakah masuk akal jika kita mulai dari fase pertama lalu mengukur hasilnya?"],
    ]),
    h2("E. Menutup dan Langkah Berikutnya"),
    ...phrases([
      ["Based on what you shared, I think the next step is a twenty-minute demo.", "Berdasarkan yang Anda sampaikan, langkah berikutnya adalah demo dua puluh menit."],
      ["I can show you a working prototype with your own sample data.", "Saya bisa menunjukkan prototipe yang berjalan dengan data contoh Anda sendiri."],
      ["Does Thursday at ten a.m. your time work for you?", "Apakah Kamis pukul sepuluh pagi waktu Anda bisa?"],
      ["I will send a short summary and a calendar invite right after this call.", "Saya akan kirim ringkasan singkat dan undangan kalender setelah panggilan ini."],
      ["What is the best way to reach you: email or WhatsApp?", "Cara terbaik menghubungi Anda: email atau WhatsApp?"],
      ["Thank you for your time. I will follow up with the next steps today.", "Terima kasih atas waktunya. Saya akan menindaklanjuti langkah berikutnya hari ini."],
    ]),
    divider(),
    h2("Latihan Minggu 1"),
    ...todos([
      "Rekam 30 kalimat di Voice English (boleh 10 kalimat per hari).",
      "Tulis 1 versi kalimat pembuka sendiri untuk proyek yang sedang ditawarkan.",
      "Hafal alur: Opening, Discovery, Solution, Price, Close.",
      "Kirim 1 pesan pembuka ke calon klien nyata di akhir minggu.",
    ]),
    callout("✅", "Selesai bila: kamu bisa mengucapkan 10 kalimat pembuka dan penutup tanpa membaca teks."),
  ];
}

// ------------------------------------------------------------------ week 2

function week2(): Block[] {
  return [
    callout("🔍", "Minggu 2 — Discovery Call. Tujuan: 70% mendengar, 30% bicara. Pahami masalah, dampak, urgensi, dan proses keputusan sebelum menawarkan apa pun."),
    pageLinkTip(),
    h2("Kerangka 4P"),
    ...ul([
      "<strong>Problem</strong> — apa yang sebenarnya bermasalah hari ini?",
      "<strong>Pain</strong> — apa dampaknya pada uang, waktu, pelanggan, atau tim?",
      "<strong>Priority</strong> — seberapa mendesak, dan siapa yang harus setuju?",
      "<strong>Process</strong> — anggaran, tenggat, dan langkah pengambilan keputusan.",
    ]),
    h2("Pertanyaan Problem"),
    ...phrases([
      ["Walk me through how this works today. Where does it get stuck?", "Ceritakan bagaimana ini berjalan sekarang. Di mana macetnya?"],
      ["What is the number one thing you want to fix in this process?", "Satu hal utama apa yang ingin Anda perbaiki di proses ini?"],
      ["Can you give me a recent example of when this went wrong?", "Bisakah Anda beri contoh terbaru ketika hal ini bermasalah?"],
    ]),
    h2("Pertanyaan Pain dan Dampak"),
    ...phrases([
      ["How much is this costing you in time or money every month?", "Berapa biaya waktu atau uang yang keluar setiap bulan karena ini?"],
      ["How does this affect your team or your customers?", "Bagaimana dampaknya pada tim atau pelanggan Anda?"],
      ["What have you already tried to fix it?", "Apa yang sudah Anda coba untuk memperbaikinya?"],
      ["What would success look like in ninety days?", "Seperti apa keberhasilan dalam sembilan puluh hari?"],
    ]),
    h2("Pertanyaan Priority dan Process"),
    ...phrases([
      ["What would need to happen for this to become a priority this quarter?", "Apa yang harus terjadi agar ini menjadi prioritas kuartal ini?"],
      ["Who else needs to be involved in this decision?", "Siapa lagi yang perlu terlibat dalam keputusan ini?"],
      ["What budget range have you set aside for this?", "Kisaran anggaran berapa yang sudah Anda siapkan?"],
      ["What is your ideal timeline to launch?", "Berapa tenggat ideal Anda untuk mulai berjalan?"],
    ]),
    h2("Konfirmasi dan Lanjutan"),
    ...phrases([
      ["Let me make sure I understand. The main issue is [problem], right?", "Biar saya pastikan. Masalah utamanya [masalah], benar?"],
      ["So if we fixed [problem], that would save you about [impact]. Is that fair?", "Jadi jika [masalah] diperbaiki, Anda hemat sekitar [dampak]. Betul?"],
      ["That sounds important. Why is it more urgent now than three months ago?", "Kedengarannya penting. Mengapa lebih mendesak sekarang dibanding tiga bulan lalu?"],
      ["Based on what you said, I see two ways we could solve this. Shall I walk you through them?", "Berdasarkan yang Anda katakan, ada dua cara menyelesaikannya. Boleh saya jelaskan?"],
    ]),
    divider(),
    h2("Latihan Minggu 2"),
    ...todos([
      "Rekam discovery call 5 menit dengan AI atau teman: kamu hanya bertanya dan merangkum.",
      "Latih 10 pertanyaan Discovery di Voice English sampai lancar.",
      "Tulis ulang 1 temuan klien menjadi 1 kalimat masalah yang jelas.",
    ]),
    callout("✅", "Selesai bila: dalam 5 menit kamu bisa menggali masalah, dampak, dan anggaran tanpa terburu-buru menawarkan solusi."),
  ];
}

// ------------------------------------------------------------------ week 3

function week3(): Block[] {
  return [
    callout("💎", "Minggu 3 — Menjelaskan Solusi dalam Bahasa Bisnis. Klien luar membeli hasil, bukan nama framework."),
    pageLinkTip(),
    h2("Rumus Studi Kasus 90 Detik"),
    ...ol([
      "<strong>Masalah</strong> — siapa kliennya dan apa masalahnya.",
      "<strong>Solusi</strong> — apa yang kamu bangun, dalam bahasa sederhana.",
      "<strong>Hasil</strong> — angka: jam hemat, biaya turun, error berkurang, penjualan naik.",
      "<strong>Bukti</strong> — demo, studi kasus, atau testimoni.",
    ]),
    h2("Contoh Monolog Studi Kasus"),
    ...phrases([
      ["Last year I worked with a retail company that had the same problem.", "Tahun lalu saya bekerja dengan perusahaan ritel yang punya masalah serupa."],
      ["Their team was spending three hours every morning combining sales data from four different tools.", "Tim mereka menghabiskan tiga jam setiap pagi menggabungkan data penjualan dari empat alat berbeda."],
      ["I built an automated system that pulls all their sales data into one live dashboard.", "Saya membangun sistem otomatis yang menarik semua data penjualan ke satu dasbor langsung."],
      ["Now the report is ready before the team arrives, and they save about ten hours a week.", "Sekarang laporan siap sebelum tim datang, dan mereka hemat sekitar sepuluh jam per minggu."],
      ["The owner can see sales by store and by product in one screen, every morning.", "Pemilik bisa melihat penjualan per toko dan per produk dalam satu layar, setiap pagi."],
      ["That is the same kind of result I would aim for with your team.", "Itulah jenis hasil yang ingin saya capai untuk tim Anda."],
    ]),
    h2("Fitur ke Manfaat Bisnis"),
    table([
      ["Jangan bilang (fitur teknis)", "Katanya (nilai bisnis)"],
      ["I use PostgreSQL with an ETL pipeline and Windmill.", "I build an automated system that pulls all your sales data into one live dashboard, saving your team ten hours a week."],
      ["I use React and Tailwind for the frontend.", "Your team gets a clean, fast interface they can use on desktop or phone without training."],
      ["I deploy on AWS with Docker and CI/CD.", "Your system stays online, updates safely, and can grow as your business grows."],
      ["I use AI to classify customer messages.", "Your team replies to urgent customers faster and stops reading hundreds of messages one by one."],
      ["I built a REST API with JWT authentication.", "Your data is protected, and other tools your team already uses can connect to it securely."],
    ]),
    h2("Kalimat Penerjemah Fitur"),
    ...phrases([
      ["In simple terms, it means your team stops doing this manually.", "Sederhananya, tim Anda berhenti melakukannya secara manual."],
      ["The business result is faster decisions and fewer errors.", "Hasil bisnisnya adalah keputusan lebih cepat dan lebih sedikit kesalahan."],
      ["Instead of spending three hours, it takes about two minutes.", "Alih-alih tiga jam, sekarang hanya butuh sekitar dua menit."],
      ["You do not need a technical team to run it. I will document and train your staff.", "Anda tidak perlu tim teknis untuk menjalankannya. Saya akan dokumentasikan dan melatih staf Anda."],
      ["The system is designed so you own your data and can move it anytime.", "Sistem ini dirancang agar Anda memiliki datanya dan bisa memindahkannya kapan saja."],
      ["Let me show you what that looks like in practice.", "Mari saya tunjukkan bagaimana itu dalam praktik."],
    ]),
    divider(),
    h2("Latihan Minggu 3"),
    ...todos([
      "Rekam monolog studi kasus 90 detik tentang proyek yang pernah kamu kerjakan.",
      "Ganti 5 kalimat teknis menjadi kalimat manfaat bisnis.",
      "Latih sampai tidak ada istilah library yang muncul tanpa penjelasan manfaat.",
    ]),
    callout("✅", "Selesai bila: kamu bisa menceritakan satu proyek dalam 90 detik dengan minimal satu angka hasil."),
  ];
}

// ------------------------------------------------------------------ week 4

function week4(): Block[] {
  return [
    callout("✉️", "Minggu 4 — Proposal, Harga, dan Follow-up Tertulis. Semua yang kamu kuasai di bulan pertama dipakai untuk pesan yang pendek, jelas, dan berorientasi langkah berikutnya."),
    pageLinkTip(),
    h2("Struktur Cold Email"),
    ...ul([
      "<strong>Baris subjek</strong> — masalah atau hasil, maksimal 7 kata.",
      "<strong>Pembuka</strong> — satu kalimat personal tentang bisnis mereka.",
      "<strong>Masalah</strong> — sebut masalah yang kamu lihat.",
      "<strong>Bukti</strong> — satu kalimat hasil proyek serupa.",
      "<strong>Penawaran</strong> — hal kecil yang mudah disetujui (bukan langsung jualan besar).",
      "<strong>CTA</strong> — satu pertanyaan dengan pilihan waktu.",
    ]),
    h2("Contoh Cold Email"),
    ...quotes([
      "Subject: Cutting your morning report from 3 hours to 5 minutes",
      "Hi [Name], I noticed [Company] is opening two new stores this quarter. Congratulations.",
      "I work with retail teams who spend hours every morning combining sales data from different tools. Last month I built a live dashboard for a similar store group, and their team saved about ten hours a week.",
      "Would it be useful if I sent a two-minute video showing how it would look with your sales data?",
      "Best, [Your Name]",
    ]),
    h2("Template Proposal di Upwork atau LinkedIn"),
    ...quotes([
      "Hi [Name], thanks for posting the job.",
      "From your description, the main goal is to [outcome the client wants], not just to [technical task].",
      "I have built something similar: [one-sentence result with a number]. You can see a short demo here: [link].",
      "For your project, I would start with [phase one], deliver [first result] within [X] days, then move to [phase two].",
      "I have two quick questions: what is your deadline, and where does the data live today?",
      "Happy to jump on a 15-minute call. What time works for you?",
    ]),
    h2("Kalimat Harga di Pesan Tertulis"),
    ...phrases([
      ["The total for phase one is [price], including [deliverables].", "Total untuk fase satu adalah [harga], termasuk [hasil yang diserahkan]."],
      ["This covers design, build, testing, and a handover session for your team.", "Ini mencakup desain, pembangunan, pengujian, dan sesi serah terima untuk tim Anda."],
      ["If you prefer, we can split the project into two phases so you can see results before committing to the full scope.", "Jika Anda mau, proyek bisa dibagi dua fase agar Anda melihat hasil sebelum mengambil lingkup penuh."],
      ["The quote is valid for fourteen days and includes thirty days of support after launch.", "Penawaran berlaku empat belas hari dan termasuk dukungan tiga puluh hari setelah peluncuran."],
      ["Would you like me to send a short agreement so we can lock in the start date?", "Mau saya kirim perjanjian singkat agar tanggal mulai bisa dikunci?"],
    ]),
    h2("Follow-up: Jangan Menghilang"),
    ...quotes([
      "Day 2 — Hi [Name], just checking if you saw my note. Is this still a priority for you this quarter?",
      "Day 5 — Hi [Name], I recorded a short video showing how the system could work with your data. Want me to send it over?",
      "Day 10 — Hi [Name], I am closing my schedule for next month. If this is not the right time, no problem. Should I check back in a few weeks?",
    ]),
    ...phrases([
      ["Just following up on my last message. Is this still something you want to solve this quarter?", "Hanya menindaklanjuti pesan saya. Apakah ini masih ingin diselesaikan kuartal ini?"],
      ["No pressure at all. If the timing is not right, just let me know and I will check back later.", "Tidak ada paksaan. Jika waktunya belum tepat, beri tahu saya dan saya akan menghubungi lagi nanti."],
      ["Would a short call this week help us decide the next step?", "Apakah panggilan singkat minggu ini membantu kita menentukan langkah berikutnya?"],
    ]),
    divider(),
    h2("Latihan Minggu 4"),
    ...todos([
      "Tulis 1 cold email untuk calon klien nyata.",
      "Tulis 1 proposal Upwork atau LinkedIn maksimal 120 kata.",
      "Rekam dan kirim 1 pesan suara bahasa Inggris (maksimal 45 detik) ke calon klien.",
      "Siapkan 3 pesan follow-up dan jadwalkan pengingatnya.",
    ]),
    callout("✅", "Selesai bila: kamu punya 1 email, 1 proposal, dan 3 follow-up siap kirim tanpa perlu menerjemahkan dari bahasa Indonesia."),
  ];
}

// ------------------------------------------------------------------ week 5

function week5(): Block[] {
  return [
    callout("🎬", "Minggu 5 — Simulasi Presentasi dan Bridge Phrases. Tujuan: tetap tenang, terdengar profesional, dan menangani pertanyaan tak terduga saat live call."),
    pageLinkTip(),
    h2("Struktur Demo Lima Menit"),
    ...ol([
      "<strong>Frame</strong> — sebutkan tujuan dan durasi.",
      "<strong>Agenda</strong> — tunjukkan hasil dulu, bukan menu aplikasi.",
      "<strong>Demo</strong> — satu masalah, satu alur kerja, satu hasil.",
      "<strong>Terjemahkan</strong> — bandingkan dengan proses manual mereka.",
      "<strong>Next step</strong> — tanya, lalu tutup dengan langkah berikutnya.",
    ]),
    h2("Bridge Phrases saat Butuh Waktu Berpikir"),
    ...phrases([
      ["That is a great question. To make sure we are aligned, can I ask what you mean by [term]?", "Pertanyaan bagus. Agar kita satu pemahaman, boleh saya tanya apa yang Anda maksud dengan [istilah]?"],
      ["Let me break that down into two parts.", "Biar saya pecah menjadi dua bagian."],
      ["Before I answer, here is the quick context.", "Sebelum saya jawab, ini konteks singkatnya."],
      ["I do not want to guess. Let me check and get back to you today.", "Saya tidak mau menebak. Biar saya cek dan kabari Anda hari ini."],
      ["Great point. The short answer is yes, and here is how we would handle it.", "Poin bagus. Jawaban singkatnya ya, dan ini cara kita menanganinya."],
      ["Let me show you that in the demo right now.", "Mari saya tunjukkan di demo sekarang."],
      ["Let me rephrase that more simply.", "Biar saya ulangi dengan lebih sederhana."],
      ["Pause for a second. Does that make sense so far?", "Sebentar. Apakah sejauh ini sudah jelas?"],
    ]),
    h2("Skrip Demo Siap Pakai"),
    ...phrases([
      ["Thanks for your time today. My goal is simple: show you how this can save your team [X] hours a week.", "Terima kasih atas waktunya. Tujuan saya sederhana: menunjukkan bagaimana ini menghemat [X] jam per minggu untuk tim Anda."],
      ["I will spend five minutes on the demo, then we will look at timeline and price. Sound good?", "Saya akan pakai lima menit untuk demo, lalu kita lihat tenggat dan harga. Baik?"],
      ["Here is what you see on the screen. This is the dashboard your team would open every morning.", "Ini yang Anda lihat di layar. Ini dasbor yang dibuka tim Anda setiap pagi."],
      ["This normally takes your team three hours. Now it takes one click, about two minutes.", "Biasanya ini butuh tiga jam untuk tim Anda. Sekarang cukup satu klik, sekitar dua menit."],
      ["Pause for a second. How does this compare to your current process?", "Sebentar. Bagaimana ini dibandingkan proses Anda sekarang?"],
      ["Imagine you are opening a new store next month. You would just add it here, and the dashboard updates automatically.", "Bayangkan Anda membuka toko baru bulan depan. Anda cukup menambahkannya di sini, dan dasbor diperbarui otomatis."],
      ["So, to summarize what we saw: one dashboard, accurate data every morning, and ten hours saved every week.", "Jadi, ringkasan yang kita lihat: satu dasbor, data akurat setiap pagi, dan sepuluh jam hemat setiap minggu."],
      ["What questions do you have so far?", "Apa pertanyaan Anda sejauh ini?"],
    ]),
    h2("Menangani Istilah Teknis yang Ditanyakan"),
    ...phrases([
      ["Behind the scenes, the system pulls data from your tools on a schedule and cleans it before it reaches the dashboard.", "Di balik layar, sistem menarik data dari alat Anda secara terjadwal dan merapikannya sebelum masuk ke dasbor."],
      ["You do not need to manage any servers. I set it up, monitor it, and document everything for your team.", "Anda tidak perlu mengelola server. Saya pasang, pantau, dan dokumentasikan semuanya untuk tim Anda."],
      ["If you already use [tool], we can connect to it directly instead of replacing it.", "Jika Anda sudah memakai [alat], kita bisa langsung terhubung ke sana tanpa menggantinya."],
    ]),
    divider(),
    h2("Latihan Minggu 5"),
    ...todos([
      "Rekam layar demo 3–5 menit penuh dalam bahasa Inggris tanpa membaca catatan.",
      "Latih 4 Bridge Phrases sampai otomatis keluar saat butuh waktu berpikir.",
      "Minta AI menyela demo dengan 3 pertanyaan tak terduga.",
    ]),
    callout("✅", "Selesai bila: kamu bisa melakukan demo 5 menit dan menjawab minimal 3 pertanyaan kejutan dengan tenang."),
  ];
}

// ------------------------------------------------------------------ week 6

function week6(): Block[] {
  return [
    callout("💬", "Minggu 6 — Objections dan Negosiasi Harga. Jangan defensif. Akui keberatan, cari tahu biasanya, lalu tawarkan pilihan."),
    pageLinkTip(),
    h2("Rumus Menangani Keberatan"),
    ...ol([
      "<strong>Acknowledge</strong> — akui pertanyaan atau kekhawatiran mereka.",
      "<strong>Clarify</strong> — tanyakan bagian mana yang paling dikhawatirkan.",
      "<strong>Reframe</strong> — kembalikan ke nilai, risiko, atau lingkup.",
      "<strong>Offer choice</strong> — beri dua opsi yang masuk akal.",
      "<strong>Ask</strong> — ajak ke langkah berikutnya.",
    ]),
    h2("It Is Too Expensive"),
    ...phrases([
      ["I understand. Let us look at what is driving the price and see what we can adjust. What budget range did you have in mind?", "Saya paham. Mari kita lihat apa yang membuat harganya demikian dan apa yang bisa disesuaikan. Kisaran anggaran Anda berapa?"],
      ["Compared to hiring a full-time data person, this pays for itself in about two months.", "Dibanding merekrut staf data penuh waktu, ini balik modal dalam sekitar dua bulan."],
      ["I can remove [feature] from phase one to bring the price down. Would that still solve your main problem?", "Saya bisa menghapus [fitur] dari fase satu untuk menurunkan harga. Apakah itu tetap menyelesaikan masalah utama Anda?"],
    ]),
    h2("Can You Do It Cheaper?"),
    ...phrases([
      ["I can adjust the scope so it fits your budget. We could start with [phase one] and add the rest later. Would that work?", "Saya bisa menyesuaikan lingkup agar sesuai anggaran. Kita mulai dari [fase satu] dan menambah sisanya nanti. Apakah itu cocok?"],
      ["I would rather give you a smaller project that works than cut corners on the full one.", "Saya lebih suka memberi proyek lebih kecil yang berhasil daripada memotong kualitas proyek penuh."],
      ["If we keep the full scope, the best I can do is split the payment into two milestones.", "Jika lingkup tetap penuh, penawaran terbaik saya adalah membagi pembayaran menjadi dua tahap."],
    ]),
    h2("Why You and Not a Bigger Agency?"),
    ...phrases([
      ["With me, you talk directly to the person who builds it. No hand-offs and faster decisions.", "Dengan saya, Anda berbicara langsung dengan orang yang membangunnya. Tidak ada operan dan keputusan lebih cepat."],
      ["You pay for results, not layers of management. And I document everything so your team is never dependent on me.", "Anda membayar untuk hasil, bukan lapisan manajemen. Dan saya mendokumentasikan semuanya agar tim Anda tidak bergantung pada saya."],
      ["I have built similar systems before. Here is a short example of the result.", "Saya sudah membangun sistem serupa. Ini contoh singkat hasilnya."],
    ]),
    h2("Ragu, Menunda, atau Minta Proposal"),
    ...phrases([
      ["Of course. What part needs more thought: the scope, the price, or the timeline?", "Tentu. Bagian mana yang perlu dipikirkan lagi: lingkup, harga, atau tenggat?"],
      ["Happy to send a proposal. To make sure it matches what you need, what are the two most important outcomes for you?", "Senang mengirim proposal. Agar sesuai kebutuhan, apa dua hasil terpenting bagi Anda?"],
      ["What would need to be true for us to start this month?", "Apa yang harus terpenuhi agar kita bisa mulai bulan ini?"],
    ]),
    h2("Kalimat Closing"),
    ...phrases([
      ["Shall we move forward with phase one?", "Apakah kita lanjut ke fase satu?"],
      ["I will send the agreement today. Do you prefer e-sign or PDF?", "Saya kirim perjanjiannya hari ini. Anda lebih suka tanda tangan elektronik atau PDF?"],
      ["If we can agree on the start date today, I can reserve this week for your project.", "Jika kita sepakat tanggal mulai hari ini, saya bisa pesan minggu ini untuk proyek Anda."],
      ["Is there anything else you need to see before we start?", "Ada lagi yang perlu Anda lihat sebelum kita mulai?"],
    ]),
    divider(),
    h2("Latihan Minggu 6"),
    ...todos([
      "Latih 8 keberatan di Voice English sampai bisa dijawab dalam 2–3 kalimat.",
      "Minta AI berperan sebagai klien yang terus menawar harga.",
      "Catat 3 batasan negosiasi: harga minimum, lingkup yang bisa dikurangi, dan tenggat pembayaran.",
    ]),
    callout("✅", "Selesai bila: kamu bisa menolak penurunan harga secara sopan sambil tetap menawarkan jalan keluar."),
  ];
}

// ------------------------------------------------------------------ week 7

function week7(): Block[] {
  return [
    callout("🎭", "Minggu 7 — Simulasi Penuh Discovery ke Closing. Gabungkan semuanya dalam satu panggilan 20 menit dan rekam."),
    pageLinkTip(),
    h2("Susunan Panggilan 20 Menit"),
    table([
      ["Menit", "Bagian", "Tujuan"],
      ["0–2", "Opening & frame", "Buat nyaman, sepakati agenda dan durasi"],
      ["2–7", "Discovery", "Gali masalah, dampak, prioritas, anggaran"],
      ["7–10", "Pitch solusi", "Terjemahkan fitur menjadi hasil bisnis"],
      ["10–15", "Demo", "Tunjukkan satu alur kerja dan hasilnya"],
      ["15–20", "Harga & closing", "Bahas opsi, tangani keberatan, sepakati next step"],
    ]),
    h2("Contoh Dialog Singkat"),
    h3("You"),
    p("Thanks for joining, Sarah. Before we start, can I ask what made you reach out today?"),
    h3("Client"),
    p("Our sales team spends too much time preparing the weekly report. It is always late and the numbers do not match."),
    h3("You"),
    p("Got it. How many hours does the team spend on that report every week?"),
    h3("Client"),
    p("Probably ten to twelve hours across three people."),
    h3("You"),
    p("And what happens if the report is late again next month?"),
    h3("Client"),
    p("My boss starts asking questions, and we make decisions with old numbers."),
    h3("You"),
    p("That makes sense. If the report was ready automatically every morning with accurate numbers, what would that change for you?"),
    h3("Client"),
    p("I would save my team a full day of work and stop getting chased for updates."),
    h3("You"),
    p("Let me make sure I understand. The main issue is manual reporting, and the impact is about ten hours a week plus late decisions. Is that right?"),
    h3("Client"),
    p("Yes, exactly."),
    h3("You"),
    p("I build automated systems that pull all your sales data into one live dashboard. Your team gets accurate numbers every morning without chasing spreadsheets."),
    h3("Client"),
    p("How much would something like that cost?"),
    h3("You"),
    p("Pricing depends on the scope, but similar projects start at two thousand dollars. If this saves your team ten hours a week, the project pays for itself in about two months. Would it make sense to start with phase one and measure the results?"),
    h3("Client"),
    p("That sounds reasonable. Send me a proposal."),
    h3("You"),
    p("Happy to. To make sure it matches what you need, what are the two most important outcomes for you? I will send it today and follow up on Thursday."),
    h2("Checklist Review Rekaman"),
    ...todos([
      "Apakah saya lebih banyak bertanya daripada bicara?",
      "Apakah saya menyebut angka hasil yang konkret?",
      "Apakah saya menerjemahkan fitur teknis menjadi manfaat bisnis?",
      "Apakah saya menangani minimal satu keberatan dengan tenang?",
      "Apakah saya mengakhiri dengan langkah berikutnya yang jelas?",
      "Berapa banyak filler word (eee, anu, hmm) yang muncul?",
    ]),
    h2("Latihan Minggu 7"),
    ...todos([
      "Rekam simulasi 20 menit penuh dengan AI sebagai klien.",
      "Tonton ulang rekaman dan isi checklist di atas secara jujur.",
      "Ulangi bagian yang paling lemah sampai dua kali lebih baik.",
    ]),
    callout("✅", "Selesai bila: kamu menyelesaikan satu simulasi penuh dan tahu persis dua hal yang perlu diperbaiki."),
  ];
}

// ------------------------------------------------------------------ week 8

function week8(): Block[] {
  return [
    callout("🚀", "Minggu 8 — Sprint Outreach dan Closing. Sekarang bahasa Inggris dipakai untuk menghasilkan uang, bukan sekadar belajar."),
    pageLinkTip(),
    h2("Rencana 14 Hari"),
    table([
      ["Hari", "Aksi Utama", "Target"],
      ["1–2", "Rapikan profil, portofolio 1 halaman, dan tautan demo", "Profil siap dibagikan"],
      ["3–5", "Kumpulkan 30 calon klien yang cocok", "30 nama + kontak"],
      ["6–9", "Kirim 10 pesan personal per hari", "40 pesan terkirim"],
      ["10–12", "Lakukan call, kirim proposal, follow-up", "3 call, 2 proposal"],
      ["13–14", "Review rekaman, perbaiki skrip, follow-up terakhir", "1 closing atau 1 pelajaran baru"],
    ]),
    h2("Pesan Pembuka Singkat untuk LinkedIn atau WhatsApp"),
    ...quotes([
      "Hi [Name], I saw [specific thing about their business]. I help similar teams save [X] hours a week by automating [process]. Would it be useful if I shared a two-minute example?",
      "Hi [Name], congratulations on [news]. Quick question: how are you handling [process] as you grow? I have built a small system that automates it for similar teams.",
    ]),
    h2("Kalimat yang Membangun Kepercayaan"),
    ...phrases([
      ["I will keep you updated at every step, and you can reach me directly anytime.", "Saya akan memberi kabar di setiap tahap, dan Anda bisa menghubungi saya langsung kapan saja."],
      ["Before we start, here is exactly what you will get and when.", "Sebelum mulai, ini persis apa yang Anda dapatkan dan kapan."],
      ["If something does not work, we fix it together. That is part of the engagement.", "Jika ada yang tidak berjalan, kita perbaiki bersama. Itu bagian dari kerja sama."],
      ["You will receive a short weekly update every Friday with progress and next steps.", "Anda akan menerima pembaruan singkat setiap Jumat dengan progres dan langkah berikutnya."],
      ["The goal is for your team to be independent, not dependent on me.", "Tujuannya agar tim Anda mandiri, bukan bergantung pada saya."],
    ]),
    h2("Tes Akhir Program"),
    ...ol([
      "Rekam pitch 5 menit tentang proyekmu: masalah, solusi, hasil, harga, dan next step.",
      "Jawab 10 pertanyaan klien dengan Bridge Phrases tanpa berhenti lebih dari 3 detik.",
      "Kirim minimal 10 pesan penawaran nyata dalam bahasa Inggris.",
    ]),
    ...todos([
      "Semua kalimat emas direkam dengan skor ≥ 85%.",
      "Punya 1 email, 1 proposal, 1 pesan follow-up siap kirim.",
      "Punya 1 rekaman demo 5 menit dan 1 rekaman simulasi 20 menit.",
      "Kirim 10 pesan penawaran nyata dan lakukan minimal 1 panggilan.",
    ]),
    callout("🏁", "Selesai bila: kamu sudah menawarkan proyek dalam bahasa Inggris ke minimal 10 calon klien nyata dan siap melakukan call tanpa panik."),
  ];
}

// ------------------------------------------------------------------ roadmap database

const ROADMAP_ROWS: CourseChild["rows"] = [
  { title: "Minggu 1 · 30 Kalimat Emas", icon: "🌱", status: "jalan", priority: "tinggi", dueDateOffsetDays: 7, custom: { Fokus: "Opening, Discovery, Solusi, Harga, Closing", Output: "30 kalimat direkam, skor ≥ 85%", Estimasi: "5 jam" } },
  { title: "Minggu 2 · Discovery Call", icon: "🔍", status: "belum", priority: "tinggi", dueDateOffsetDays: 14, custom: { Fokus: "Kerangka 4P: Problem, Pain, Priority, Process", Output: "Rekaman discovery 5 menit", Estimasi: "5 jam" } },
  { title: "Minggu 3 · Menjelaskan Nilai Bisnis", icon: "💎", status: "belum", priority: "tinggi", dueDateOffsetDays: 21, custom: { Fokus: "Fitur ke manfaat bisnis, studi kasus 90 detik", Output: "Monolog studi kasus dengan angka hasil", Estimasi: "5 jam" } },
  { title: "Minggu 4 · Proposal & Follow-up Tertulis", icon: "✉️", status: "belum", priority: "sedang", dueDateOffsetDays: 28, custom: { Fokus: "Cold email, proposal Upwork, kalimat harga", Output: "1 email, 1 proposal, 3 follow-up siap kirim", Estimasi: "6 jam" } },
  { title: "Minggu 5 · Demo Live & Bridge Phrases", icon: "🎬", status: "belum", priority: "tinggi", dueDateOffsetDays: 35, custom: { Fokus: "Struktur demo 5 menit, bridge phrases", Output: "Rekaman demo 5 menit tanpa catatan", Estimasi: "6 jam" } },
  { title: "Minggu 6 · Objection & Negosiasi Harga", icon: "💬", status: "belum", priority: "tinggi", dueDateOffsetDays: 42, custom: { Fokus: "Menangani keberatan, menjaga harga, memberi opsi", Output: "8 keberatan dijawab spontan", Estimasi: "5 jam" } },
  { title: "Minggu 7 · Simulasi Penuh 20 Menit", icon: "🎭", status: "belum", priority: "tinggi", dueDateOffsetDays: 49, custom: { Fokus: "Discovery, pitch, demo, harga, closing", Output: "Rekaman simulasi 20 menit + review", Estimasi: "8 jam" } },
  { title: "Minggu 8 · Sprint Outreach & Closing", icon: "🚀", status: "belum", priority: "tinggi", dueDateOffsetDays: 56, custom: { Fokus: "Kirim penawaran nyata dan lakukan call", Output: "10 penawaran terkirim, 1 call, 1 closing", Estimasi: "8 jam" } },
];

// ------------------------------------------------------------------ AI roleplay prompts

function roleplayPage(): Block[] {
  return [
    callout("🤖", "Halaman ini berisi prompt siap tempel untuk Tanya Ennoia AI. Gunakan sebagai sparring partner setiap malam."),
    h2("Cara pakai"),
    ...ol([
      "Buka <strong>Tanya Ennoia AI</strong> lalu pilih mode konteks halaman ini bila ingin AI merujuk materi.",
      "Salin satu prompt di bawah, ganti bagian dalam [kurung siku] sesuai proyekmu.",
      "Biarkan AI berperan sebagai klien. Balas dengan bahasa Inggris, tulis atau ucapkan.",
      "Setelah selesai, kirim: <em>Stop roleplay. Beri saya skor 1–10, kekuatan saya, dan tiga perbaikan konkret.</em>",
    ]),
    h2("Prompt 1 — Discovery Call dengan Klien Skeptis"),
    ...quotes([
      "Berperanlah sebagai owner perusahaan retail di AS yang skeptis. Kamu sibuk, bicara cepat, dan ragu dengan vendor asing. Saya akan mencoba membuka percakapan dan menggali kebutuhanmu. Mulailah dengan jawaban singkat saat saya menyapa. Jangan keluar dari peran sampai saya menulis STOP. Setelah STOP, beri evaluasi singkat dalam bahasa Indonesia: skor discovery, kejelasan, dan 3 perbaikan.",
    ]),
    h2("Prompt 2 — Latihan Objection Harga"),
    ...quotes([
      "Berperanlah sebagai calon klien yang tertarik dengan sistem otomasi saya, tetapi menilai harga terlalu mahal dan terus meminta diskon 40%. Jawab seperti klien sungguhan: keberatan, tawar-menawar, dan sesekali memberi sinyal setuju. Jangan mudah menyerah. Setelah saya menulis STOP, nilai apakah saya mempertahankan harga dengan sopan, menawarkan opsi lingkup, dan meminta langkah berikutnya.",
    ]),
    h2("Prompt 3 — Demo dengan Pertanyaan Kejutan"),
    ...quotes([
      "Saya akan mempresentasikan demo dashboard penjualan selama 5 menit dalam bahasa Inggris. Berperanlah sebagai CTO klien yang kritis. Sela presentasi saya dengan tiga pertanyaan tak terduga: keamanan data, integrasi dengan alat lama, dan biaya bulanan. Setelah tiap jawaban saya, beri reaksi singkat satu kalimat. Setelah saya menulis STOP, beri evaluasi bahasa Inggris saya dan tiga kalimat yang lebih natural.",
    ]),
    h2("Prompt 4 — Follow-up Setelah Klien Menghilang"),
    ...quotes([
      "Berperanlah sebagai calon klien yang belum membalas proposal saya selama 10 hari. Saya akan mengirim pesan follow-up singkat. Beri jawaban yang realistis: awalnya sibuk, lalu bertanya tentang harga dan waktu pengerjaan. Setelah STOP, nilai apakah follow-up saya singkat, sopan, dan memiliki ajakan yang jelas.",
    ]),
    h2("Prompt 5 — Full Mock Call 20 Menit"),
    ...quotes([
      "Lakukan simulasi panggilan penjualan 20 menit. Kamu adalah operations manager di perusahaan logistik dengan 25 karyawan. Masalahmu: laporan harian dikerjakan manual dan sering terlambat. Punyamu anggaran sekitar 3.000 dolar, dan kamu perlu persetujuan direktur. Saya akan memimpin panggilan dalam bahasa Inggris. Tunggu saya bertanya, jawab singkat dan realistis, dan tantang harga saya di menit terakhir. Setelah STOP, beri skor untuk opening, discovery, nilai bisnis, handling objection, dan closing.",
    ]),
    h2("Prompt 6 — Korektor Bahasa Inggris Bisnis"),
    ...quotes([
      "Jadilah coach bahasa Inggris bisnis. Saya akan menulis pesan atau kalimat pitching dalam bahasa Inggris. Perbaiki tata bahasa dan buat versinya lebih alami untuk percakapan profesional, maksimal dua alternatif. Jelaskan perbedaan nuansanya dalam bahasa Indonesia satu kalimat. Jangan mengubah maksud saya dan jangan menambah informasi yang tidak ada.",
    ]),
    h2("Prompt 7 — Latihan Pengucapan via Teks"),
    ...quotes([
      "Saya akan mengirim transkrip suara saya dalam bahasa Inggris. Bandingkan dengan maksud kalimat yang saya tulis di baris pertama. Tandai kata yang mungkin salah dengar atau salah ucap, lalu beri 3 tips pengucapan yang konkret dalam bahasa Indonesia.",
    ]),
    h2("Rutinitas Malam 30 Menit"),
    ...ul([
      "5 menit: pilih satu prompt, baca ulang skenario.",
      "15 menit: lakukan roleplay bahasa Inggris.",
      "5 menit: ketik STOP, baca evaluasi.",
      "5 menit: ulangi bagian terlemah sekali lagi, lalu rekam di Voice English.",
    ]),
  ];
}

export const PITCHING_COURSE: CourseSpec = {
  rootTitle: "English for Client Pitching",
  rootIcon: "🚀",
  root: () => [
    callout("🎯", "Target 8 minggu: kamu bisa membuka percakapan, menggali kebutuhan, mempresentasikan solusi, menjawab keberatan, dan menutup penawaran proyek dengan klien luar negeri."),
    h2("Cara pakai kelas ini"),
    ...ol([
      "Buka <strong>Voice English</strong> lewat ikon 🎧 di sidebar, topbar, atau menu Ennoia.",
      "Di halaman materi, tekan <strong>▶ Dengarkan halaman</strong> untuk mendengar semua kalimat bahasa Inggris. Bisa juga sorot satu kalimat lalu klik <strong>🔊</strong> di toolbar.",
      "Ulangi tiap frasa tiga kali: dengar, tirukan, lalu <strong>rekam &amp; nilai</strong> di panel Voice (target skor ≥ 85%).",
      "Malam hari, buka halaman <strong>Roleplay AI Harian</strong> dan tempel salah satu prompt ke Tanya Ennoia AI.",
      "Centang todo dan perbarui status di halaman <strong>Roadmap 8 Minggu</strong> setiap selesai sesi.",
    ]),
    callout("🎙", "Suara natural memakai Groq Orpheus dan memerlukan API key Groq yang sama dengan Tanya Ennoia AI. Tanpa API key, Voice English otomatis memakai suara bawaan browser."),
    h2("Ritme Harian 60–90 Menit"),
    table([
      ["Waktu", "Aktivitas", "Tujuan"],
      ["15 menit (pagi)", "Shadowing video YouTube tech sales atau founder pitch", "Meniru intonasi, ritme, dan stres kata"],
      ["30 menit (malam)", "Monolog studi kasus + rekam suara di Voice English", "Membangun muscle memory agar tidak kaku"],
      ["15–30 menit", "Roleplay tanya jawab klien dengan Tanya Ennoia AI", "Melatih refleks menjawab pertanyaan dan negosiasi"],
    ]),
    h2("Aturan Bicara"),
    ...ul([
      "Kecepatan lebih penting daripada kesempurnaan. Grammar salah sedikit tidak masalah selama pesan bisnis jelas.",
      "Satu ide per kalimat. Kalimat pendek lebih mudah dicerna dan terdengar percaya diri.",
      "Bicara tentang uang, waktu, dan risiko klien, bukan nama library atau framework.",
      "Selalu tutup dengan pertanyaan atau langkah berikutnya.",
    ]),
    h2("Isi Kelas"),
    ...ul([
      "1 · Foundation: 30 Kalimat Emas",
      "2 · Discovery Call: Tanya Sebelum Menawarkan",
      "3 · Menjelaskan Solusi dalam Bahasa Bisnis",
      "4 · Proposal, Harga &amp; Follow-up Tertulis",
      "5 · Live Demo &amp; Bridge Phrases",
      "6 · Objections &amp; Price Negotiation",
      "7 · Simulasi Discovery → Demo → Closing",
      "8 · Final Sprint: Outreach &amp; Closing",
      "Roadmap 8 Minggu (database pelacak)",
      "Roleplay AI Harian (prompt siap pakai)",
    ]),
    h2("Target 8 Minggu"),
    ...todos([
      "Minggu 1: 30 kalimat emas direkam dengan skor ≥ 85%.",
      "Minggu 2: discovery call 5 menit tanpa menawarkan solusi terlalu cepat.",
      "Minggu 3: monolog studi kasus 90 detik dengan satu angka hasil.",
      "Minggu 4: cold email, proposal, dan 3 follow-up siap kirim.",
      "Minggu 5: demo 5 menit tanpa membaca catatan.",
      "Minggu 6: 8 keberatan dijawab spontan.",
      "Minggu 7: simulasi penuh 20 menit direkam dan direview.",
      "Minggu 8: 10 penawaran nyata terkirim dan minimal 1 panggilan klien.",
    ]),
  ],
  children: [
    page("1 · Foundation: 30 Kalimat Emas", "🌱", week1),
    page("2 · Discovery Call", "🔍", week2),
    page("3 · Menjelaskan Solusi dalam Bahasa Bisnis", "💎", week3),
    page("4 · Proposal, Harga & Follow-up", "✉️", week4),
    page("5 · Live Demo & Bridge Phrases", "🎬", week5),
    page("6 · Objections & Price Negotiation", "💬", week6),
    page("7 · Simulasi Discovery → Closing", "🎭", week7),
    page("8 · Final Sprint: Outreach & Closing", "🚀", week8),
    {
      title: "Roadmap 8 Minggu",
      icon: "🗓️",
      kind: "db",
      columns: ["Fokus", "Output", "Estimasi"],
      rows: ROADMAP_ROWS,
      build: () => [p("")],
    },
    page("Roleplay AI Harian", "🤖", roleplayPage),
  ],
};
