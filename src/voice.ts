import { getGroqKey } from "./ai.ts";
import type { Block } from "./api.ts";
import { escapeHtml } from "./lib.ts";
import {
  chunkForTts,
  englishLinesFromBlocks,
  GROQ_STT_URL,
  GROQ_TTS_URL,
  MAX_TTS_CHARS,
  PHRASEBOOK,
  scoreSpeech,
  STT_MODEL,
  TTS_MODEL,
  TTS_VOICES,
  type SpeechScore,
} from "./speech.ts";

export interface VoiceHost {
  getPage: () => { title: string; blocks: Block[] } | null;
  toast: (message: string) => void;
}

type RecState = "idle" | "recording" | "transcribing";
type StatusKind = "" | "ok" | "error";

const VOICE_KEY = "ennoia.voice.ttsVoice";

function describeVoiceError(err: unknown): string {
  const msg = err instanceof Error ? err.message.trim() : "";
  return msg || "Terjadi kesalahan";
}

function pickRecorderMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const m of candidates) {
    try {
      if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* keep trying */
    }
  }
  return "";
}

/** Slide-over panel: read English pages aloud (Groq Orpheus or browser TTS), practice speaking & score recordings. */
export class VoicePanel {
  private readonly host: VoiceHost;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly pageTitleEl: HTMLElement;
  private readonly engineEl: HTMLElement;
  private readonly voiceSelect: HTMLSelectElement;
  private readonly statusEl: HTMLElement;
  private readonly targetInput: HTMLTextAreaElement;
  private readonly recordBtn: HTMLButtonElement;
  private readonly practiceCardEl: HTMLElement;
  private readonly recResultEl: HTMLElement;
  private readonly recAudioEl: HTMLAudioElement;
  private readonly phrasebookEl: HTMLElement;

  private readonly audioCache = new Map<string, string>();
  private currentAudio: HTMLAudioElement | null = null;
  private stopCurrentAudio: (() => void) | null = null;
  private ttsSeq = 0;

  private recorder: MediaRecorder | null = null;
  private recStream: MediaStream | null = null;
  private recChunks: Blob[] = [];
  private recTarget = "";
  private recAudioUrl = "";
  private recState: RecState = "idle";

  constructor(host: VoiceHost, toggleBtn: HTMLButtonElement) {
    this.host = host;
    this.toggleBtn = toggleBtn;

    const panel = document.createElement("aside");
    panel.id = "voice-panel";
    panel.className = "ai-panel voice-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Voice English");
    panel.innerHTML = `
      <header class="ai-head">
        <div class="ai-title"><span aria-hidden="true">🎧</span> Voice English</div>
        <div class="ai-head-actions">
          <button type="button" class="icon-btn" data-voice="stop" title="Hentikan suara" aria-label="Hentikan suara">⏹</button>
          <button type="button" class="icon-btn" data-voice="close" title="Tutup" aria-label="Tutup">✕</button>
        </div>
      </header>
      <div class="voice-body">
        <div class="voice-toolbar">
          <label class="voice-voice-label" for="voice-select">Suara</label>
          <select id="voice-select" class="voice-select" aria-label="Pilih suara bahasa Inggris">
            ${TTS_VOICES.map((v) => `<option value="${v.id}">${escapeHtml(v.label)}</option>`).join("")}
          </select>
          <span class="voice-engine" id="voice-engine"></span>
        </div>
        <div class="voice-card">
          <div class="voice-page-title" id="voice-page-title"></div>
          <div class="voice-actions">
            <button type="button" class="voice-primary" data-voice="read-page">▶ Dengarkan halaman ini</button>
          </div>
          <div class="voice-status" id="voice-status" role="status" aria-live="polite"></div>
        </div>
        <div class="voice-card" id="voice-practice-card">
          <div class="voice-sec-title">Latihan bicara</div>
          <textarea id="voice-target-input" class="ai-field voice-target-input" rows="2" placeholder="Pilih kalimat di bawah atau tulis kalimat target bahasa Inggris…" spellcheck="false"></textarea>
          <div class="voice-actions">
            <button type="button" class="voice-rec-btn" id="voice-record-btn" data-voice="record">🎤 Mulai rekam</button>
            <button type="button" class="voice-chip" data-voice="listen-target">🔊 Contoh</button>
          </div>
          <div class="voice-rec-result" id="voice-rec-result" aria-live="polite"></div>
          <audio id="voice-rec-audio" class="voice-rec-audio" controls hidden></audio>
        </div>
        <div class="voice-sec-title">Frasa pitching pilihan</div>
        <div id="voice-phrasebook"></div>
      </div>`;
    document.getElementById("app")?.appendChild(panel);
    this.panel = panel;

    this.pageTitleEl = this.q("#voice-page-title");
    this.engineEl = this.q("#voice-engine");
    this.voiceSelect = this.q<HTMLSelectElement>("#voice-select");
    this.statusEl = this.q("#voice-status");
    this.targetInput = this.q<HTMLTextAreaElement>("#voice-target-input");
    this.recordBtn = this.q<HTMLButtonElement>("#voice-record-btn");
    this.practiceCardEl = this.q("#voice-practice-card");
    this.recResultEl = this.q("#voice-rec-result");
    this.recAudioEl = this.q<HTMLAudioElement>("#voice-rec-audio");
    this.phrasebookEl = this.q("#voice-phrasebook");

    const savedVoice = localStorage.getItem(VOICE_KEY) ?? "";
    this.voiceSelect.value = TTS_VOICES.some((v) => v.id === savedVoice) ? savedVoice : "autumn";
    this.voiceSelect.addEventListener("change", () => {
      localStorage.setItem(VOICE_KEY, this.voiceSelect.value);
    });

    this.renderPhrasebook();
    this.toggleBtn.addEventListener("click", () => this.toggle());
    this.panel.addEventListener("click", (e) => this.onPanelClick(e));
    this.refreshPage();
  }

  private q<T extends HTMLElement>(selector: string): T {
    return this.panel.querySelector(selector) as T;
  }

  private onPanelClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-voice]");
    const act = btn?.dataset.voice;
    if (!btn || !act) return;
    const en = btn.dataset.en ?? "";
    if (act === "close") {
      this.close();
    } else if (act === "stop") {
      this.stopPlayback();
      this.setStatus("Suara dihentikan.");
    } else if (act === "read-page") {
      this.readCurrentPage();
    } else if (act === "listen-target") {
      const target = this.targetInput.value.trim();
      if (!target) {
        this.host.toast("Tulis kalimat target dulu");
        this.targetInput.focus();
        return;
      }
      void this.playText(target);
    } else if (act === "record") {
      void this.toggleRecord();
    } else if (act === "play-phrase") {
      if (en) void this.playText(en);
    } else if (act === "practice-phrase") {
      if (!en) return;
      this.targetInput.value = en;
      this.practiceCardEl.scrollIntoView({ block: "center", behavior: "smooth" });
      this.setStatus("Kalimat target siap. Tekan 🎤 Mulai rekam, atau 🔊 Contoh untuk mendengar.");
    }
  }

  toggle(): void {
    if (this.panel.hidden) this.open();
    else this.close();
  }

  open(): void {
    if (!this.panel.hidden) {
      this.refreshPage();
      return;
    }
    this.panel.hidden = false;
    this.toggleBtn.classList.add("on");
    this.toggleBtn.setAttribute("aria-expanded", "true");
    this.refreshPage();
  }

  close(): void {
    this.panel.hidden = true;
    this.toggleBtn.classList.remove("on");
    this.toggleBtn.setAttribute("aria-expanded", "false");
    this.stopPlayback();
    this.cancelRecording();
  }

  /** Re-reads the active page title, detected English sentence count and engine availability. */
  refreshPage(): void {
    const page = this.host.getPage();
    const lines = page ? englishLinesFromBlocks(page.blocks) : [];
    const title = page?.title.trim() ?? "";
    const suffix = `${lines.length} kalimat Inggris`;
    this.pageTitleEl.textContent = page ? `${title || "Tanpa judul"} · ${suffix}` : "Belum ada halaman terbuka";
    const hasKey = Boolean(getGroqKey());
    this.engineEl.textContent = hasKey
      ? "Mesin: Groq Orpheus (suara natural) + Whisper untuk transkripsi. API key dipakai dari pengaturan ✨ Tanya AI."
      : "Mesin: suara bawaan browser. Isi API key Groq di ✨ Tanya AI untuk suara natural dan transkripsi rekaman.";
  }

  /** Opens the panel and reads the given text (used by the editor 🔊 format button). */
  openAndSpeak(text: string): void {
    this.open();
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean) void this.playText(clean);
  }

  private setStatus(message: string, kind: StatusKind = ""): void {
    this.statusEl.textContent = message;
    this.statusEl.className = `voice-status${kind ? ` ${kind}` : ""}`;
  }

  private readCurrentPage(): void {
    const page = this.host.getPage();
    const lines = page ? englishLinesFromBlocks(page.blocks) : [];
    if (lines.length === 0) {
      this.setStatus(
        page
          ? "Tidak ada kalimat bahasa Inggris di halaman ini. Buka halaman materi atau pilih frasa di bawah."
          : "Buka halaman materi dulu untuk mendengarkan isinya.",
        "error",
      );
      return;
    }
    this.setStatus(`Membacakan ${lines.length} kalimat dari halaman ini…`);
    void this.playText(lines.join(" "));
  }

  // ------------------------------------------------------------------ TTS

  private canBrowserSpeak(): boolean {
    return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
  }

  private stopPlayback(): void {
    this.ttsSeq++;
    this.stopCurrentAudio?.();
    this.stopCurrentAudio = null;
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
      } catch {
        /* ignore */
      }
      this.currentAudio = null;
    }
    if (this.canBrowserSpeak()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
  }

  private async playText(text: string): Promise<void> {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return;
    this.stopPlayback();
    const seq = ++this.ttsSeq;
    const chunks = chunkForTts(clean, MAX_TTS_CHARS);
    if (chunks.length === 0) return;
    const hasKey = Boolean(getGroqKey());
    if (!hasKey && !this.canBrowserSpeak()) {
      this.setStatus("Suara tidak tersedia di perangkat ini. Isi API key Groq di ✨ Tanya AI untuk TTS.", "error");
      return;
    }
    this.setStatus(`Menyiapkan suara (${chunks.length} bagian)…`);
    let usedBrowser = !hasKey;
    let groqDead = !hasKey;
    for (const chunk of chunks) {
      if (seq !== this.ttsSeq) return;
      let played = false;
      if (!groqDead) {
        try {
          const url = await this.groqAudio(chunk);
          if (seq !== this.ttsSeq) return;
          await this.playAudioUrl(url, seq);
          played = true;
        } catch (err) {
          if (seq !== this.ttsSeq) return;
          groqDead = true;
          if (this.canBrowserSpeak()) {
            usedBrowser = true;
            this.setStatus(`Groq TTS: ${describeVoiceError(err)} — beralih ke suara browser…`, "error");
          } else {
            this.setStatus(`Groq TTS gagal: ${describeVoiceError(err)}`, "error");
            return;
          }
        }
      }
      if (played) continue;
      if (seq !== this.ttsSeq) return;
      if (!this.canBrowserSpeak()) {
        this.setStatus("Suara browser tidak tersedia di perangkat ini.", "error");
        return;
      }
      await this.playBrowser(chunk, seq);
    }
    if (seq !== this.ttsSeq) return;
    this.setStatus(usedBrowser ? "Selesai (suara browser)." : "Selesai.", "ok");
  }

  private async groqAudio(text: string): Promise<string> {
    const key = getGroqKey();
    const voice = this.voiceSelect.value || "autumn";
    const cacheKey = `${voice}|${text}`;
    const cached = this.audioCache.get(cacheKey);
    if (cached) return cached;
    const res = await fetch(GROQ_TTS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: TTS_MODEL, input: text, voice, response_format: "wav" }),
    });
    if (!res.ok) {
      let msg = `Groq TTS gagal (${res.status})`;
      try {
        const data = (await res.json()) as { error?: { message?: string } };
        if (data.error?.message) msg = data.error.message;
      } catch {
        /* keep generic message */
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    this.audioCache.set(cacheKey, url);
    if (this.audioCache.size > 80) {
      const oldest = this.audioCache.keys().next().value;
      if (oldest !== undefined) {
        const oldUrl = this.audioCache.get(oldest);
        this.audioCache.delete(oldest);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
      }
    }
    return url;
  }

  private playAudioUrl(url: string, seq: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (seq !== this.ttsSeq) {
        resolve();
        return;
      }
      const audio = new Audio(url);
      this.currentAudio = audio;
      let done = false;
      const finish = (err?: Error): void => {
        if (done) return;
        done = true;
        if (this.currentAudio === audio) this.currentAudio = null;
        if (this.stopCurrentAudio === stop) this.stopCurrentAudio = null;
        if (err) reject(err);
        else resolve();
      };
      const stop = (): void => finish();
      this.stopCurrentAudio = stop;
      audio.onended = () => finish();
      audio.onerror = () => finish(new Error("Audio tidak dapat diputar"));
      audio.play().catch((e: unknown) => finish(e instanceof Error ? e : new Error("Pemutaran diblokir")));
    });
  }

  private playBrowser(text: string, seq: number): Promise<void> {
    return new Promise<void>((resolve) => {
      if (seq !== this.ttsSeq || !this.canBrowserSpeak()) {
        resolve();
        return;
      }
      const synth = window.speechSynthesis;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      utterance.rate = 0.95;
      const voices = synth.getVoices();
      const preferred =
        voices.find((v) => v.lang === "en-US" && /google|natural|samantha|aria|jenny/i.test(v.name)) ??
        voices.find((v) => v.lang === "en-US") ??
        voices.find((v) => v.lang.toLowerCase().startsWith("en"));
      if (preferred) utterance.voice = preferred;
      let done = false;
      let guard = 0;
      const finish = (): void => {
        if (done) return;
        done = true;
        window.clearTimeout(guard);
        resolve();
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      guard = window.setTimeout(finish, Math.max(4000, text.length * 100));
      try {
        synth.speak(utterance);
      } catch {
        finish();
      }
    });
  }

  // ------------------------------------------------------------------ speaking practice

  private setRecordingUi(recording: boolean): void {
    this.recordBtn.classList.toggle("recording", recording);
    this.recordBtn.textContent = recording ? "⏹ Selesai rekam" : "🎤 Mulai rekam";
  }

  private async toggleRecord(): Promise<void> {
    if (this.recState === "recording") {
      this.stopRecording();
      return;
    }
    if (this.recState !== "idle") return;
    const target = this.targetInput.value.trim();
    if (!target) {
      this.host.toast("Pilih kalimat atau tulis target kalimat dulu");
      this.targetInput.focus();
      return;
    }
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function" || typeof MediaRecorder === "undefined") {
      this.setStatus("Mikrofon tidak tersedia di perangkat/aplikasi ini.", "error");
      return;
    }
    this.stopPlayback();
    let stream: MediaStream;
    try {
      stream = await mediaDevices.getUserMedia({ audio: true });
    } catch {
      this.setStatus("Izin mikrofon ditolak atau mikrofon tidak tersedia. Aktifkan izin mikrofon lalu coba lagi.", "error");
      return;
    }
    if (this.panel.hidden) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const mime = pickRecorderMime();
    let recorder: MediaRecorder;
    try {
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      this.setStatus("Perekam suara tidak dapat dimulai di perangkat ini.", "error");
      return;
    }
    this.recStream = stream;
    this.recorder = recorder;
    this.recChunks = [];
    this.recTarget = target;
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.recChunks.push(e.data);
    };
    recorder.onstop = () => {
      void this.finishRecording(recorder.mimeType || mime || "audio/webm");
    };
    recorder.start();
    this.recState = "recording";
    this.setRecordingUi(true);
    this.setStatus("Merekam… ucapkan kalimatnya, lalu tekan ⏹ Selesai rekam.");
  }

  private stopRecording(): void {
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.stop();
      } catch {
        /* ignore */
      }
    }
  }

  private resetRecorder(): void {
    this.recorder = null;
    this.recStream?.getTracks().forEach((t) => t.stop());
    this.recStream = null;
    this.recState = "idle";
    this.setRecordingUi(false);
    this.recordBtn.disabled = false;
  }

  private cancelRecording(): void {
    if (this.recState === "transcribing") return;
    if (this.recorder && this.recorder.state !== "inactive") {
      this.recorder.onstop = null;
      try {
        this.recorder.stop();
      } catch {
        /* ignore */
      }
    }
    this.recChunks = [];
    this.resetRecorder();
  }

  private async finishRecording(mime: string): Promise<void> {
    this.recStream?.getTracks().forEach((t) => t.stop());
    this.recStream = null;
    const chunks = this.recChunks;
    this.recChunks = [];
    const blob = new Blob(chunks, { type: mime });
    if (blob.size === 0) {
      this.resetRecorder();
      this.setStatus("Rekaman kosong. Coba lagi.", "error");
      return;
    }
    if (this.recAudioUrl) URL.revokeObjectURL(this.recAudioUrl);
    this.recAudioUrl = URL.createObjectURL(blob);
    this.recAudioEl.src = this.recAudioUrl;
    this.recAudioEl.hidden = false;
    const key = getGroqKey();
    if (!key) {
      this.resetRecorder();
      this.recResultEl.innerHTML = `<div class="voice-result-note">Rekaman siap diputar ulang. Isi API key Groq di ✨ Tanya AI untuk transkripsi otomatis dan skor pengucapan.</div>`;
      this.recResultEl.classList.add("show");
      this.setStatus("Rekaman selesai. Dengarkan ulang dan bandingkan dengan contoh.", "ok");
      return;
    }
    this.recState = "transcribing";
    this.setRecordingUi(false);
    this.recordBtn.disabled = true;
    this.setStatus("Mentranskripsi rekaman dengan Groq Whisper…");
    try {
      const transcript = await this.transcribe(blob, mime, key);
      const target = this.recTarget;
      const result = scoreSpeech(target, transcript);
      this.renderScore(transcript, result);
      this.setStatus(
        result.score >= 85 ? "Mantap! Pengucapan sudah jelas." : "Bandingkan kata yang belum cocok, lalu ulangi rekaman.",
        result.score >= 85 ? "ok" : "",
      );
    } catch (err) {
      this.recResultEl.innerHTML = `<div class="voice-result-note">Gagal transkripsi: ${escapeHtml(describeVoiceError(err))}. Rekaman tetap bisa diputar ulang di bawah.</div>`;
      this.recResultEl.classList.add("show");
      this.setStatus("Transkripsi gagal. Periksa API key / koneksi lalu coba lagi.", "error");
    } finally {
      this.resetRecorder();
    }
  }

  private async transcribe(blob: Blob, mime: string, key: string): Promise<string> {
    const ext = mime.includes("mp4") ? "mp4" : mime.includes("ogg") ? "ogg" : "webm";
    const form = new FormData();
    form.append("file", blob, `latihan.${ext}`);
    form.append("model", STT_MODEL);
    form.append("language", "en");
    form.append("response_format", "json");
    const res = await fetch(GROQ_STT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    });
    if (!res.ok) {
      let msg = `Groq Whisper gagal (${res.status})`;
      try {
        const data = (await res.json()) as { error?: { message?: string } };
        if (data.error?.message) msg = data.error.message;
      } catch {
        /* keep generic message */
      }
      throw new Error(msg);
    }
    const data = (await res.json()) as { text?: string };
    return String(data.text ?? "").trim();
  }

  private renderScore(transcript: string, result: SpeechScore): void {
    const cls = result.score >= 85 ? "good" : result.score >= 60 ? "medium" : "low";
    const missing = result.missing.length
      ? `<div class="voice-missing"><span>Kata yang belum cocok:</span> ${result.missing.map((w) => `<code>${escapeHtml(w)}</code>`).join(" ")}</div>`
      : `<div class="voice-result-note">Semua kata target terdengar.</div>`;
    this.recResultEl.innerHTML = `
      <div class="voice-score-row"><span class="voice-score ${cls}">${result.score}%</span><span class="voice-score-label">${result.matched}/${result.total} kata target cocok</span></div>
      <div class="voice-transcript"><span>Transkrip:</span> ${escapeHtml(transcript || "(tidak ada suara terdeteksi)")}</div>
      ${missing}`;
    this.recResultEl.classList.add("show");
  }

  private renderPhrasebook(): void {
    this.phrasebookEl.innerHTML = PHRASEBOOK.map(
      (cat) => `
      <div class="voice-cat">
        <div class="voice-cat-name">${escapeHtml(cat.name)}</div>
        ${cat.items
          .map(
            (p) => `
          <div class="voice-phrase">
            <div class="voice-phrase-en">${escapeHtml(p.en)}</div>
            <div class="voice-phrase-id">${escapeHtml(p.id)}</div>
            <div class="voice-phrase-actions">
              <button type="button" class="voice-chip" data-voice="play-phrase" data-en="${escapeHtml(p.en)}">🔊 Dengar</button>
              <button type="button" class="voice-chip" data-voice="practice-phrase" data-en="${escapeHtml(p.en)}">🎤 Latih</button>
            </div>
          </div>`,
          )
          .join("")}
      </div>`,
    ).join("");
  }
}
