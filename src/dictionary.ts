import { api, type DictLookupResult } from "./api.ts";
import { escapeHtml } from "./lib.ts";

export interface DictLangOption {
  code: string;
  label: string;
  bcp47: string;
}

export const DICT_LANGS: DictLangOption[] = [
  { code: "id", label: "Indonesia", bcp47: "id-ID" },
  { code: "en", label: "English", bcp47: "en-US" },
  { code: "ja", label: "日本語 (Japanese)", bcp47: "ja-JP" },
  { code: "ko", label: "한국어 (Korean)", bcp47: "ko-KR" },
  { code: "ar", label: "العربية (Arabic)", bcp47: "ar-SA" },
  { code: "zh-CN", label: "中文 (Mandarin)", bcp47: "zh-CN" },
  { code: "de", label: "Deutsch (German)", bcp47: "de-DE" },
  { code: "fr", label: "Français (French)", bcp47: "fr-FR" },
  { code: "es", label: "Español (Spanish)", bcp47: "es-ES" },
  { code: "ru", label: "Русский (Russian)", bcp47: "ru-RU" },
  { code: "th", label: "ไทย (Thai)", bcp47: "th-TH" },
  { code: "tr", label: "Türkçe (Turkish)", bcp47: "tr-TR" },
];

const ID_STOPWORDS = new Set([
  "yang", "dan", "dengan", "tidak", "untuk", "dari", "ini", "itu", "saya", "aku",
  "kamu", "anda", "kita", "kami", "mereka", "adalah", "pada", "bisa", "dapat",
  "atau", "dalam", "akan", "sudah", "belum", "juga", "tetapi", "tapi", "karena",
  "sebagai", "seperti", "harus", "agar", "supaya", "jika", "kalau", "saat",
  "ketika", "lebih", "sangat", "semua", "setiap", "hanya", "masih", "belajar",
  "catatan", "ruang", "kerja", "bahasa", "cara", "pengucapan", "selamat", "pagi",
  "siang", "malam", "terima", "kasih", "tolong", "buat", "buatkan", "apakah",
  "bagaimana", "dimana", "mengapa", "kenapa", "siapa", "berapa", "sini", "situ",
]);

const EN_STOPWORDS = new Set([
  "the", "and", "with", "not", "for", "from", "this", "that", "you", "your",
  "are", "was", "were", "have", "has", "had", "will", "would", "could", "should",
  "about", "into", "through", "during", "before", "after", "above", "below",
  "between", "under", "again", "further", "then", "once", "here", "there",
  "when", "where", "why", "how", "all", "any", "both", "each", "few", "more",
  "most", "other", "some", "such", "only", "own", "same", "than", "too", "very",
]);

export function detectTextLang(text: string): string {
  const s = text.trim();
  if (!s) return "en";
  if (/[\u3040-\u30FF]/.test(s)) return "ja";
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(s)) return "ko";
  if (/[\u0600-\u06FF]/.test(s)) return "ar";
  if (/[\u0E00-\u0E7F]/.test(s)) return "th";
  if (/[\u0400-\u04FF]/.test(s)) return "ru";
  if (/[\u4E00-\u9FFF]/.test(s)) return "zh-CN";

  const words = s
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let idScore = 0;
  let enScore = 0;
  for (const w of words) {
    if (ID_STOPWORDS.has(w)) idScore += 3;
    if (EN_STOPWORDS.has(w)) enScore += 3;
    if (/^(meng|meny|mem|men|ber|ter|per|pel|di|ke)[a-z]{3,}$/.test(w)) idScore += 1;
    if (/(nya|kan|lah|kah)$/.test(w) && w.length >= 5) idScore += 1;
    if (/(tion|sion|ment|ness|able|ible|ight|ough|ing)$/.test(w) && w.length >= 5) enScore += 1;
  }

  if (idScore > enScore) return "id";
  if (enScore > idScore) return "en";
  return "en";
}

export function langLabel(code: string): string {
  const norm = code.toLowerCase();
  const found = DICT_LANGS.find(
    (l) => l.code.toLowerCase() === norm || l.code.toLowerCase().split("-")[0] === norm.split("-")[0],
  );
  return found ? found.label : code.toUpperCase();
}

function langToBcp47(code: string): string {
  const norm = code.toLowerCase();
  const found = DICT_LANGS.find(
    (l) => l.code.toLowerCase() === norm || l.code.toLowerCase().split("-")[0] === norm.split("-")[0],
  );
  return found ? found.bcp47 : code;
}

const CACHE_KEY = "ennoia.dictCache.v1";
const PREF_TARGET_KEY = "ennoia.dictTargetLang";
const MAX_CACHE = 250;

function readCache(): Record<string, DictLookupResult> {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function writeCache(cache: Record<string, DictLookupResult>): void {
  try {
    const keys = Object.keys(cache);
    if (keys.length > MAX_CACHE) {
      for (const k of keys.slice(0, keys.length - MAX_CACHE)) delete cache[k];
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore quota
  }
}

const audioDataCache = new Map<string, string>();
let activeAudioEl: HTMLAudioElement | null = null;

export function stopDictionaryAudio(): void {
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.currentTime = 0;
    activeAudioEl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function pickExactSpeechVoice(bcp47: string): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const base = bcp47.toLowerCase().split("-")[0];
  const exact = voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase());
  if (exact) return exact;
  return voices.find((v) => v.lang.toLowerCase().startsWith(`${base}-`) || v.lang.toLowerCase() === base) ?? null;
}

export async function speakTextNative(
  text: string,
  langCode: string,
  slow = false,
  onStatus?: (msg: string) => void,
): Promise<boolean> {
  const clean = text.trim();
  if (!clean) return false;
  stopDictionaryAudio();

  const resolvedLang = !langCode || langCode === "auto" ? detectTextLang(clean) : langCode;
  const cacheKey = `${resolvedLang}|${slow ? "1" : "0"}|${clean.slice(0, 190)}`;

  // 1. Prefer native-speaker audio fetched cleanly via Rust (never misreads Indonesian as English!)
  try {
    let dataUrl = audioDataCache.get(cacheKey);
    if (!dataUrl) {
      dataUrl = await api.dictTtsAudio(clean.slice(0, 190), resolvedLang, slow);
      if (audioDataCache.size > 80) audioDataCache.clear();
      audioDataCache.set(cacheKey, dataUrl);
    }
    const audio = new Audio(dataUrl);
    activeAudioEl = audio;
    await audio.play();
    return true;
  } catch {
    // Offline fallback: ONLY use device Web Speech if an EXACT matching voice for resolvedLang exists!
  }

  const bcp47 = langToBcp47(resolvedLang);
  const voice = pickExactSpeechVoice(bcp47);
  if (voice && typeof window !== "undefined" && "speechSynthesis" in window) {
    const utt = new SpeechSynthesisUtterance(clean.slice(0, 240));
    utt.voice = voice;
    utt.lang = voice.lang;
    utt.rate = slow ? 0.72 : 1.0;
    window.speechSynthesis.speak(utt);
    return true;
  }

  onStatus?.(`Offline: butuh koneksi untuk suara native ${langLabel(resolvedLang)}`);
  return false;
}

export interface DictionaryCallbacks {
  onToast: (msg: string) => void;
  onSaveFlashcard: (tag: string, q: string, a: string) => void;
}

export class DictionaryModal {
  private backdrop: HTMLElement;
  private queryInput: HTMLInputElement;
  private sourceSel: HTMLSelectElement;
  private targetSel: HTMLSelectElement;
  private bodyEl: HTMLElement;
  private cb: DictionaryCallbacks;
  private lastResult: DictLookupResult | null = null;
  private reqSeq = 0;

  constructor(cb: DictionaryCallbacks) {
    this.cb = cb;
    const savedTarget = localStorage.getItem(PREF_TARGET_KEY) || "id";

    this.backdrop = document.createElement("div");
    this.backdrop.id = "dict-modal";
    this.backdrop.className = "dict-backdrop";
    this.backdrop.hidden = true;
    this.backdrop.setAttribute("role", "dialog");
    this.backdrop.setAttribute("aria-modal", "true");
    this.backdrop.setAttribute("aria-label", "E-Dictionary & Pronunciation");

    const langOpts = DICT_LANGS.map(
      (l) => `<option value="${l.code}">${escapeHtml(l.label)}</option>`,
    ).join("");

    this.backdrop.innerHTML = `
      <div class="dict-card">
        <div class="dict-head">
          <div class="dict-head-left">
            <span class="dict-badge">E-DICTIONARY</span>
            <span class="dict-head-sub">Multi-Language · Native Pronunciation</span>
          </div>
          <button type="button" class="icon-btn sm dict-close" title="Close (Esc)" aria-label="Close">✕</button>
        </div>
        <form class="dict-search-row">
          <input type="text" class="dict-input" placeholder="Type or select any word or phrase…" autocomplete="off" spellcheck="false" />
          <button type="submit" class="dict-go-btn">Lookup</button>
        </form>
        <div class="dict-lang-bar">
          <select class="dict-select dict-src" aria-label="Source language">
            <option value="auto">Auto Detect</option>
            ${langOpts}
          </select>
          <button type="button" class="dict-swap-btn" title="Swap languages" aria-label="Swap languages">⇄</button>
          <select class="dict-select dict-tgt" aria-label="Target language">
            ${langOpts}
          </select>
        </div>
        <div class="dict-body"></div>
      </div>`;

    document.body.appendChild(this.backdrop);
    this.queryInput = this.backdrop.querySelector(".dict-input") as HTMLInputElement;
    this.sourceSel = this.backdrop.querySelector(".dict-src") as HTMLSelectElement;
    this.targetSel = this.backdrop.querySelector(".dict-tgt") as HTMLSelectElement;
    this.bodyEl = this.backdrop.querySelector(".dict-body") as HTMLElement;
    this.targetSel.value = DICT_LANGS.some((l) => l.code === savedTarget) ? savedTarget : "id";

    this.bindEvents();
  }

  public isOpen(): boolean {
    return !this.backdrop.hidden;
  }

  public close(): void {
    stopDictionaryAudio();
    this.backdrop.hidden = true;
  }

  public open(initialText = ""): void {
    this.backdrop.hidden = false;
    const clean = initialText.trim();
    if (clean) {
      this.queryInput.value = clean;
      const detected = detectTextLang(clean);
      this.sourceSel.value = "auto";
      if (detected === this.targetSel.value) {
        this.targetSel.value = detected === "id" ? "en" : "id";
      }
      void this.lookup(clean);
    } else if (!this.lastResult) {
      this.renderEmpty();
    }
    setTimeout(() => {
      this.queryInput.focus();
      this.queryInput.select();
    }, 30);
  }

  private bindEvents(): void {
    this.backdrop.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      if (target === this.backdrop || target.closest(".dict-close")) {
        this.close();
        return;
      }
      if (target.closest(".dict-swap-btn")) {
        const curSrc = this.sourceSel.value === "auto"
          ? (this.lastResult?.detectedLang || detectTextLang(this.queryInput.value))
          : this.sourceSel.value;
        const curTgt = this.targetSel.value;
        this.sourceSel.value = DICT_LANGS.some((l) => l.code === curTgt) ? curTgt : "auto";
        this.targetSel.value = DICT_LANGS.some((l) => l.code === curSrc) ? curSrc : "en";
        localStorage.setItem(PREF_TARGET_KEY, this.targetSel.value);
        if (this.lastResult?.translation) {
          this.queryInput.value = this.lastResult.translation;
        }
        if (this.queryInput.value.trim()) void this.lookup(this.queryInput.value.trim());
        return;
      }
      const speakBtn = target.closest<HTMLButtonElement>("[data-dict-speak]");
      if (speakBtn) {
        const which = speakBtn.dataset.dictSpeak;
        const slow = speakBtn.dataset.dictSlow === "1";
        if (!this.lastResult) return;
        const txt = which === "src" ? this.lastResult.query : this.lastResult.translation;
        const lng = which === "src" ? this.lastResult.detectedLang : this.lastResult.targetLang;
        void speakTextNative(txt, lng, slow, (m) => this.cb.onToast(m));
        return;
      }
      const saveBtn = target.closest<HTMLButtonElement>("[data-dict-flashcard]");
      if (saveBtn && this.lastResult) {
        const r = this.lastResult;
        const phon = r.targetPhonetic || r.ipa || r.sourcePhonetic;
        const answer = phon ? `${r.translation}  (${phon})` : r.translation;
        this.cb.onSaveFlashcard(
          `${langLabel(r.detectedLang)} → ${langLabel(r.targetLang)}`,
          r.query,
          answer,
        );
        saveBtn.textContent = "✓ Saved to Flashcards";
        saveBtn.disabled = true;
        return;
      }
      const chipBtn = target.closest<HTMLButtonElement>("[data-dict-term]");
      if (chipBtn?.dataset.dictTerm) {
        this.queryInput.value = chipBtn.dataset.dictTerm;
        this.sourceSel.value = "auto";
        void this.lookup(chipBtn.dataset.dictTerm);
      }
    });

    const form = this.backdrop.querySelector(".dict-search-row") as HTMLFormElement;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = this.queryInput.value.trim();
      if (q) void this.lookup(q);
    });

    this.sourceSel.addEventListener("change", () => {
      const q = this.queryInput.value.trim();
      if (q) void this.lookup(q);
    });

    this.targetSel.addEventListener("change", () => {
      localStorage.setItem(PREF_TARGET_KEY, this.targetSel.value);
      const q = this.queryInput.value.trim();
      if (q) void this.lookup(q);
    });
  }

  private renderEmpty(): void {
    this.bodyEl.innerHTML = `
      <div class="dict-empty">
        <div class="dict-empty-title">Select any word in your notes or type above</div>
        <div class="dict-empty-sub">Auto-detects language (Indonesian, English, Japanese, Korean, Arabic, Mandarin, and more) with native pronunciation at 1.0× and 0.7× speed.</div>
      </div>`;
  }

  private async lookup(query: string): Promise<void> {
    const seq = ++this.reqSeq;
    const src = this.sourceSel.value;
    const tgt = this.targetSel.value;
    const cacheKey = `${src}|${tgt}|${query.toLowerCase()}`;
    const cache = readCache();

    if (cache[cacheKey]) {
      this.lastResult = cache[cacheKey];
      this.renderResult(cache[cacheKey], true);
      return;
    }

    this.bodyEl.innerHTML = `<div class="dict-loading">Looking up “${escapeHtml(query)}”…</div>`;

    try {
      const res = await api.dictLookup(query, src, tgt);
      if (seq !== this.reqSeq) return;
      this.lastResult = res;
      cache[cacheKey] = res;
      writeCache(cache);
      this.renderResult(res, false);
    } catch (err) {
      if (seq !== this.reqSeq) return;
      const detected = detectTextLang(query);
      this.lastResult = {
        query,
        detectedLang: src === "auto" ? detected : src,
        targetLang: tgt,
        translation: "",
        sourcePhonetic: "",
        targetPhonetic: "",
        ipa: "",
        definition: "",
        example: "",
        meanings: [],
      };
      this.bodyEl.innerHTML = `
        <div class="dict-err">
          <div><b>Offline / gagal memuat terjemahan</b></div>
          <div style="font-size:12.5px;opacity:0.8;margin-top:4px">${escapeHtml(String(err))}</div>
          <div style="margin-top:12px">
            <button type="button" class="dict-audio-btn" data-dict-speak="src" data-dict-slow="0">🔊 Pronounce (${escapeHtml(langLabel(this.lastResult.detectedLang))})</button>
          </div>
        </div>`;
    }
  }

  private renderResult(r: DictLookupResult, fromCache: boolean): void {
    const srcLabel = langLabel(r.detectedLang);
    const tgtLabel = langLabel(r.targetLang);
    const srcPhon = r.detectedLang.startsWith("en") ? r.ipa || r.sourcePhonetic : r.sourcePhonetic;
    const tgtPhon = r.targetLang.startsWith("en") ? r.ipa || r.targetPhonetic : r.targetPhonetic;

    this.bodyEl.innerHTML = `
      <div class="dict-block">
        <div class="dict-block-top">
          <span class="dict-lang-pill">${escapeHtml(srcLabel)}${this.sourceSel.value === "auto" ? " · Auto" : ""}</span>
          <div class="dict-audio-group">
            <button type="button" class="dict-audio-btn" data-dict-speak="src" data-dict-slow="0" title="Normal speed">🔊 1.0×</button>
            <button type="button" class="dict-audio-btn" data-dict-speak="src" data-dict-slow="1" title="Slow pronunciation">🐢 0.7×</button>
          </div>
        </div>
        <div class="dict-word">${escapeHtml(r.query)}</div>
        ${srcPhon ? `<div class="dict-phon">${escapeHtml(srcPhon)}</div>` : ""}
      </div>

      <div class="dict-block dict-target-block">
        <div class="dict-block-top">
          <span class="dict-lang-pill accent">${escapeHtml(tgtLabel)}</span>
          <div class="dict-audio-group">
            <button type="button" class="dict-audio-btn primary" data-dict-speak="tgt" data-dict-slow="0" title="Native pronunciation">🔊 1.0×</button>
            <button type="button" class="dict-audio-btn" data-dict-speak="tgt" data-dict-slow="1" title="Slow pronunciation">🐢 0.7×</button>
          </div>
        </div>
        <div class="dict-translation">${escapeHtml(r.translation || "—")}</div>
        ${tgtPhon ? `<div class="dict-phon">${escapeHtml(tgtPhon)}</div>` : ""}
      </div>

      ${
        r.definition
          ? `<div class="dict-def-box">
              <div class="dict-sec-lbl">Definition</div>
              <div class="dict-def-text">${escapeHtml(r.definition)}</div>
              ${r.example ? `<div class="dict-example">“${escapeHtml(r.example)}”</div>` : ""}
            </div>`
          : ""
      }

      ${
        r.meanings.length > 0
          ? `<div class="dict-meanings">
              ${r.meanings
                .map(
                  (m) => `<div class="dict-pos-row">
                    ${m.partOfSpeech ? `<span class="dict-pos">${escapeHtml(m.partOfSpeech)}</span>` : ""}
                    <div class="dict-terms">
                      ${m.terms.map((term) => `<button type="button" class="dict-term-chip" data-dict-term="${escapeHtml(term)}">${escapeHtml(term)}</button>`).join("")}
                    </div>
                  </div>`,
                )
                .join("")}
            </div>`
          : ""
      }

      <div class="dict-foot">
        <span class="dict-cache-note">${fromCache ? "⚡ Cached offline" : "✓ Saved to offline cache"}</span>
        <button type="button" class="dict-fc-btn" data-dict-flashcard="1">+ Save to Flashcard</button>
      </div>`;
  }
}
