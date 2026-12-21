import {
  askGroqStream,
  buildAllPagesContext,
  buildPageContext,
  clearGroqKey,
  fetchGroqModels,
  getGroqKey,
  getGroqModel,
  GroqError,
  setGroqKey,
  setGroqModel,
  type ChatMessage,
  type PageContext,
} from "./ai.ts";
import type { Block } from "./api.ts";
import { markdownToBlocks, markdownToHtml } from "./markdown.ts";

export interface ChatHost {
  getContext: () => PageContext | null;
  getAllContext: () => Promise<string>;
  openExternal: (url: string) => void;
  toast: (message: string) => void;
  appendToPage: (blocks: Block[]) => boolean;
  getSelectedText: () => string;
}

type UiRole = "user" | "assistant" | "error";

interface UiMessage {
  role: UiRole;
  content: string;
}

type Scope = "page" | "all";
type AbortReason = "stop" | "switch" | "new" | null;

const SCOPE_KEY = "ennoia.aiScope";

function storageKey(pageId: string | null): string {
  return `ennoia.chat.${pageId ?? "none"}`;
}

const ACTIONS: Array<{ id: string; label: string; title: string; prompt?: string }> = [
  { id: "summary", label: "Ringkas", title: "Ringkas halaman ini", prompt: "Ringkas halaman ini menjadi poin-poin penting yang mudah dipelajari. Sertakan gagasan utama dan detail pendukung yang perlu diingat." },
  { id: "quiz", label: "Kuis", title: "Buat kuis pilihan ganda", prompt: "Buat 5 soal pilihan ganda dari halaman ini. Sertakan kunci jawaban dan pembahasan singkat untuk setiap soal." },
  { id: "flashcard", label: "Flashcard", title: "Buat kartu belajar", prompt: "Buat 8 flashcard dari halaman ini. Format setiap kartu: pertanyaan di satu baris, lalu jawaban singkat di baris berikutnya." },
  { id: "explain", label: "Jelaskan pilihan", title: "Jelaskan teks yang dipilih di halaman" },
];

export class ChatPanel {
  private readonly host: ChatHost;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly contextEl: HTMLElement;
  private readonly scopeBtn: HTMLButtonElement;
  private readonly messagesEl: HTMLElement;
  private readonly form: HTMLFormElement;
  private readonly input: HTMLTextAreaElement;
  private readonly sendBtn: HTMLButtonElement;
  private readonly settingsEl: HTMLElement;
  private readonly chatEl: HTMLElement;
  private readonly keyInput: HTMLInputElement;
  private readonly modelInput: HTMLInputElement;
  private readonly modelsList: HTMLSelectElement;
  private readonly modelsHint: HTMLElement;

  private messages: UiMessage[] = [];
  private pending = false;
  private session = 0;
  private controller: AbortController | null = null;
  private abortReason: AbortReason = null;
  private activePageId: string | null = null;
  private activeKey = storageKey(null);
  private scope: Scope = localStorage.getItem(SCOPE_KEY) === "all" ? "all" : "page";
  private streamingIdx = -1;
  private modelsFor = "";

  constructor(host: ChatHost, toggleBtn: HTMLButtonElement) {
    this.host = host;
    this.toggleBtn = toggleBtn;

    const panel = document.createElement("aside");
    panel.id = "ai-panel";
    panel.className = "ai-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Tanya Ennoia");
    panel.innerHTML = `
      <header class="ai-head">
        <div class="ai-title"><span>✨</span> Tanya Ennoia</div>
        <div class="ai-head-actions">
          <button type="button" class="icon-btn" data-ai="new" title="Percakapan baru" aria-label="Percakapan baru">⟲</button>
          <button type="button" class="icon-btn" data-ai="settings" title="Pengaturan" aria-label="Pengaturan">⚙</button>
          <button type="button" class="icon-btn" data-ai="close" title="Tutup" aria-label="Tutup">✕</button>
        </div>
      </header>
      <div class="ai-context-row">
        <div class="ai-context" id="ai-context"></div>
        <button type="button" class="ai-scope" id="ai-scope" title="Pilih konteks yang dikirim ke AI"></button>
      </div>
      <div class="ai-chat" id="ai-chat">
        <div class="ai-actions" id="ai-actions">
          ${ACTIONS.map((a) => `<button type="button" class="ai-chip" data-ai-action="${a.id}" title="${a.title}">${a.label}</button>`).join("")}
        </div>
        <div class="ai-messages" id="ai-messages" role="log" aria-live="polite"></div>
        <form class="ai-composer" id="ai-form">
          <textarea id="ai-input" rows="1" placeholder="Tanyakan apa saja…" spellcheck="false"></textarea>
          <button type="submit" class="ai-send" title="Kirim" aria-label="Kirim">↑</button>
        </form>
      </div>
      <div class="ai-settings" id="ai-settings" hidden>
        <label class="ai-label" for="ai-key">API key Groq</label>
        <input id="ai-key" class="ai-field" type="password" placeholder="gsk_…" autocomplete="off" spellcheck="false" />
        <label class="ai-label" for="ai-model">Model</label>
        <input id="ai-model" class="ai-field" type="text" placeholder="Ketik nama model Groq" autocomplete="off" spellcheck="false" />
        <select id="ai-models" class="ai-model-list" size="5" aria-label="Daftar model Groq" hidden></select>
        <p class="ai-hint" id="ai-models-hint"></p>
        <div class="ai-settings-row">
          <button type="button" class="ai-save" id="ai-save">Simpan</button>
          <button type="button" class="ghost-btn" id="ai-clear">Hapus kunci</button>
          <button type="button" class="ghost-btn" id="ai-load-models">Muat daftar model</button>
        </div>
        <p class="ai-hint">Buat kunci gratis di
          <button type="button" class="ai-link" id="ai-console">console.groq.com/keys</button>.
          Kunci disimpan lokal di perangkat ini dan hanya dikirim ke api.groq.com.</p>
        <button type="button" class="ai-back" id="ai-back">← Kembali ke percakapan</button>
      </div>`;
    document.getElementById("app")?.appendChild(panel);
    this.panel = panel;

    this.contextEl = this.q("#ai-context");
    this.scopeBtn = this.q<HTMLButtonElement>("#ai-scope");
    this.messagesEl = this.q("#ai-messages");
    this.form = this.q<HTMLFormElement>("#ai-form");
    this.input = this.q<HTMLTextAreaElement>("#ai-input");
    this.sendBtn = this.q<HTMLButtonElement>(".ai-send");
    this.settingsEl = this.q("#ai-settings");
    this.chatEl = this.q("#ai-chat");
    this.keyInput = this.q<HTMLInputElement>("#ai-key");
    this.modelInput = this.q<HTMLInputElement>("#ai-model");
    this.modelsList = this.q<HTMLSelectElement>("#ai-models");
    this.modelsHint = this.q("#ai-models-hint");

    this.toggleBtn.addEventListener("click", () => this.toggle());
    this.q('[data-ai="close"]').addEventListener("click", () => this.close());
    this.q('[data-ai="new"]').addEventListener("click", () => this.newConversation());
    this.q('[data-ai="settings"]').addEventListener("click", () => this.openSettings());
    this.q("#ai-save").addEventListener("click", () => this.saveSettings());
    this.q("#ai-clear").addEventListener("click", () => this.clearSettings());
    this.q("#ai-load-models").addEventListener("click", () => void this.loadModels(true));
    this.q("#ai-console").addEventListener("click", () => this.host.openExternal("https://console.groq.com/keys"));
    this.q("#ai-back").addEventListener("click", () => this.showSettings(false));
    this.modelsList.addEventListener("change", () => {
      if (this.modelsList.value) this.modelInput.value = this.modelsList.value;
    });
    this.modelInput.addEventListener("input", () => this.syncModelSelection());
    this.keyInput.addEventListener("input", () => {
      if (this.modelsFor && this.keyInput.value.trim() !== this.modelsFor) {
        this.modelsFor = "";
        this.modelsList.innerHTML = "";
        this.modelsList.hidden = true;
        this.modelsHint.textContent = "";
      }
    });
    this.scopeBtn.addEventListener("click", () => this.toggleScope());
    this.q("#ai-actions").addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-ai-action]");
      if (btn?.dataset.aiAction) void this.runAction(btn.dataset.aiAction);
    });
    this.q("#ai-actions").addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement).closest(".ai-chip")) e.preventDefault();
    });

    this.messagesEl.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-ai-msg]");
      if (!btn) return;
      const row = btn.closest<HTMLElement>(".ai-msg");
      const idx = Number(row?.dataset.idx);
      const message = this.messages[idx];
      if (!message || message.role !== "assistant") return;
      if (btn.dataset.aiMsg === "copy") {
        void this.copyText(message.content);
      } else if (btn.dataset.aiMsg === "insert") {
        const ok = this.host.appendToPage(markdownToBlocks(message.content));
        this.host.toast(ok ? "Jawaban disisipkan ke halaman" : "Buka halaman yang tidak terkunci untuk menyisipkan jawaban");
      }
    });

    this.form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (this.pending) {
        this.stop();
        return;
      }
      void this.sendText(this.input.value);
    });
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (!this.pending) void this.sendText(this.input.value);
      }
    });
    this.input.addEventListener("input", () => this.autoGrow());

    this.refreshContext();
    this.render();
  }

  private q<T extends HTMLElement>(selector: string): T {
    return this.panel.querySelector(selector) as T;
  }

  toggle(): void {
    if (this.panel.hidden) this.open();
    else this.close();
  }

  private open(): void {
    this.panel.hidden = false;
    this.toggleBtn.classList.add("on");
    this.toggleBtn.setAttribute("aria-expanded", "true");
    this.refreshContext();
    if (!getGroqKey()) {
      this.showSettings(true);
      this.keyInput.focus();
      return;
    }
    this.showSettings(false);
    this.render();
    this.scrollToEnd();
    this.input.focus();
  }

  private close(): void {
    this.panel.hidden = true;
    this.toggleBtn.classList.remove("on");
    this.toggleBtn.setAttribute("aria-expanded", "false");
  }

  private showSettings(show: boolean): void {
    this.settingsEl.hidden = !show;
    this.chatEl.hidden = show;
    if (!show) {
      this.render();
      this.input.focus();
      return;
    }
    this.keyInput.value = getGroqKey();
    this.modelInput.value = getGroqModel();
    this.modelsHint.textContent = "";
    this.syncModelSelection();
    const key = getGroqKey();
    if (key) void this.loadModels(false);
  }

  private syncModelSelection(): void {
    const value = this.modelInput.value.trim();
    const match = Array.from(this.modelsList.options).find((o) => o.value === value);
    if (match) match.selected = true;
    else this.modelsList.selectedIndex = -1;
  }

  private async loadModels(manual: boolean): Promise<void> {
    const key = this.keyInput.value.trim() || getGroqKey();
    if (!key) {
      if (manual) this.modelsHint.textContent = "Isi API key dulu untuk memuat daftar model.";
      return;
    }
    if (!manual && this.modelsFor === key && this.modelsList.options.length > 0) {
      this.modelsList.hidden = false;
      this.syncModelSelection();
      this.modelsHint.textContent = `${this.modelsList.options.length} model tersedia — pilih dari daftar atau ketik nama model.`;
      return;
    }
    this.modelsHint.textContent = "Memuat daftar model…";
    const ids = await fetchGroqModels(key);
    if (this.keyInput.value.trim() !== key && getGroqKey() !== key) return;
    if (ids.length === 0) {
      this.modelsList.innerHTML = "";
      this.modelsList.hidden = true;
      this.modelsHint.textContent =
        "Daftar model tidak dapat dimuat (periksa kunci atau koneksi). Kamu tetap bisa mengetik nama model.";
      return;
    }
    this.modelsFor = key;
    this.modelsList.innerHTML = ids
      .map((id) => `<option value="${id.replace(/"/g, "&quot;")}">${id.replace(/</g, "&lt;")}</option>`)
      .join("");
    this.modelsList.hidden = false;
    this.syncModelSelection();
    this.modelsHint.textContent = `${ids.length} model tersedia — pilih dari daftar atau ketik nama model.`;
  }

  private openSettings(): void {
    this.showSettings(this.settingsEl.hidden);
  }

  private saveSettings(): void {
    const key = this.keyInput.value.trim();
    if (!key) {
      this.host.toast("Kunci API Groq belum diisi");
      return;
    }
    const changed = key !== getGroqKey();
    setGroqKey(key);
    setGroqModel(this.modelInput.value);
    this.showSettings(false);
    this.host.toast("Pengaturan AI disimpan");
    if (changed) this.render();
  }

  private clearSettings(): void {
    clearGroqKey();
    this.keyInput.value = "";
    this.host.toast("Kunci API dihapus");
  }

  private newConversation(): void {
    this.abortReason = "new";
    this.controller?.abort();
    this.session++;
    this.pending = false;
    this.controller = null;
    this.streamingIdx = -1;
    this.messages = [];
    this.clearStored();
    this.setPendingUi(false);
    this.setTyping(false);
    if (getGroqKey()) this.showSettings(false);
    this.render();
    this.scrollToEnd();
    if (!this.settingsEl.hidden) return;
    this.input.focus();
  }

  private toggleScope(): void {
    this.scope = this.scope === "page" ? "all" : "page";
    localStorage.setItem(SCOPE_KEY, this.scope);
    this.updateLabels();
    this.host.toast(this.scope === "all" ? "Konteks: semua halaman" : "Konteks: halaman yang terbuka");
  }

  /** Reloads the right chat history when the open page changes and refreshes labels. */
  refreshContext(): void {
    const pageId = this.host.getContext()?.id ?? null;
    if (pageId !== this.activePageId || (this.activeKey === storageKey(null) && pageId !== null)) {
      if (this.pending) {
        this.abortReason = "switch";
        this.controller?.abort();
        this.session++;
        this.pending = false;
        this.controller = null;
        this.streamingIdx = -1;
        this.saveStored(this.activeKey, this.messages);
        this.setPendingUi(false);
        this.setTyping(false);
      }
      this.activePageId = pageId;
      this.activeKey = storageKey(pageId);
      this.messages = this.loadStored(this.activeKey);
      this.render();
      this.scrollToEnd();
    }
    this.updateLabels();
  }

  private updateLabels(): void {
    const context = this.host.getContext();
    if (this.scope === "all") {
      this.contextEl.textContent = "Konteks: Semua halaman";
      this.contextEl.title = "Semua halaman yang tidak ada di sampah dikirim sebagai konteks";
      this.scopeBtn.textContent = "📚 Semua";
      this.scopeBtn.title = "Ganti ke konteks halaman yang terbuka";
      this.input.placeholder = "Tanya tentang semua catatanmu…";
      return;
    }
    this.contextEl.textContent = context
      ? `Konteks: ${context.title.trim() || "Tanpa judul"}`
      : "Tanpa halaman terbuka — tanya bebas";
    this.contextEl.title = context?.title ?? "";
    this.scopeBtn.textContent = "📄 Halaman ini";
    this.scopeBtn.title = "Ganti ke konteks semua halaman";
    this.input.placeholder = context ? "Tanya tentang halaman ini…" : "Tanyakan apa saja…";
  }

  private autoGrow(): void {
    this.input.style.height = "auto";
    this.input.style.height = `${Math.min(this.input.scrollHeight, 140)}px`;
  }

  private scrollToEnd(): void {
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  private setPendingUi(pending: boolean): void {
    this.sendBtn.textContent = pending ? "■" : "↑";
    this.sendBtn.title = pending ? "Hentikan jawaban" : "Kirim";
    this.sendBtn.setAttribute("aria-label", this.sendBtn.title);
    this.sendBtn.classList.toggle("stop", pending);
  }

  private setTyping(on: boolean): void {
    this.messagesEl.querySelector(".ai-typing")?.remove();
    if (!on) return;
    const el = document.createElement("div");
    el.className = "ai-typing";
    el.textContent = "Mengetik…";
    this.messagesEl.appendChild(el);
    this.scrollToEnd();
  }

  private render(): void {
    this.messagesEl.innerHTML = "";
    if (this.messages.length === 0) {
      const empty = document.createElement("div");
      empty.className = "ai-empty";
      empty.textContent =
        "Tanyakan apa saja tentang halaman ini. Jawaban dibuat oleh Groq dan bisa salah — periksa kembali. Gunakan tombol cepat di atas untuk ringkasan, kuis, atau flashcard.";
      if (!getGroqKey()) {
        const setup = document.createElement("button");
        setup.type = "button";
        setup.className = "ai-setup";
        setup.textContent = "Atur API key Groq";
        setup.addEventListener("click", () => this.showSettings(true));
        empty.appendChild(document.createElement("br"));
        empty.appendChild(setup);
      }
      this.messagesEl.appendChild(empty);
      return;
    }
    this.messages.forEach((message, idx) => {
      const streaming = this.pending && idx === this.streamingIdx;
      const row = document.createElement("div");
      row.className = `ai-msg ${message.role}${streaming ? " streaming" : ""}`;
      row.dataset.idx = String(idx);
      const contentWrap = document.createElement("div");
      contentWrap.className = "ai-content";
      const bubble = document.createElement("div");
      bubble.className = "ai-bubble";
      if (message.role === "assistant") {
        if (message.content) {
          if (streaming) bubble.textContent = message.content;
          else bubble.innerHTML = markdownToHtml(message.content);
        }
      } else {
        bubble.textContent = message.content;
      }
      contentWrap.appendChild(bubble);
      if (message.role === "assistant" && message.content && !streaming) {
        const actions = document.createElement("div");
        actions.className = "ai-msg-actions";
        actions.innerHTML = `<button type="button" class="ai-msg-btn" data-ai-msg="copy">Salin</button><button type="button" class="ai-msg-btn" data-ai-msg="insert">Sisipkan ke halaman</button>`;
        contentWrap.appendChild(actions);
      }
      row.appendChild(contentWrap);
      this.messagesEl.appendChild(row);
    });
  }

  private onDelta(idx: number, chunk: string): void {
    const message = this.messages[idx];
    if (!message) return;
    const first = message.content === "";
    message.content += chunk;
    if (first) this.setTyping(false);
    const bubble = this.messagesEl.querySelector<HTMLElement>(`.ai-msg[data-idx="${idx}"] .ai-bubble`);
    if (bubble) bubble.textContent = message.content;
    this.scrollToEnd();
  }

  private async runAction(id: string): Promise<void> {
    if (this.pending) return;
    if (id === "explain") {
      const selected = this.host.getSelectedText().trim();
      if (!selected) {
        this.host.toast("Pilih teks di halaman dulu untuk dijelaskan");
        return;
      }
      await this.sendText(`Jelaskan bagian berikut dengan bahasa yang sederhana dan beri contoh bila perlu:\n\n"${selected.slice(0, 1500)}"`);
      return;
    }
    const action = ACTIONS.find((a) => a.id === id);
    if (!action?.prompt) return;
    if (this.scope === "page" && !this.host.getContext()) {
      this.host.toast("Buka halaman dulu atau pilih konteks Semua halaman");
      return;
    }
    await this.sendText(action.prompt);
  }

  private async sendText(rawText: string): Promise<void> {
    if (this.pending) return;
    const text = rawText.trim();
    if (!text) return;
    const key = getGroqKey();
    if (!key) {
      this.showSettings(true);
      this.host.toast("Atur API key Groq dulu");
      return;
    }

    this.input.value = "";
    this.autoGrow();
    this.messages.push({ role: "user", content: text });
    const history: ChatMessage[] = this.messages
      .filter((m): m is UiMessage & { role: "user" | "assistant" } => m.role !== "error" && m.content.trim() !== "")
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));
    this.messages.push({ role: "assistant", content: "" });
    const idx = this.messages.length - 1;
    this.streamingIdx = idx;

    this.pending = true;
    this.abortReason = null;
    const session = ++this.session;
    this.controller = new AbortController();
    this.setPendingUi(true);
    this.persistCurrent();
    this.render();
    this.setTyping(true);
    this.scrollToEnd();

    let context = "";
    try {
      if (this.scope === "all") context = await this.host.getAllContext();
      else context = buildPageContext(this.host.getContext());
      if (session !== this.session) return;
      const answer = await askGroqStream({
        key,
        model: getGroqModel(),
        messages: history,
        context,
        signal: this.controller.signal,
        onDelta: (chunk) => {
          if (session === this.session) this.onDelta(idx, chunk);
        },
      });
      if (session !== this.session) return;
      this.messages[idx].content = answer;
    } catch (error) {
      if (session !== this.session) return;
      const g = error instanceof GroqError
        ? error
        : new GroqError(error instanceof Error ? error.message : "Gagal menghubungi Groq.");
      if (g.status === -2) {
        if (!this.messages[idx]?.content.trim()) this.messages.splice(idx, 1);
        if (this.abortReason === "stop") this.host.toast("Jawaban dihentikan");
      } else if (!this.messages[idx]?.content.trim()) {
        this.messages.splice(idx, 1);
        this.messages.push({ role: "error", content: g.message });
      } else {
        this.messages.push({ role: "error", content: g.message });
      }
    } finally {
      if (session === this.session) {
        this.pending = false;
        this.controller = null;
        this.streamingIdx = -1;
        this.setPendingUi(false);
        this.setTyping(false);
        this.persistCurrent();
        this.render();
        this.scrollToEnd();
        this.input.focus();
      }
    }
  }

  private stop(): void {
    if (!this.pending) return;
    this.abortReason = "stop";
    this.controller?.abort();
  }

  private async copyText(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.host.toast("Jawaban disalin");
    } catch {
      this.host.toast("Gagal menyalin jawaban");
    }
  }

  // ---------------------------------------------------------------- history storage

  private loadStored(key: string): UiMessage[] {
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((m): m is UiMessage => {
          const item = m as Partial<UiMessage>;
          return (
            (item.role === "user" || item.role === "assistant" || item.role === "error") &&
            typeof item.content === "string" &&
            item.content.trim() !== ""
          );
        })
        .slice(-60)
        .map((m) => ({ role: m.role, content: m.content }));
    } catch {
      return [];
    }
  }

  private saveStored(key: string, messages: UiMessage[]): void {
    const clean = messages.filter((m) => m.content.trim() !== "").slice(-60);
    try {
      if (clean.length === 0) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(clean));
    } catch {
      /* storage full or unavailable */
    }
  }

  private persistCurrent(): void {
    this.saveStored(this.activeKey, this.messages);
  }

  private clearStored(): void {
    try {
      localStorage.removeItem(this.activeKey);
    } catch {
      /* ignore */
    }
  }
}

/** Used by the host to build the "all pages" context from page data. */
export function allPagesContext(pages: PageContext[]): string {
  return buildAllPagesContext(pages);
}
