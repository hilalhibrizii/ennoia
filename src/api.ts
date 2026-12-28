import { convertFileSrc, invoke as tauriInvoke } from "@tauri-apps/api/core";

const IS_WEB_PREVIEW =
  Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) &&
  typeof window !== "undefined" &&
  !("__TAURI_INTERNALS__" in window);

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!IS_WEB_PREVIEW) {
    return tauriInvoke<T>(cmd, args);
  }
  const res = await fetch("/__ennoia_preview_rpc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd, args: args ?? {} }),
  });
  if (!res.ok) throw new Error(`Preview RPC ${cmd} failed`);
  const payload = (await res.json()) as { ok: boolean; result: T };
  return payload.result;
}

export type BlockType =
  | "paragraph"
  | "h1"
  | "h2"
  | "h3"
  | "bulleted"
  | "numbered"
  | "todo"
  | "quote"
  | "code"
  | "divider"
  | "page"
  | "toggle"
  | "callout"
  | "table"
  | "image"
  | "file"
  | "date"
  | "bookmark"
  | "equation"
  | "toc";

export interface Block {
  id: string;
  type: BlockType;
  content: string;
  checked: boolean;
  depth: number;
  refId: string | null;
  lang: string;
  collapsed: boolean;
  meta: string;
}

export interface RowProps {
  status: string;
  priority: string;
  note: string;
  dueDate?: string;
  custom?: Record<string, string>;
}

export interface PageMeta {
  id: string;
  parentId: string | null;
  title: string;
  icon: string;
  position: number;
  favorite: boolean;
  trashed: boolean;
  createdAt: number;
  updatedAt: number;
  cover: string;
  locked: boolean;
  kind: string;
  props: RowProps;
  sectionId?: string;
}

export interface SidebarSection {
  id: string;
  name: string;
  position: number;
  collapsed: boolean;
}

export interface PageComment {
  id: string;
  pageId: string;
  author: string;
  body: string;
  resolved: boolean;
  createdAt: number;
}

export interface Page extends PageMeta {
  blocks: Block[];
}

export interface SearchHit {
  page: PageMeta;
  snippet: string;
  inTitle: boolean;
}

export interface VersionMeta {
  id: string;
  pageId: string;
  title: string;
  createdAt: number;
  blockCount: number;
}

export interface SavedFile {
  stored: string;
  name: string;
  size: number;
}

export type RelationDirection = "forward" | "both" | "none";
export type RelationLineStyle = "solid" | "dashed";

export interface RelationType {
  id: string;
  name: string;
  category: string;
  direction: RelationDirection;
  lineStyle: RelationLineStyle;
  color: string;
  position: number;
}

export interface MapCard {
  id: string;
  scopeId: string;
  title: string;
  icon: string;
  note: string;
  status: string;
  color: string;
  x: number;
  y: number;
  width: number;
  createdAt: number;
  updatedAt: number;
}

export interface MapPlacement {
  scopeId: string;
  nodeId: string;
  x: number;
  y: number;
  pinned: boolean;
}

export interface Relation {
  id: string;
  scopeId: string;
  sourceId: string;
  sourceKind: "page" | "card";
  targetId: string;
  targetKind: "page" | "card";
  typeId: string;
  label: string;
  direction: "" | RelationDirection;
  createdAt: number;
  updatedAt: number;
}

export interface AutoLink {
  sourceId: string;
  targetId: string;
  kind: "mention" | "embed";
}

export interface MapConfig {
  scopeId: string;
  mode: "graph" | "canvas";
  modelFilter: string;
  showMentions: boolean;
  showHierarchy: boolean;
}

export interface GraphSnapshot {
  scopeId: string;
  config: MapConfig;
  relationTypes: RelationType[];
  relations: Relation[];
  autoLinks: AutoLink[];
  placements: MapPlacement[];
  cards: MapCard[];
}

export interface PageRelations {
  relationTypes: RelationType[];
  relations: Relation[];
  autoLinks: AutoLink[];
}

export const api = {
  listPages: () => invoke<PageMeta[]>("list_pages"),
  getPage: (id: string) => invoke<Page | null>("get_page", { id }),
  createPage: (parentId: string | null) => invoke<Page>("create_page", { parentId }),
  renamePage: (id: string, title: string) => invoke<void>("rename_page", { id, title }),
  setPageIcon: (id: string, icon: string) => invoke<void>("set_page_icon", { id, icon }),
  setPageCover: (id: string, cover: string) => invoke<void>("set_page_cover", { id, cover }),
  setPageFavorite: (id: string, favorite: boolean) =>
    invoke<void>("set_page_favorite", { id, favorite }),
  setPageLocked: (id: string, locked: boolean) => invoke<void>("set_page_locked", { id, locked }),
  trashPage: (id: string) => invoke<void>("trash_page", { id }),
  restorePage: (id: string) => invoke<void>("restore_page", { id }),
  deletePage: (id: string) => invoke<void>("delete_page", { id }),
  movePage: (id: string, parentId: string | null, index: number) =>
    invoke<boolean>("move_page", { id, parentId, index }),
  searchPages: (query: string) => invoke<SearchHit[]>("search_pages", { query }),
  createDatabasePage: () => invoke<Page>("create_database_page"),
  createRow: (dbId: string) => invoke<Page | null>("create_row", { dbId }),
  setRowProps: (
    id: string,
    status: string,
    priority: string,
    note: string,
    dueDate = "",
    custom: Record<string, string> = {},
  ) => invoke<boolean>("set_row_props", { id, status, priority, note, dueDate, custom }),
  setDbColumns: (dbId: string, columns: string[]) =>
    invoke<boolean>("set_db_columns", { dbId, columns }),
  createMapPage: (parentId: string | null = null) => invoke<Page>("create_map_page", { parentId }),
  getGraphSnapshot: (scopeId: string) => invoke<GraphSnapshot>("get_graph_snapshot", { scopeId }),
  listPageRelations: (pageId: string) => invoke<PageRelations>("list_page_relations", { pageId }),
  saveMapConfig: (config: MapConfig) => invoke<void>("save_map_config", { config }),
  upsertRelationType: (input: {
    id?: string | null;
    name: string;
    category: string;
    direction: RelationDirection;
    lineStyle: RelationLineStyle;
    color: string;
  }) =>
    invoke<RelationType>("upsert_relation_type", {
      id: input.id ?? null,
      name: input.name,
      category: input.category,
      direction: input.direction,
      lineStyle: input.lineStyle,
      color: input.color,
    }),
  deleteRelationType: (id: string) => invoke<boolean>("delete_relation_type", { id }),
  createRelation: (input: {
    scopeId: string;
    sourceId: string;
    sourceKind: "page" | "card";
    targetId: string;
    targetKind: "page" | "card";
    typeId: string;
    label?: string;
    direction?: "" | RelationDirection;
  }) =>
    invoke<Relation | null>("create_relation", {
      scopeId: input.scopeId,
      sourceId: input.sourceId,
      sourceKind: input.sourceKind,
      targetId: input.targetId,
      targetKind: input.targetKind,
      typeId: input.typeId,
      label: input.label ?? "",
      direction: input.direction ?? "",
    }),
  updateRelation: (input: {
    id: string;
    typeId: string;
    label: string;
    direction: "" | RelationDirection;
    flip?: boolean;
  }) =>
    invoke<Relation | null>("update_relation", {
      id: input.id,
      typeId: input.typeId,
      label: input.label,
      direction: input.direction,
      flip: Boolean(input.flip),
    }),
  deleteRelation: (id: string) => invoke<boolean>("delete_relation", { id }),
  saveMapPlacements: (scopeId: string, items: MapPlacement[]) =>
    invoke<void>("save_map_placements", { scopeId, items }),
  removeMapPlacement: (scopeId: string, nodeId: string) =>
    invoke<boolean>("remove_map_placement", { scopeId, nodeId }),
  createMapCard: (input: {
    scopeId: string;
    title: string;
    icon?: string;
    note?: string;
    status?: string;
    color?: string;
    x: number;
    y: number;
  }) =>
    invoke<MapCard>("create_map_card", {
      scopeId: input.scopeId,
      title: input.title,
      icon: input.icon ?? "🧩",
      note: input.note ?? "",
      status: input.status ?? "",
      color: input.color ?? "",
      x: input.x,
      y: input.y,
    }),
  updateMapCard: (input: {
    id: string;
    title: string;
    icon: string;
    note: string;
    status: string;
    color: string;
    x: number;
    y: number;
  }) => invoke<MapCard | null>("update_map_card", input),
  deleteMapCard: (id: string) => invoke<boolean>("delete_map_card", { id }),
  promoteMapCard: (cardId: string, parentId: string | null = null) =>
    invoke<Page | null>("promote_map_card", { cardId, parentId }),
  listSections: () => invoke<SidebarSection[]>("list_sections"),
  createSection: (name: string) => invoke<SidebarSection>("create_section", { name }),
  renameSection: (id: string, name: string) => invoke<boolean>("rename_section", { id, name }),
  setSectionCollapsed: (id: string, collapsed: boolean) =>
    invoke<boolean>("set_section_collapsed", { id, collapsed }),
  deleteSection: (id: string) => invoke<boolean>("delete_section", { id }),
  setPageSection: (id: string, sectionId: string) =>
    invoke<boolean>("set_page_section", { id, sectionId }),
  listComments: (pageId: string) => invoke<PageComment[]>("list_comments", { pageId }),
  addComment: (pageId: string, author: string, body: string) =>
    invoke<PageComment | null>("add_comment", { pageId, author, body }),
  setCommentResolved: (id: string, resolved: boolean) =>
    invoke<boolean>("set_comment_resolved", { id, resolved }),
  deleteComment: (id: string) => invoke<boolean>("delete_comment", { id }),
  saveBlocks: (pageId: string, blocks: Block[]) => invoke<void>("save_blocks", { pageId, blocks }),
  listVersions: (pageId: string) => invoke<VersionMeta[]>("list_versions", { pageId }),
  snapshotPage: (pageId: string) => invoke<boolean>("snapshot_page", { pageId }),
  restoreVersion: (versionId: string) => invoke<Page | null>("restore_version", { versionId }),
  saveImage: (data: string, ext: string) => invoke<string>("save_image", { data, ext }),
  importImage: (srcPath: string) => invoke<string>("import_image", { srcPath }),
  imageAbsPath: (name: string) => invoke<string>("image_abs_path", { name }),
  saveAttachment: (data: string, filename: string) =>
    invoke<SavedFile>("save_attachment", { data, filename }),
  importAttachment: (srcPath: string) => invoke<SavedFile>("import_attachment", { srcPath }),
  openAttachment: (stored: string) => invoke<void>("open_attachment", { stored }),
  writeTextFile: (path: string, content: string) =>
    invoke<void>("write_text_file", { path, content }),
  readTextFile: (path: string) => invoke<string>("read_text_file", { path }),
  backupDatabase: (destPath: string) => invoke<void>("backup_database", { destPath }),
  restoreDatabase: (srcPath: string) => invoke<void>("restore_database", { srcPath }),
  exportSyncBundle: () => invoke<SyncBundle>("export_sync_bundle"),
  importSyncBundle: (bundle: SyncBundle, forceOverwrite = false) =>
    invoke<SyncImportStats>("import_sync_bundle", { bundle, forceOverwrite }),
  parseMarkdownBlocks: (markdown: string) => invoke<Block[]>("parse_markdown_blocks", { markdown }),
  renderPageMarkdown: (pageId: string) => invoke<string | null>("render_page_markdown", { pageId }),
  renderPageStandaloneHtml: (pageId: string) =>
    invoke<string | null>("render_page_standalone_html", { pageId }),
  exportWorkspaceVault: (destDir: string) =>
    invoke<VaultExportStats>("export_workspace_vault", { destDir }),
  computeGraphForceLayout: (
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[],
    iterations = 140,
  ) => invoke<GraphLayoutResult>("compute_graph_force_layout", { nodes, edges, iterations }),
  computeGraphFlowLayout: (keys: string[], edges: LayoutEdgeInput[], kind: string) =>
    invoke<GraphLayoutResult>("compute_graph_flow_layout", { keys, edges, kind }),
  encryptE2eePayload: (plaintext: string, passphrase: string) =>
    invoke<string>("encrypt_e2ee_payload", { plaintext, passphrase }),
  decryptE2eePayload: (token: string, passphrase: string) =>
    invoke<string>("decrypt_e2ee_payload", { token, passphrase }),
  exportEncryptedBackup: (destPath: string, passphrase: string) =>
    invoke<void>("export_encrypted_backup", { destPath, passphrase }),
  importEncryptedBackup: (srcPath: string, passphrase: string) =>
    invoke<SyncImportStats>("import_encrypted_backup", { srcPath, passphrase }),
  dictLookup: (query: string, sourceLang: string, targetLang: string) =>
    invoke<DictLookupResult>("dict_lookup", { query, sourceLang, targetLang }),
  dictTtsAudio: (text: string, lang: string, slow = false) =>
    invoke<string>("dict_tts_audio", { text, lang, slow }),
};

export interface DictMeaning {
  partOfSpeech: string;
  terms: string[];
}

export interface DictLookupResult {
  query: string;
  detectedLang: string;
  targetLang: string;
  translation: string;
  sourcePhonetic: string;
  targetPhonetic: string;
  ipa: string;
  definition: string;
  example: string;
  meanings: DictMeaning[];
}

export interface VaultExportStats {
  filesWritten: number;
  pagesExported: number;
  databasesExported: number;
  mapsExported: number;
  rootDir: string;
}

export interface LayoutNodeInput {
  key: string;
  x: number;
  y: number;
  pinned?: boolean;
}

export interface LayoutEdgeInput {
  source: string;
  target: string;
  direction?: string;
  isExplicit?: boolean;
}

export interface NodePosition {
  key: string;
  x: number;
  y: number;
  degree: number;
  component: number;
}

export interface GraphLayoutResult {
  positions: NodePosition[];
  componentCount: number;
  hubKey: string | null;
}

export interface SyncSection {
  id: string;
  name: string;
  position: number;
  collapsed: boolean;
}

export interface SyncPage {
  id: string;
  parentId: string | null;
  title: string;
  icon: string;
  cover: string;
  kind: string;
  props: string;
  sectionId: string;
  position: number;
  favorite: boolean;
  locked: boolean;
  trashed: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SyncBlock {
  id: string;
  pageId: string;
  type: string;
  content: string;
  checked: boolean;
  depth: number;
  refId: string | null;
  position: number;
  lang: string;
  collapsed: boolean;
  plain: string;
  meta: string;
}

export interface SyncMapConfig {
  scopeId: string;
  mode: string;
  modelFilter: string;
  showMentions: boolean;
  showHierarchy: boolean;
}

export interface SyncBundle {
  sections: SyncSection[];
  pages: SyncPage[];
  blocks: SyncBlock[];
  comments: PageComment[];
  relationTypes: RelationType[];
  relations: Relation[];
  mapCards: MapCard[];
  mapPlacements: MapPlacement[];
  mapConfigs: SyncMapConfig[];
}

export interface SyncImportStats {
  pagesMerged: number;
  blocksMerged: number;
  sectionsMerged: number;
  relationsMerged: number;
}

const srcCache = new Map<string, string>();

export async function imageSrc(stored: string): Promise<string> {
  const cached = srcCache.get(stored);
  if (cached) return cached;
  const abs = await api.imageAbsPath(stored);
  const url = IS_WEB_PREVIEW ? abs : convertFileSrc(abs);
  srcCache.set(stored, url);
  return url;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });
}
