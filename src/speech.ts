// Pure helpers for the Voice English module (no DOM access at import time, unit-testable).

export const GROQ_TTS_URL = "https://api.groq.com/openai/v1/audio/speech";
export const GROQ_STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
export const TTS_MODEL = "canopylabs/orpheus-v1-english";
export const STT_MODEL = "whisper-large-v3-turbo";
/** Orpheus accepts at most 200 characters per request. */
export const MAX_TTS_CHARS = 200;

export const TTS_VOICES: Array<{ id: string; label: string }> = [
  { id: "autumn", label: "Autumn · wanita, hangat" },
  { id: "diana", label: "Diana · wanita, tegas" },
  { id: "hannah", label: "Hannah · wanita, lembut" },
  { id: "austin", label: "Austin · pria, ramah" },
  { id: "daniel", label: "Daniel · pria, tenang" },
  { id: "troy", label: "Troy · pria, percaya diri" },
];

export interface Phrase {
  en: string;
  id: string;
}

export interface PhraseCategory {
  id: string;
  name: string;
  items: Phrase[];
}

/** 30 kalimat emas + bridge/objection phrases for quick listening & speaking drills. */
export const PHRASEBOOK: PhraseCategory[] = [
  {
    id: "opening",
    name: "Opening — Membuka Percakapan",
    items: [
      { en: "Hi [Name], this is [Your Name] from [Company]. Do you have two minutes?", id: "Halo [Nama], ini [Namamu] dari [Perusahaan]. Apakah ada waktu dua menit?" },
      { en: "Thanks for taking the time to talk. I know your schedule is busy.", id: "Terima kasih sudah meluangkan waktu. Saya tahu jadwal Anda sibuk." },
      { en: "I help [type of business] save time by automating their [process].", id: "Saya membantu [jenis bisnis] menghemat waktu dengan mengotomasi [proses] mereka." },
      { en: "I saw you are expanding to new markets. Congratulations.", id: "Saya melihat Anda sedang berekspansi ke pasar baru. Selamat." },
      { en: "Would it be helpful if I shared how a similar company solved this?", id: "Apakah akan membantu jika saya bagikan bagaimana perusahaan serupa menyelesaikan ini?" },
      { en: "I will keep this short: three quick questions, then I will show you what we can do.", id: "Saya akan singkat: tiga pertanyaan cepat, lalu saya tunjukkan apa yang bisa kami lakukan." },
    ],
  },
  {
    id: "discovery",
    name: "Discovery — Menggali Kebutuhan",
    items: [
      { en: "What does your current [process] look like today?", id: "Seperti apa [proses] Anda saat ini?" },
      { en: "How much time does your team spend on [task] every week?", id: "Berapa banyak waktu tim Anda untuk [tugas] setiap minggu?" },
      { en: "Where does the process break down or slow down the most?", id: "Di bagian mana prosesnya paling sering macet atau melambat?" },
      { en: "What happens if this problem is not fixed in the next six months?", id: "Apa dampaknya jika masalah ini tidak diperbaiki dalam enam bulan ke depan?" },
      { en: "Who else is affected when this goes wrong?", id: "Siapa lagi yang terdampak ketika hal ini bermasalah?" },
      { en: "How are you solving this today: a spreadsheet, a tool, or a manual process?", id: "Bagaimana Anda menanganinya sekarang: spreadsheet, alat, atau proses manual?" },
    ],
  },
  {
    id: "solution",
    name: "Solution — Menjelaskan Solusi",
    items: [
      { en: "I build automated systems that pull all your sales data into one live dashboard.", id: "Saya membangun sistem otomatis yang menarik semua data penjualan Anda ke satu dasbor langsung." },
      { en: "In simple terms, it connects your existing tools and removes manual data entry.", id: "Sederhananya, ini menghubungkan alat yang sudah ada dan menghilangkan input data manual." },
      { en: "That means your team gets accurate numbers every morning without chasing spreadsheets.", id: "Artinya tim Anda mendapat angka akurat setiap pagi tanpa harus mengejar spreadsheet." },
      { en: "The goal is simple: save your team ten hours a week and reduce reporting errors.", id: "Tujuannya sederhana: menghemat sepuluh jam kerja tim Anda per minggu dan mengurangi kesalahan laporan." },
      { en: "We can start small: one workflow first, then expand once you see the results.", id: "Kita bisa mulai kecil: satu alur kerja dulu, lalu diperluas setelah Anda melihat hasilnya." },
      { en: "Let me walk you through how it works in three steps.", id: "Mari saya jelaskan cara kerjanya dalam tiga langkah." },
    ],
  },
  {
    id: "price",
    name: "Price — Harga dan Nilai",
    items: [
      { en: "Pricing depends on the scope, but similar projects start at [price].", id: "Harga tergantung lingkup, tetapi proyek serupa mulai dari [harga]." },
      { en: "Let us look at the return, not just the cost.", id: "Mari kita lihat imbal hasilnya, bukan hanya biayanya." },
      { en: "If this saves your team ten hours a week, the project pays for itself in [X] months.", id: "Jika ini menghemat sepuluh jam per minggu, proyek balik modal dalam [X] bulan." },
      { en: "I can prepare two options so you can choose the scope that fits your budget.", id: "Saya bisa siapkan dua opsi agar Anda memilih lingkup yang sesuai anggaran." },
      { en: "There is no hidden fee. You get a fixed quote before we start.", id: "Tidak ada biaya tersembunyi. Anda mendapat harga tetap sebelum kita mulai." },
      { en: "Would it make sense to start with the first phase and measure the results?", id: "Apakah masuk akal jika kita mulai dari fase pertama lalu mengukur hasilnya?" },
    ],
  },
  {
    id: "closing",
    name: "Closing — Menutup dan Langkah Berikutnya",
    items: [
      { en: "Based on what you shared, I think the next step is a twenty-minute demo.", id: "Berdasarkan yang Anda sampaikan, langkah berikutnya adalah demo dua puluh menit." },
      { en: "I can show you a working prototype with your own sample data.", id: "Saya bisa menunjukkan prototipe yang berjalan dengan data contoh Anda sendiri." },
      { en: "Does Thursday at ten a.m. your time work for you?", id: "Apakah Kamis pukul sepuluh pagi waktu Anda bisa?" },
      { en: "I will send a short summary and a calendar invite right after this call.", id: "Saya akan kirim ringkasan singkat dan undangan kalender setelah panggilan ini." },
      { en: "What is the best way to reach you: email or WhatsApp?", id: "Cara terbaik menghubungi Anda: email atau WhatsApp?" },
      { en: "Thank you for your time. I will follow up with the next steps today.", id: "Terima kasih atas waktunya. Saya akan menindaklanjuti langkah berikutnya hari ini." },
    ],
  },
  {
    id: "bridge",
    name: "Bridge & Objection — Tetap Tenang Saat Live",
    items: [
      { en: "That is a great question. To make sure we are aligned, can I ask what you mean by [term]?", id: "Pertanyaan bagus. Agar kita satu pemahaman, boleh saya tanya apa yang Anda maksud dengan [istilah]?" },
      { en: "Let me break that down into two parts.", id: "Biar saya pecah menjadi dua bagian." },
      { en: "I do not want to guess. Let me check and get back to you today.", id: "Saya tidak mau menebak. Biar saya cek dan kabari Anda hari ini." },
      { en: "I understand. Let us look at what is driving the price and see what we can adjust.", id: "Saya paham. Mari kita lihat apa yang membuat harganya demikian dan apa yang bisa disesuaikan." },
      { en: "I can adjust the scope so it fits your budget. Would that work?", id: "Saya bisa menyesuaikan lingkup agar sesuai anggaran. Apakah itu cocok?" },
      { en: "With me, you talk directly to the person who builds it. No hand-offs and faster decisions.", id: "Dengan saya, Anda berbicara langsung dengan orang yang membangunnya. Tidak ada operan dan keputusan lebih cepat." },
      { en: "Shall we move forward with phase one?", id: "Apakah kita lanjut ke fase satu?" },
      { en: "Is there anything else you need to see before we start?", id: "Ada lagi yang perlu Anda lihat sebelum kita mulai?" },
    ],
  },
];

/** Sentence terminators without breaking decimals (3.5) or initials like a.m. / e.g. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    const trimmed = line.replace(/\s+/g, " ").trim();
    if (!trimmed) continue;
    const safe = trimmed
      .replace(/(\d)\.(\d)/g, "$1\u2024$2")
      .replace(/(\b[A-Za-z])\./g, "$1\u2024");
    const parts = safe.match(/[^.!?]+(?:[.!?]+["')\]\u201d]*|$)/g) ?? [safe];
    for (const part of parts) {
      const s = part.replace(/\u2024/g, ".").trim();
      if (s) out.push(s);
    }
  }
  return out;
}

/** Splits text into request-sized chunks for Groq Orpheus (each <= max characters). */
export function chunkForTts(text: string, max = MAX_TTS_CHARS): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= max) return [clean];
  const pieces: string[] = [];
  for (const sentence of splitSentences(clean)) {
    if (sentence.length <= max) {
      pieces.push(sentence);
      continue;
    }
    let cur = "";
    for (const word of sentence.split(" ")) {
      if (!word) continue;
      if (word.length > max) {
        if (cur) {
          pieces.push(cur);
          cur = "";
        }
        for (let k = 0; k < word.length; k += max) pieces.push(word.slice(k, k + max));
        continue;
      }
      const next = cur ? `${cur} ${word}` : word;
      if (next.length > max) {
        if (cur) pieces.push(cur);
        cur = word;
      } else {
        cur = next;
      }
    }
    if (cur) pieces.push(cur);
  }
  const chunks: string[] = [];
  for (const piece of pieces) {
    const last = chunks.length - 1;
    if (last >= 0 && chunks[last].length + 1 + piece.length <= max) {
      chunks[last] = `${chunks[last]} ${piece}`;
    } else {
      chunks.push(piece);
    }
  }
  return chunks;
}

/** Converts block HTML into plain text without a DOM (for Node tests and WebViews). */
export function htmlToPlain(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|tr|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

const EN_MARKERS = new Set([
  "the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "with", "is", "are", "was", "were",
  "be", "been", "it", "this", "that", "these", "those", "you", "your", "we", "our", "i", "my", "me",
  "they", "their", "he", "she", "can", "will", "would", "could", "should", "do", "does", "did",
  "have", "has", "had", "not", "if", "what", "how", "why", "when", "where", "who", "which", "at",
  "by", "from", "as", "but", "so", "there", "about", "need", "want", "help", "make", "get", "let",
  "more", "than", "then", "also", "one", "two", "three", "us", "am", "work", "works", "like",
]);

const ID_MARKERS = new Set([
  "yang", "dan", "di", "ke", "dari", "untuk", "dengan", "tidak", "saya", "anda", "kamu", "ini",
  "itu", "adalah", "atau", "bisa", "akan", "pada", "dalam", "agar", "oleh", "sebagai", "juga",
  "sudah", "belum", "bila", "jika", "maka", "karena", "hanya", "lebih", "para", "kami", "kita",
  "mereka", "harus", "boleh", "biar", "mari", "seperti", "setiap", "tanpa", "secara", "masih",
  "sangat", "banyak", "semua", "apa", "siapa", "bagaimana", "mengapa", "kapan", "mana", "apakah",
  "ada", "tahu", "mau", "ingin", "lagi", "sini", "situ", "tersebut", "hal", "cara", "tiap",
]);

/** True for English sentences; skips Indonesian text and "Artinya: ..." translation lines. */
export function isEnglishSentence(text: string): boolean {
  const t = text.trim();
  if (!t || /^artinya\b/i.test(t)) return false;
  const words = t.toLowerCase().match(/[a-z']+/g) ?? [];
  if (words.length < 3) return false;
  let en = 0;
  let id = 0;
  for (const w of words) {
    if (EN_MARKERS.has(w)) en++;
    if (ID_MARKERS.has(w)) id++;
  }
  if (id >= 2 && id >= en) return false;
  return en >= 2 && en / words.length >= 0.15;
}

export interface TextBlock {
  type: string;
  content: string;
}

const SKIP_BLOCK_TYPES = new Set(["code", "divider", "image", "file", "map", "page", "date", "toggle", "toc"]);

/** Extracts readable English sentences from page blocks (for "Dengarkan halaman ini"). */
export function englishLinesFromBlocks(blocks: TextBlock[]): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string): void => {
    for (const sentence of splitSentences(raw)) {
      if (!isEnglishSentence(sentence)) continue;
      const key = sentence.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(sentence);
    }
  };
  for (const block of blocks) {
    if (SKIP_BLOCK_TYPES.has(block.type)) continue;
    if (block.type === "table") {
      let rows: unknown = null;
      try {
        rows = (JSON.parse(block.content) as { rows?: unknown }).rows ?? null;
      } catch {
        rows = null;
      }
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (!Array.isArray(row)) continue;
          for (const cell of row) push(htmlToPlain(String(cell ?? "")));
        }
      }
      continue;
    }
    push(htmlToPlain(block.content));
  }
  return lines;
}

export interface SpeechScore {
  /** 0–100: how much of the target sentence was heard correctly. */
  score: number;
  matched: number;
  total: number;
  heard: string[];
  missing: string[];
}

function wordTokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? []).filter(Boolean);
}

/** Compares a spoken transcript against the target sentence using word-level LCS. */
export function scoreSpeech(target: string, transcript: string): SpeechScore {
  const want = wordTokens(target);
  const heard = wordTokens(transcript);
  const n = want.length;
  const m = heard.length;
  if (n === 0) return { score: 0, matched: 0, total: 0, heard, missing: [] };
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] =
        want[i] === heard[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const missing: string[] = [];
  let matched = 0;
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (want[i] === heard[j]) {
      matched++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      missing.push(want[i]);
      i++;
    } else {
      j++;
    }
  }
  while (i < n) missing.push(want[i++]);
  return { score: Math.round((100 * matched) / n), matched, total: n, heard, missing };
}
