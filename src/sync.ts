import { createClient, type RealtimeChannel, type Session, type User } from "@supabase/supabase-js";
import { api, type SyncBundle, type SyncImportStats } from "./api.ts";

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
export const SUPABASE_URL = (env.VITE_SUPABASE_URL ?? "").trim();
export const SUPABASE_PUBLISHABLE_KEY = (env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "").trim();

const E2EE_PASSPHRASE_KEY = "ennoia.e2eePassphrase";

export function getE2eePassphrase(): string {
  return (localStorage.getItem(E2EE_PASSPHRASE_KEY) ?? "").trim();
}

export function setE2eePassphrase(passphrase: string): void {
  const clean = passphrase.trim();
  if (clean) localStorage.setItem(E2EE_PASSPHRASE_KEY, clean);
  else localStorage.removeItem(E2EE_PASSPHRASE_KEY);
}

export function isCloudConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

export const supabase = isCloudConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export interface SyncProgress {
  phase: string;
  percent: number;
}

export interface SyncResult {
  pushedPages: number;
  pushedBlocks: number;
  pulled: SyncImportStats;
  timestamp: number;
}

export function friendlyAuthError(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("invalid login credentials")) return "Email atau kata sandi salah.";
  if (m.includes("already registered")) return "Email sudah terdaftar — silakan klik tab Masuk.";
  if (m.includes("email not confirmed")) return "Akun belum dikonfirmasi — silakan cek inbox/spam emailmu.";
  if (m.includes("password should be at least")) return "Kata sandi minimal 6 karakter.";
  if (m.includes("invalid email") || m.includes("unable to validate email")) return "Format email tidak valid.";
  if (m.includes("rate limit") || m.includes("too many")) return "Terlalu banyak percobaan — tunggu sebentar lalu coba lagi.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Tidak ada koneksi internet.";
  return raw;
}

export async function getAuthSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

export async function signInEmail(email: string, password: string): Promise<{ user: User | null; error?: string }> {
  if (!supabase) return { user: null, error: "Cloud Sync belum dikonfigurasi (.env)." };
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) return { user: null, error: friendlyAuthError(error.message) };
  return { user: data.user };
}

export async function signUpEmail(
  email: string,
  password: string,
): Promise<{ user: User | null; needsConfirm: boolean; error?: string }> {
  if (!supabase) return { user: null, needsConfirm: false, error: "Cloud Sync belum dikonfigurasi (.env)." };
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
  if (error) return { user: null, needsConfirm: false, error: friendlyAuthError(error.message) };
  return { user: data.user, needsConfirm: !data.session };
}

export async function signOutAccount(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

async function fetchAllRows<T>(table: string, userId: string): Promise<T[]> {
  if (!supabase) throw new Error("Cloud Sync belum dikonfigurasi.");
  const pageSize = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq("user_id", userId)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Gagal ambil ${table}: ${error.message}`);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}

async function upsertChunks(
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  if (!supabase || rows.length === 0) return;
  const chunkSize = 250;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).upsert(slice, { onConflict });
    if (error) throw new Error(`Gagal unggah ${table}: ${error.message}`);
    onProgress?.(Math.min(i + slice.length, rows.length), rows.length);
  }
}

export async function syncWithCloud(
  mode: "both" | "push" | "pull",
  onProgress?: (p: SyncProgress) => void,
): Promise<SyncResult> {
  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) throw new Error("Belum masuk ke akun Ennoia Cloud");

  onProgress?.({ phase: "Membaca data lokal…", percent: 8 });
  const local = await api.exportSyncBundle();

  onProgress?.({ phase: "Mengecek data di Cloud…", percent: 18 });
  const [
    rSections,
    rPages,
    rBlocks,
    rComments,
    rRelTypes,
    rRels,
    rCards,
    rPlacements,
    rConfigs,
  ] = await Promise.all([
    fetchAllRows<Record<string, unknown>>("ennoia_sections", userId),
    fetchAllRows<Record<string, unknown>>("ennoia_pages", userId),
    fetchAllRows<Record<string, unknown>>("ennoia_blocks", userId),
    fetchAllRows<Record<string, unknown>>("ennoia_page_comments", userId),
    fetchAllRows<Record<string, unknown>>("ennoia_relation_types", userId),
    fetchAllRows<Record<string, unknown>>("ennoia_relations", userId),
    fetchAllRows<Record<string, unknown>>("ennoia_map_cards", userId),
    fetchAllRows<Record<string, unknown>>("ennoia_map_placements", userId),
    fetchAllRows<Record<string, unknown>>("ennoia_map_configs", userId),
  ]);

  let pushedPages = 0;
  let pushedBlocks = 0;
  const now = Date.now();

  if (mode === "both" || mode === "push") {
    const remotePageUpdated = new Map<string, number>();
    for (const rp of rPages) {
      remotePageUpdated.set(String(rp.id), Number(rp.updated_at ?? 0));
    }

    // Skip pushing default untouched welcome seed pages if cloud already has real pages
    const localOnlySeed =
      rPages.length > 0 &&
      local.pages.length > 0 &&
      local.pages.length <= 2 &&
      local.pages.every((p) => p.title === "Selamat datang di Ennoia" || p.title === "Pintasan & tips");

    if (!localOnlySeed) {
      const pagesToPush = local.pages.filter((p) => {
        if (mode === "push") return true;
        const rTs = remotePageUpdated.get(p.id);
        return rTs === undefined || p.updatedAt > rTs;
      });
      const pushPageIds = new Set(pagesToPush.map((p) => p.id));

      onProgress?.({ phase: "Mengunggah bagian & halaman…", percent: 32 });
      const secRows = local.sections.map((s) => ({
        user_id: userId,
        id: s.id,
        name: s.name,
        position: s.position,
        collapsed: s.collapsed,
        updated_at: now,
        deleted: false,
      }));
      await upsertChunks("ennoia_sections", secRows, "user_id,id");

      const pageRows = pagesToPush.map((p) => ({
        user_id: userId,
        id: p.id,
        parent_id: p.parentId,
        title: p.title,
        icon: p.icon,
        cover: p.cover,
        kind: p.kind,
        props: p.props,
        section_id: p.sectionId ?? "",
        position: p.position,
        favorite: p.favorite,
        locked: p.locked,
        trashed: p.trashed,
        created_at: p.createdAt,
        updated_at: p.updatedAt,
        deleted: false,
      }));
      await upsertChunks("ennoia_pages", pageRows, "user_id,id", (done, total) => {
        onProgress?.({ phase: `Mengunggah halaman ${done}/${total}…`, percent: 35 + Math.round((done / total) * 18) });
      });
      pushedPages = pageRows.length;

      // Replace blocks in cloud for updated pages cleanly
      const blocksToPush = local.blocks.filter((b) => pushPageIds.has(b.pageId));
      const existingRemoteBlockIds = new Set<string>();
      const localBlockIdsForPushed = new Set(blocksToPush.map((b) => b.id));
      const staleRemoteBlockIds: string[] = [];
      for (const rb of rBlocks) {
        const pid = String(rb.page_id ?? "");
        const bid = String(rb.id ?? "");
        if (pushPageIds.has(pid) && !localBlockIdsForPushed.has(bid)) {
          staleRemoteBlockIds.push(bid);
        } else {
          existingRemoteBlockIds.add(bid);
        }
      }
      if (supabase && staleRemoteBlockIds.length > 0) {
        for (let i = 0; i < staleRemoteBlockIds.length; i += 200) {
          await supabase
            .from("ennoia_blocks")
            .delete()
            .eq("user_id", userId)
            .in("id", staleRemoteBlockIds.slice(i, i + 200));
        }
      }

      const e2eePass = getE2eePassphrase();
      const blockRows: Record<string, unknown>[] = [];
      for (const b of blocksToPush) {
        let contentOut = b.content;
        let plainOut = b.plain;
        if (e2eePass && contentOut && !contentOut.startsWith("ennoia-e2ee:v1:")) {
          contentOut = await api.encryptE2eePayload(contentOut, e2eePass);
          plainOut = "";
        }
        blockRows.push({
          user_id: userId,
          id: b.id,
          page_id: b.pageId,
          type: b.type,
          content: contentOut,
          checked: b.checked,
          depth: b.depth,
          ref_id: b.refId,
          position: b.position,
          lang: b.lang,
          collapsed: b.collapsed,
          plain: plainOut,
          meta: b.meta,
          updated_at: now,
          deleted: false,
        });
      }
      await upsertChunks("ennoia_blocks", blockRows, "user_id,id", (done, total) => {
        onProgress?.({ phase: `Mengunggah blok ${done}/${total}…`, percent: 55 + Math.round((done / total) * 22) });
      });
      pushedBlocks = blockRows.length;

      // Comments, Graph relations, map cards & configs
      onProgress?.({ phase: "Menyinkronkan komentar & peta Graph…", percent: 80 });
      await upsertChunks(
        "ennoia_page_comments",
        local.comments.map((c) => ({
          user_id: userId,
          id: c.id,
          page_id: c.pageId,
          author: c.author,
          body: c.body,
          resolved: c.resolved,
          created_at: c.createdAt,
          updated_at: now,
          deleted: false,
        })),
        "user_id,id",
      );
      await upsertChunks(
        "ennoia_relation_types",
        local.relationTypes.map((rt) => ({
          user_id: userId,
          id: rt.id,
          name: rt.name,
          category: rt.category,
          direction: rt.direction,
          line_style: rt.lineStyle,
          color: rt.color,
          position: rt.position,
          updated_at: now,
          deleted: false,
        })),
        "user_id,id",
      );
      await upsertChunks(
        "ennoia_relations",
        local.relations.map((r) => ({
          user_id: userId,
          id: r.id,
          scope_id: r.scopeId,
          source_id: r.sourceId,
          source_kind: r.sourceKind,
          target_id: r.targetId,
          target_kind: r.targetKind,
          type_id: r.typeId,
          label: r.label,
          direction: r.direction ?? "",
          created_at: r.createdAt,
          updated_at: r.updatedAt,
          deleted: false,
        })),
        "user_id,id",
      );
      await upsertChunks(
        "ennoia_map_cards",
        local.mapCards.map((c) => ({
          user_id: userId,
          id: c.id,
          scope_id: c.scopeId,
          title: c.title,
          icon: c.icon,
          note: c.note,
          status: c.status,
          color: c.color,
          x: c.x,
          y: c.y,
          width: c.width,
          created_at: c.createdAt,
          updated_at: c.updatedAt,
          deleted: false,
        })),
        "user_id,id",
      );
      await upsertChunks(
        "ennoia_map_placements",
        local.mapPlacements.map((pl) => ({
          user_id: userId,
          scope_id: pl.scopeId,
          node_id: pl.nodeId,
          x: pl.x,
          y: pl.y,
          pinned: pl.pinned,
          updated_at: now,
          deleted: false,
        })),
        "user_id,scope_id,node_id",
      );
      await upsertChunks(
        "ennoia_map_configs",
        local.mapConfigs.map((cfg) => ({
          user_id: userId,
          scope_id: cfg.scopeId,
          mode: cfg.mode,
          category_filter: cfg.modelFilter,
          show_auto_links: cfg.showMentions,
          show_hierarchy: cfg.showHierarchy,
          updated_at: now,
        })),
        "user_id,scope_id",
      );
    }
  }

  let pulled: SyncImportStats = { pagesMerged: 0, blocksMerged: 0, sectionsMerged: 0, relationsMerged: 0 };

  if ((mode === "both" || mode === "pull") && rPages.length > 0) {
    onProgress?.({ phase: "Menggabungkan data dari Cloud…", percent: 90 });
    const remoteBundle: SyncBundle = {
      sections: rSections
        .filter((s) => !s.deleted)
        .map((s) => ({
          id: String(s.id),
          name: String(s.name ?? ""),
          position: Number(s.position ?? 0),
          collapsed: Boolean(s.collapsed),
        })),
      pages: rPages
        .filter((p) => !p.deleted)
        .map((p) => ({
          id: String(p.id),
          parentId: p.parent_id ? String(p.parent_id) : null,
          title: String(p.title ?? ""),
          icon: String(p.icon ?? ""),
          cover: String(p.cover ?? ""),
          kind: String(p.kind ?? "doc"),
          props: String(p.props ?? "{}"),
          sectionId: String(p.section_id ?? ""),
          position: Number(p.position ?? 0),
          favorite: Boolean(p.favorite),
          locked: Boolean(p.locked),
          trashed: Boolean(p.trashed),
          createdAt: Number(p.created_at ?? 0),
          updatedAt: Number(p.updated_at ?? 0),
        })),
      blocks: await Promise.all(
        rBlocks
          .filter((b) => !b.deleted)
          .map(async (b) => {
            let content = String(b.content ?? "");
            let plain = String(b.plain ?? "");
            const e2eePass = getE2eePassphrase();
            if (e2eePass && content.startsWith("ennoia-e2ee:v1:")) {
              try {
                content = await api.decryptE2eePayload(content, e2eePass);
                plain = content.replace(/<[^>]+>/g, " ").trim();
              } catch {
                /* keep sealed token if passphrase mismatches so data is never corrupted */
              }
            }
            return {
              id: String(b.id),
              pageId: String(b.page_id),
              type: String(b.type ?? "paragraph"),
              content,
              checked: Boolean(b.checked),
              depth: Number(b.depth ?? 0),
              refId: b.ref_id ? String(b.ref_id) : null,
              position: Number(b.position ?? 0),
              lang: String(b.lang ?? ""),
              collapsed: Boolean(b.collapsed),
              plain,
              meta: String(b.meta ?? ""),
            };
          }),
      ),
      comments: rComments
        .filter((c) => !c.deleted)
        .map((c) => ({
          id: String(c.id),
          pageId: String(c.page_id),
          author: String(c.author ?? "Saya"),
          body: String(c.body ?? ""),
          resolved: Boolean(c.resolved),
          createdAt: Number(c.created_at ?? 0),
        })),
      relationTypes: rRelTypes
        .filter((rt) => !rt.deleted)
        .map((rt) => ({
          id: String(rt.id),
          name: String(rt.name ?? ""),
          category: String(rt.category ?? "kustom"),
          direction: (rt.direction === "both" || rt.direction === "none" ? rt.direction : "forward") as
            | "forward"
            | "both"
            | "none",
          lineStyle: (rt.line_style === "dashed" ? "dashed" : "solid") as "solid" | "dashed",
          color: String(rt.color ?? "#6366f1"),
          position: Number(rt.position ?? 0),
        })),
      relations: rRels
        .filter((r) => !r.deleted)
        .map((r) => ({
          id: String(r.id),
          scopeId: String(r.scope_id ?? "__global__"),
          sourceId: String(r.source_id),
          sourceKind: (r.source_kind === "card" ? "card" : "page") as "page" | "card",
          targetId: String(r.target_id),
          targetKind: (r.target_kind === "card" ? "card" : "page") as "page" | "card",
          typeId: String(r.type_id ?? ""),
          label: String(r.label ?? ""),
          direction: (r.direction === "forward" || r.direction === "both" || r.direction === "none"
            ? r.direction
            : "") as "" | "forward" | "both" | "none",
          createdAt: Number(r.created_at ?? 0),
          updatedAt: Number(r.updated_at ?? 0),
        })),
      mapCards: rCards
        .filter((c) => !c.deleted)
        .map((c) => ({
          id: String(c.id),
          scopeId: String(c.scope_id ?? "__global__"),
          title: String(c.title ?? ""),
          icon: String(c.icon ?? "🧩"),
          note: String(c.note ?? ""),
          status: String(c.status ?? ""),
          color: String(c.color ?? ""),
          x: Number(c.x ?? 0),
          y: Number(c.y ?? 0),
          width: Number(c.width ?? 210),
          createdAt: Number(c.created_at ?? 0),
          updatedAt: Number(c.updated_at ?? 0),
        })),
      mapPlacements: rPlacements
        .filter((pl) => !pl.deleted)
        .map((pl) => ({
          scopeId: String(pl.scope_id),
          nodeId: String(pl.node_id),
          x: Number(pl.x ?? 0),
          y: Number(pl.y ?? 0),
          pinned: Boolean(pl.pinned),
        })),
      mapConfigs: rConfigs.map((cfg) => ({
        scopeId: String(cfg.scope_id),
        mode: String(cfg.mode ?? "canvas"),
        modelFilter: String(cfg.category_filter ?? "all"),
        showMentions: Boolean(cfg.show_auto_links),
        showHierarchy: Boolean(cfg.show_hierarchy),
      })),
    };
    pulled = await api.importSyncBundle(remoteBundle, mode === "pull");
  }

  onProgress?.({ phase: "Tersinkron!", percent: 100 });
  return { pushedPages, pushedBlocks, pulled, timestamp: Date.now() };
}

export function subscribeCloudChanges(userId: string, onRemoteChange: () => void): RealtimeChannel | null {
  if (!supabase) return null;
  return supabase
    .channel(`ennoia-sync-${userId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "ennoia_pages", filter: `user_id=eq.${userId}` },
      () => onRemoteChange(),
    )
    .subscribe();
}
