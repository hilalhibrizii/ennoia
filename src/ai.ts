import type { Block } from "./api.ts";

export const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
export const MODELS_URL = "https://api.groq.com/openai/v1/models";
export const DEFAULT_MODEL = "llama-3.3-70b-versatile";
const KEY_STORAGE = "ennoia.groqKey";
const MODEL_STORAGE = "ennoia.groqModel";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface PageContext {
  id?: string;
  title: string;
  blocks: Block[];
}

export class GroqError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export function getGroqKey(): string {
  return localStorage.getItem(KEY_STORAGE)?.trim() ?? "";
}

export function setGroqKey(key: string): void {
  localStorage.setItem(KEY_STORAGE, key.trim());
}

export function clearGroqKey(): void {
  localStorage.removeItem(KEY_STORAGE);
}

export function getGroqModel(): string {
  return localStorage.getItem(MODEL_STORAGE)?.trim() || DEFAULT_MODEL;
}

export function setGroqModel(model: string): void {
  localStorage.setItem(MODEL_STORAGE, model.trim() || DEFAULT_MODEL);
}

function plainText(html: string): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, "\n"), "text/html");
  return (doc.body.textContent ?? "").replace(/\u00a0/g, " ").trim();
}

function jsonText(content: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(content) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Turns the open page into plain text for the model, capped to keep the prompt small. */
export function buildPageContext(context: PageContext | null, limit = 6000): string {
  if (!context) return "";
  const lines: string[] = [];
  for (const block of context.blocks) {
    if (block.type === "divider") {
      lines.push("---");
      continue;
    }
    if (block.type === "page") {
      lines.push("[sub-halaman]");
      continue;
    }
    let text = "";
    if (block.type === "code") text = block.content.trim();
    else if (block.type === "table") {
      const rows = (jsonText(block.content)?.rows as string[][] | undefined) ?? [];
      text = Array.isArray(rows) ? rows.map((r) => (Array.isArray(r) ? r.join(" | ") : "")).join("\n").trim() : "";
    } else if (block.type === "file") {
      text = String(jsonText(block.content)?.name ?? "").trim();
    } else if (block.type === "image") {
      text = "[gambar]";
    } else if (block.type === "date") {
      text = block.content.trim();
    } else {
      text = plainText(block.content);
    }
    if (!text) continue;
    const indent = "  ".repeat(Math.min(block.depth, 4));
    if (block.type === "bulleted") lines.push(`${indent}- ${text}`);
    else if (block.type === "numbered") lines.push(`${indent}1. ${text}`);
    else if (block.type === "todo") lines.push(`${indent}[${block.checked ? "x" : " "}] ${text}`);
    else if (block.type === "quote" || block.type === "callout") lines.push(`${indent}> ${text}`);
    else if (block.type === "code") lines.push("```" + (block.lang || "") + "\n" + text + "\n```");
    else if (block.type === "toggle") lines.push(`${indent}▸ ${text}`);
    else lines.push(`${indent}${text}`);
  }
  const body = lines.join("\n").trim();
  const joined = `Judul halaman: ${context.title.trim() || "Tanpa judul"}\n\nIsi halaman:\n${body || "(kosong)"}`;
  return joined.length > limit ? `${joined.slice(0, limit)}\n…(dipotong)` : joined;
}

/** Combines several pages into one capped context (used for "Semua halaman"). */
export function buildAllPagesContext(pages: PageContext[], limit = 12000): string {
  if (pages.length === 0) return "";
  const joined = pages.map((page) => buildPageContext(page, 2500)).join("\n\n---\n\n");
  return joined.length > limit ? `${joined.slice(0, limit)}\n…(dipotong)` : joined;
}

function systemPrompt(context: string): string {
  return `Kamu "Ennoia", asisten belajar berbahasa Indonesia yang ramah, jelas, dan ringkas.
Aturan:
- Jawab dalam bahasa Indonesia, kecuali pengguna memakai bahasa lain.
- Markdown ringan diperbolehkan: **tebal**, daftar berpoin/bernomor, blok kode dengan \`\`\`, dan judul ##. Jangan menulis HTML.
- Utamakan penjelasan singkat, lalu beri contoh kecil bila membantu.
- Jika konteks halaman relevan, rujuk isinya. Jika tidak, jawab dengan pengetahuan umum.
- Jangan mengarang fakta. Jika tidak yakin, katakan bahwa kamu tidak yakin.
Konteks halaman yang sedang dibuka pengguna:
${context || "(tidak ada halaman terbuka)"}`;
}

interface GroqResponse {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string };
}

async function errorFromResponse(res: Response): Promise<GroqError> {
  let apiMessage = "";
  try {
    const data = (await res.json()) as GroqResponse;
    apiMessage = data.error?.message?.trim() ?? "";
  } catch {
    apiMessage = "";
  }
  if (res.status === 401 || res.status === 403) {
    return new GroqError("Kunci API Groq tidak valid atau tidak punya akses. Periksa di Pengaturan.", res.status);
  }
  if (res.status === 429) {
    return new GroqError("Batas penggunaan Groq tercapai. Tunggu sebentar lalu coba lagi.", res.status);
  }
  if (res.status === 400) {
    return new GroqError(
      apiMessage ? `Groq menolak permintaan: ${apiMessage}` : "Groq menolak permintaan. Periksa nama model di Pengaturan.",
      res.status,
    );
  }
  if (res.status >= 500) {
    return new GroqError("Server Groq sedang bermasalah. Coba lagi nanti.", res.status);
  }
  return new GroqError(apiMessage ? `Groq: ${apiMessage}` : `Groq mengembalikan kesalahan (${res.status}).`, res.status);
}

function buildBody(options: { model: string; messages: ChatMessage[]; context: string }, stream: boolean): string {
  return JSON.stringify({
    model: options.model,
    temperature: 0.4,
    max_tokens: 1024,
    stream,
    messages: [
      { role: "system", content: systemPrompt(options.context) },
      ...options.messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  });
}

export interface AskOptions {
  key: string;
  model: string;
  messages: ChatMessage[];
  context: string;
}

/** Non-streaming request. Kept for callers that only need the final text. */
export async function askGroq(options: AskOptions): Promise<string> {
  return askGroqStream(options);
}

interface StreamChunk {
  choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
  error?: { message?: string };
}

/** Streams a chat completion; resolves with the complete answer. Falls back to JSON responses. */
export async function askGroqStream(
  options: AskOptions & { signal?: AbortSignal; onDelta?: (chunk: string) => void },
): Promise<string> {
  const timeoutSignal = AbortSignal.timeout(60_000);
  const signal = options.signal ? AbortSignal.any([timeoutSignal, options.signal]) : timeoutSignal;
  let res: Response;
  try {
    res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${options.key}`,
      },
      body: buildBody(options, true),
      signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw new GroqError("Permintaan dihentikan.", -2);
    if (timeoutSignal.aborted || (error instanceof DOMException && error.name === "TimeoutError")) {
      throw new GroqError("Groq tidak merespons dalam 60 detik. Coba lagi.");
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new GroqError("Permintaan dibatalkan.");
    }
    throw new GroqError("Tidak dapat terhubung ke Groq. Periksa koneksi internet.");
  }

  if (!res.ok) throw await errorFromResponse(res);

  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("text/event-stream") || !res.body) {
    let data: GroqResponse | null = null;
    try {
      data = (await res.json()) as GroqResponse;
    } catch {
      data = null;
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.trim() === "") {
      throw new GroqError("Groq mengembalikan jawaban kosong. Coba lagi.");
    }
    const answer = content.trim();
    options.onDelta?.(answer);
    return answer;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  const handleLine = (line: string): boolean => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return true;
    const payload = trimmed.slice(5).trim();
    if (!payload) return true;
    if (payload === "[DONE]") return false;
    let chunk: StreamChunk;
    try {
      chunk = JSON.parse(payload) as StreamChunk;
    } catch {
      return true;
    }
    if (chunk.error?.message) throw new GroqError(`Groq: ${chunk.error.message}`);
    const delta = chunk.choices?.[0]?.delta?.content;
    if (typeof delta === "string" && delta.length > 0) {
      full += delta;
      options.onDelta?.(delta);
    }
    return true;
  };

  try {
    let done = false;
    while (!done) {
      const { value, done: eof } = await reader.read();
      if (eof) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (!handleLine(line)) {
          done = true;
          break;
        }
        newline = buffer.indexOf("\n");
      }
    }
    if (!done && buffer.trim()) handleLine(buffer);
  } catch (error) {
    if (options.signal?.aborted) throw new GroqError("Permintaan dihentikan.", -2);
    if (error instanceof GroqError) throw error;
    if (timeoutSignal.aborted) throw new GroqError("Groq tidak merespons dalam 60 detik. Coba lagi.");
    throw new GroqError("Koneksi ke Groq terputus saat menerima jawaban.");
  }

  if (full.trim() === "") {
    throw new GroqError("Groq mengembalikan jawaban kosong. Coba lagi.");
  }
  return full;
}

/** Lists available model ids from Groq; returns [] when unavailable. */
export async function fetchGroqModels(key: string): Promise<string[]> {
  try {
    const res = await fetch(MODELS_URL, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    return (data.data ?? [])
      .map((m) => m.id)
      .filter((id): id is string => typeof id === "string" && id.length > 0)
      .sort();
  } catch {
    return [];
  }
}
