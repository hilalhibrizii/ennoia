import {
  api,
  type AutoLink,
  type GraphSnapshot,
  type MapCard,
  type MapConfig,
  type MapPlacement,
  type PageMeta,
  type Relation,
  type RelationDirection,
  type RelationLineStyle,
  type RelationType,
} from "./api.ts";
import {
  categoryLabel,
  computeFlowLayout,
  directionSymbol,
  effectiveDirection,
  effectiveRelationLabel,
  escapeHtml,
  type FlowLayoutKind,
  GLOBAL_MAP_SCOPE,
  isPageVisible,
  isUnderProject,
  matchesModelFilter,
  MODEL_CATEGORIES,
  normalizeStatus,
  projectScopePages,
  RELATION_PALETTE,
  ROW_STATUSES,
  statusLabel,
} from "./lib.ts";

export interface RelationMapHost {
  getPages: () => PageMeta[];
  openPage: (id: string) => void;
  peekPage?: (id: string) => void;
  createPage: (parentId: string | null) => Promise<PageMeta | null>;
  onPagesChanged: () => Promise<void>;
  onStatsChange: (nodes: number, edges: number) => void;
  onRelationTypesChanged?: (types: RelationType[]) => void;
  toast: (message: string) => void;
}

interface GraphNode {
  key: string;
  id: string;
  kind: "page" | "card";
  title: string;
  icon: string;
  subLabel: string;
  status: string;
  note: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  pinned: boolean;
  degree: number;
}

interface RenderEdge {
  key: string;
  relation: Relation | null;
  autoKind: "" | "mention" | "embed" | "hierarchy";
  source: GraphNode;
  target: GraphNode;
  label: string;
  color: string;
  direction: RelationDirection;
  lineStyle: RelationLineStyle;
  curveOffset: number;
  midX: number;
  midY: number;
  ctrlX: number;
  ctrlY: number;
}

const CARD_W = 212;
const CARD_H = 82;
const GRAPH_R = 23;
const CARD_EMOJIS = ["🧩", "🚀", "💡", "🎯", "📚", "🛠️", "🧪", "⚡", "📌", "🧠", "✅", "🔗"];

function nodeKey(kind: "page" | "card", id: string): string {
  return `${kind}:${id}`;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function distToQuadBezier(
  px: number,
  py: number,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
): number {
  let best = Infinity;
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const bx = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
    const by = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
    const d = Math.hypot(px - bx, py - by);
    if (d < best) best = d;
  }
  return best;
}

function boundaryPoint(
  node: GraphNode,
  towardX: number,
  towardY: number,
  canvasMode: boolean,
): { x: number; y: number } {
  const dx = towardX - node.x;
  const dy = towardY - node.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return { x: node.x, y: node.y };
  if (!canvasMode) {
    const r = GRAPH_R + Math.min(10, node.degree * 1.4) + 3;
    return { x: node.x + (dx / len) * r, y: node.y + (dy / len) * r };
  }
  const hw = CARD_W / 2 + 3;
  const hh = CARD_H / 2 + 3;
  const sx = Math.abs(dx) > 0.0001 ? hw / Math.abs(dx) : Infinity;
  const sy = Math.abs(dy) > 0.0001 ? hh / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: node.x + dx * s, y: node.y + dy * s };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class RelationMapView {
  private root: HTMLElement;
  private host: RelationMapHost;

  private scopeId = GLOBAL_MAP_SCOPE;
  private parentPageId: string | null = null;
  private locked = false;
  private expandedFull = false;
  private active = false;

  private config: MapConfig = {
    scopeId: GLOBAL_MAP_SCOPE,
    mode: "graph",
    modelFilter: "all",
    showMentions: true,
    showHierarchy: true,
  };
  private relationTypes: RelationType[] = [];
  private relations: Relation[] = [];
  private autoLinks: AutoLink[] = [];
  private placements = new Map<string, MapPlacement>();
  private cards: MapCard[] = [];

  private nodes: GraphNode[] = [];
  private nodeByKey = new Map<string, GraphNode>();
  private renderEdges: RenderEdge[] = [];

  private activeBrushTypeId = "proj-depends";
  private filterQuery = "";
  private connectMode = false;
  private connectSourceKey: string | null = null;
  private includeProjectRoot = false;
  private pickerIncludeExternal = false;

  private selectedNodeKey: string | null = null;
  private selectedEdgeKey: string | null = null;
  private hoveredNodeKey: string | null = null;
  private hoveredEdgeKey: string | null = null;

  // Viewport transform: screenX = worldX * zoom + panX + width/2
  private panX = 0;
  private panY = 0;
  private zoom = 1;

  // Pointer interaction state
  private dragKind: "none" | "pan" | "node" | "connect" = "none";
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private dragNode: GraphNode | null = null;
  private dragNodeOrigX = 0;
  private dragNodeOrigY = 0;
  private dragNodeWasPinned = false;
  private connectCursorWorld = { x: 0, y: 0 };

  // Physics loop
  private simAlpha = 0;
  private rafId: number | null = null;
  private savePosTimer: number | null = null;
  private dirtyPlacementIds = new Set<string>();
  private resizeObs: ResizeObserver | null = null;

  // Editing state inside model manager
  private editingTypeId: string | null = null;

  // DOM Elements
  private canvasEl!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private stageEl!: HTMLElement;
  private modeGraphBtn!: HTMLButtonElement;
  private modeCanvasBtn!: HTMLButtonElement;
  private modelSelectEl!: HTMLSelectElement;
  private brushSelectEl!: HTMLSelectElement;
  private filterInputEl!: HTMLInputElement;
  private connectBtn!: HTMLButtonElement;
  private mentionsChip!: HTMLButtonElement;
  private hierarchyChip!: HTMLButtonElement;
  private rootChip!: HTMLButtonElement;
  private addPageBtn!: HTMLButtonElement;
  private addCardBtn!: HTMLButtonElement;
  private layoutSelectEl!: HTMLSelectElement;
  private typesBtn!: HTMLButtonElement;
  private zoomLabelEl!: HTMLElement;
  private fullToggleBtn!: HTMLButtonElement;
  private lockNoteEl!: HTMLElement;
  private emptyOverlayEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private pickerPopEl!: HTMLElement;
  private typesPopEl!: HTMLElement;

  constructor(container: HTMLElement, host: RelationMapHost) {
    this.root = container;
    this.host = host;
    this.buildDom();
    this.bindEvents();
  }

  public get currentSnapshot(): {
    nodes: Array<{
      key: string;
      title: string;
      icon: string;
      kindLabel: string;
      status: string;
      note: string;
    }>;
    relations: Relation[];
    relationTypes: RelationType[];
  } {
    return {
      nodes: this.nodes.map((n) => ({
        key: n.key,
        title: n.title,
        icon: n.icon,
        kindLabel: n.subLabel,
        status: n.status,
        note: n.note,
      })),
      relations: [...this.relations],
      relationTypes: [...this.relationTypes],
    };
  }

  public setActive(visible: boolean): void {
    this.active = visible;
    this.root.hidden = !visible;
    if (!visible) {
      this.stopLoop();
      this.closePopovers();
      if (this.expandedFull) {
        this.expandedFull = false;
        this.root.classList.remove("is-fullscreen");
      }
    } else {
      this.resizeCanvas();
      this.requestFrame();
    }
  }

  public setLocked(locked: boolean): void {
    this.locked = locked;
    this.lockNoteEl.hidden = !locked;
    this.addPageBtn.disabled = locked;
    this.addCardBtn.disabled = locked;
    this.connectBtn.disabled = locked;
    this.layoutSelectEl.disabled = locked;
    if (locked && this.connectMode) {
      this.connectMode = false;
      this.connectSourceKey = null;
      this.syncToolbar();
    }
    this.renderInspector();
    this.requestFrame();
  }

  public refreshTheme(): void {
    if (this.active) this.requestFrame();
  }

  public async load(
    scopeId: string,
    opts: {
      locked?: boolean;
      parentPageId?: string | null;
      focusPageId?: string | null;
      isEmbeddedPage?: boolean;
    } = {},
  ): Promise<void> {
    await this.flushPlacements();
    const prevScope = this.scopeId;
    this.scopeId = scopeId || GLOBAL_MAP_SCOPE;
    this.parentPageId = opts.parentPageId ?? null;
    this.locked = Boolean(opts.locked);
    this.fullToggleBtn.hidden = !opts.isEmbeddedPage;
    if (!opts.isEmbeddedPage && this.expandedFull) {
      this.expandedFull = false;
      this.root.classList.remove("is-fullscreen");
    }
    this.closePopovers();

    let snap: GraphSnapshot;
    try {
      snap = await api.getGraphSnapshot(this.scopeId);
    } catch {
      this.host.toast("Gagal memuat data peta relasi");
      return;
    }

    this.config = snap.config;
    this.relationTypes = snap.relationTypes;
    this.relations = snap.relations;
    this.autoLinks = snap.autoLinks;
    this.cards = snap.cards;
    this.placements = new Map(snap.placements.map((p) => [p.nodeId, p]));

    if (
      !this.relationTypes.some((t) => t.id === this.activeBrushTypeId) &&
      this.relationTypes.length > 0
    ) {
      const preferred =
        this.config.modelFilter !== "all"
          ? this.relationTypes.find((t) => t.category === this.config.modelFilter)
          : undefined;
      this.activeBrushTypeId = (preferred ?? this.relationTypes[0]).id;
    }

    if (prevScope !== this.scopeId) {
      this.selectedNodeKey = null;
      this.selectedEdgeKey = null;
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1;
    }

    this.rebuildGraph(prevScope !== this.scopeId);
    this.setLocked(this.locked);
    this.syncToolbar();
    this.resizeCanvas();

    if (opts.focusPageId) {
      const key = nodeKey("page", opts.focusPageId);
      const target = this.nodeByKey.get(key);
      if (target) {
        this.selectedNodeKey = key;
        this.selectedEdgeKey = null;
        this.centerOnNode(target, 1.08);
      }
    } else if (prevScope !== this.scopeId && this.nodes.length > 0) {
      this.fitView(false);
    }

    if (this.config.mode === "graph") {
      this.wakePhysics(0.85);
    } else {
      this.requestFrame();
    }
    this.renderInspector();
  }

  public async reloadPagesOnly(): Promise<void> {
    if (!this.active) return;
    await this.load(this.scopeId, {
      locked: this.locked,
      parentPageId: this.parentPageId,
      isEmbeddedPage: !this.fullToggleBtn.hidden,
    });
  }

  public openTypeManager(): void {
    if (!this.typesPopEl.hidden) {
      this.typesPopEl.hidden = true;
      return;
    }
    this.pickerPopEl.hidden = true;
    this.editingTypeId = null;
    this.renderTypeManager();
    this.typesPopEl.hidden = false;
  }

  // ------------------------------------------------------------------ DOM construction

  private buildDom(): void {
    this.root.classList.add("rmap-shell");
    this.root.innerHTML = `
      <div class="rmap-toolbar">
        <div class="rmap-tb-group">
          <div class="rmap-seg" role="group" aria-label="Mode visualisasi">
            <button type="button" class="rmap-seg-btn" data-rmap-mode="graph" title="Jaringan node otomatis bergaya Obsidian Graph">🕸️ Graph otomatis</button>
            <button type="button" class="rmap-seg-btn" data-rmap-mode="canvas" title="Papan mapping bebas bergaya Canvas">🗺️ Kanvas mapping</button>
          </div>
          <label class="rmap-tool" title="Filter model kesinambungan yang ditampilkan">
            <span>Model</span>
            <select class="rmap-select" data-rmap-model aria-label="Model kesinambungan"></select>
          </label>
          <label class="rmap-tool" title="Jenis relasi saat menarik garis koneksi baru">
            <span>Relasi</span>
            <select class="rmap-select rmap-brush-select" data-rmap-brush aria-label="Jenis relasi aktif"></select>
          </label>
          <button type="button" class="rmap-btn" data-rmap-types title="Kelola preset & buat tipe relasi kustom tanpa batas">⚙ Tipe</button>
        </div>
        <div class="rmap-tb-group rmap-tb-right">
          <input type="text" class="rmap-filter" placeholder="Filter item…" spellcheck="false" autocomplete="off" aria-label="Filter node di peta" />
          <button type="button" class="rmap-chip" data-rmap-mentions title="Tampilkan tautan @halaman & embed otomatis">@ Tautan</button>
          <button type="button" class="rmap-chip" data-rmap-hierarchy title="Tampilkan garis induk ke sub-halaman / baris DB">↳ Sub</button>
          <button type="button" class="rmap-chip" data-rmap-root title="Sertakan node halaman induk project itu sendiri di dalam graph">🏠 Induk</button>
          <select class="rmap-select" data-rmap-layout aria-label="Tata letak otomatis">
            <option value="">⇄ Susun…</option>
            <option value="lr">Alur Kiri → Kanan</option>
            <option value="tb">Alur Atas → Bawah</option>
            <option value="grid">Grid Rapi</option>
            <option value="unpin">Lepas kunci posisi</option>
          </select>
          <button type="button" class="rmap-btn" data-rmap-connect title="Klik dua item berurutan untuk menghubungkan (atau Shift+tarik / tarik titik + di kartu)">🔗 Hubungkan</button>
          <button type="button" class="rmap-btn" data-rmap-add-card title="Tambah kartu fitur/konsep bebas di kanvas">＋ Kartu</button>
          <button type="button" class="rmap-btn primary" data-rmap-add-page title="Masukkan halaman Notion atau buat halaman baru">＋ Halaman</button>
        </div>
      </div>
      <div class="rmap-lock-note" hidden>🔒 Peta ini terkunci — buka kunci halaman di atas untuk menambah atau menggeser item.</div>
      <div class="rmap-stage">
        <canvas class="rmap-canvas"></canvas>
        <div class="rmap-empty" hidden></div>
        <div class="rmap-inspector" hidden></div>
        <div class="rmap-pop rmap-picker-pop" hidden></div>
        <div class="rmap-pop rmap-types-pop" hidden></div>
        <div class="rmap-zoom-bar">
          <button type="button" class="rmap-zbtn" data-zoom="out" title="Perkecil" aria-label="Perkecil">−</button>
          <button type="button" class="rmap-zlabel" data-zoom="reset" title="Reset zoom 100%">100%</button>
          <button type="button" class="rmap-zbtn" data-zoom="in" title="Perbesar" aria-label="Perbesar">＋</button>
          <button type="button" class="rmap-zbtn" data-zoom="fit" title="Paskan semua item ke layar" aria-label="Paskan ke layar">⊡</button>
          <button type="button" class="rmap-zbtn" data-zoom="full" title="Perluas tampilan peta" aria-label="Layar penuh" hidden>⛶</button>
        </div>
        <div class="rmap-hint">Klik ganda untuk buka halaman · Tarik titik <b>●</b> atau <b>Shift+tarik</b> antar item untuk buat relasi</div>
      </div>
    `;

    this.stageEl = this.root.querySelector(".rmap-stage") as HTMLElement;
    this.canvasEl = this.root.querySelector(".rmap-canvas") as HTMLCanvasElement;
    this.ctx = this.canvasEl.getContext("2d") as CanvasRenderingContext2D;
    this.modeGraphBtn = this.root.querySelector('[data-rmap-mode="graph"]') as HTMLButtonElement;
    this.modeCanvasBtn = this.root.querySelector('[data-rmap-mode="canvas"]') as HTMLButtonElement;
    this.modelSelectEl = this.root.querySelector("[data-rmap-model]") as HTMLSelectElement;
    this.brushSelectEl = this.root.querySelector("[data-rmap-brush]") as HTMLSelectElement;
    this.filterInputEl = this.root.querySelector(".rmap-filter") as HTMLInputElement;
    this.connectBtn = this.root.querySelector("[data-rmap-connect]") as HTMLButtonElement;
    this.mentionsChip = this.root.querySelector("[data-rmap-mentions]") as HTMLButtonElement;
    this.hierarchyChip = this.root.querySelector("[data-rmap-hierarchy]") as HTMLButtonElement;
    this.rootChip = this.root.querySelector("[data-rmap-root]") as HTMLButtonElement;
    this.addPageBtn = this.root.querySelector("[data-rmap-add-page]") as HTMLButtonElement;
    this.addCardBtn = this.root.querySelector("[data-rmap-add-card]") as HTMLButtonElement;
    this.layoutSelectEl = this.root.querySelector("[data-rmap-layout]") as HTMLSelectElement;
    this.typesBtn = this.root.querySelector("[data-rmap-types]") as HTMLButtonElement;
    this.zoomLabelEl = this.root.querySelector('[data-zoom="reset"]') as HTMLElement;
    this.fullToggleBtn = this.root.querySelector('[data-zoom="full"]') as HTMLButtonElement;
    this.lockNoteEl = this.root.querySelector(".rmap-lock-note") as HTMLElement;
    this.emptyOverlayEl = this.root.querySelector(".rmap-empty") as HTMLElement;
    this.inspectorEl = this.root.querySelector(".rmap-inspector") as HTMLElement;
    this.pickerPopEl = this.root.querySelector(".rmap-picker-pop") as HTMLElement;
    this.typesPopEl = this.root.querySelector(".rmap-types-pop") as HTMLElement;
  }

  private bindEvents(): void {
    this.resizeObs = new ResizeObserver(() => {
      if (this.active) {
        this.resizeCanvas();
        this.requestFrame();
      }
    });
    this.resizeObs.observe(this.stageEl);

    this.modeGraphBtn.addEventListener("click", () => void this.switchMode("graph"));
    this.modeCanvasBtn.addEventListener("click", () => void this.switchMode("canvas"));

    this.modelSelectEl.addEventListener("change", () => {
      this.config.modelFilter = this.modelSelectEl.value;
      void api.saveMapConfig(this.config);
      if (this.config.modelFilter !== "all") {
        const match = this.relationTypes.find((t) => t.category === this.config.modelFilter);
        if (match) this.activeBrushTypeId = match.id;
      }
      this.syncToolbar();
      this.rebuildEdges();
      if (this.config.mode === "graph") this.wakePhysics(0.45);
      else this.requestFrame();
    });

    this.brushSelectEl.addEventListener("change", () => {
      this.activeBrushTypeId = this.brushSelectEl.value;
    });

    this.filterInputEl.addEventListener("input", () => {
      this.filterQuery = this.filterInputEl.value.trim().toLowerCase();
      this.requestFrame();
    });
    this.filterInputEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        this.filterInputEl.value = "";
        this.filterQuery = "";
        this.filterInputEl.blur();
        this.requestFrame();
      } else if (e.key === "Enter" && this.filterQuery) {
        const hit = this.nodes.find((n) =>
          (n.title || "Tanpa judul").toLowerCase().includes(this.filterQuery),
        );
        if (hit) {
          this.selectedNodeKey = hit.key;
          this.selectedEdgeKey = null;
          this.centerOnNode(hit, Math.max(this.zoom, 1));
          this.renderInspector();
        }
      }
    });

    this.mentionsChip.addEventListener("click", () => {
      this.config.showMentions = !this.config.showMentions;
      void api.saveMapConfig(this.config);
      this.syncToolbar();
      this.rebuildEdges();
      if (this.config.mode === "graph") this.wakePhysics(0.35);
      else this.requestFrame();
    });

    this.hierarchyChip.addEventListener("click", () => {
      this.config.showHierarchy = !this.config.showHierarchy;
      void api.saveMapConfig(this.config);
      this.syncToolbar();
      this.rebuildEdges();
      if (this.config.mode === "graph") this.wakePhysics(0.35);
      else this.requestFrame();
    });

    this.rootChip.addEventListener("click", () => {
      this.includeProjectRoot = !this.includeProjectRoot;
      this.syncToolbar();
      this.rebuildGraph(false);
      if (this.config.mode === "graph") this.wakePhysics(0.45);
      else this.requestFrame();
    });

    this.layoutSelectEl.addEventListener("change", () => {
      const val = this.layoutSelectEl.value;
      this.layoutSelectEl.value = "";
      if (!val || this.locked) return;
      if (val === "unpin") {
        this.unpinAll();
      } else if (val === "lr" || val === "tb" || val === "grid") {
        this.applyFlowLayout(val);
      }
    });

    this.connectBtn.addEventListener("click", () => {
      if (this.locked) return;
      this.connectMode = !this.connectMode;
      this.connectSourceKey = null;
      this.syncToolbar();
      if (this.connectMode) {
        this.host.toast("Mode hubungkan aktif — klik item asal lalu klik item tujuan");
      }
      this.requestFrame();
    });

    this.addCardBtn.addEventListener("click", () => {
      if (this.locked) return;
      const center = this.screenToWorld(this.stageEl.clientWidth / 2, this.stageEl.clientHeight / 2);
      void this.createCardAt(center.x, center.y);
    });

    this.addPageBtn.addEventListener("click", () => {
      if (this.locked) return;
      this.togglePagePicker();
    });

    this.typesBtn.addEventListener("click", () => this.openTypeManager());

    this.root.querySelector(".rmap-zoom-bar")?.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-zoom]");
      if (!btn) return;
      const act = btn.dataset.zoom;
      if (act === "in") this.zoomBy(1.22);
      else if (act === "out") this.zoomBy(1 / 1.22);
      else if (act === "reset") {
        this.zoom = 1;
        this.syncZoomLabel();
        this.requestFrame();
      } else if (act === "fit") {
        this.fitView(true);
      } else if (act === "full") {
        this.expandedFull = !this.expandedFull;
        this.root.classList.toggle("is-fullscreen", this.expandedFull);
        this.fullToggleBtn.classList.toggle("on", this.expandedFull);
        this.resizeCanvas();
        this.fitView(true);
      }
    });

    // Empty state shortcuts
    this.emptyOverlayEl.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-empty-act]");
      if (!btn || this.locked) return;
      const act = btn.dataset.emptyAct;
      if (act === "new-sub") {
        void (async () => {
          const created = await this.host.createPage(this.targetChildParentId());
          if (!created) return;
          if (this.scopeMeta()?.kind === "map") {
            await this.placeExistingPage(created.id, 0, 0);
          } else {
            await this.reloadPagesOnly();
          }
          this.host.toast("Sub-halaman ditambahkan ke project ini");
        })();
      } else if (act === "pick") {
        this.togglePagePicker();
      } else if (act === "card") {
        void this.createCardAt(0, 0);
      } else if (act === "siblings") {
        void this.importContextPages();
      }
    });

    // Drag & drop page directly from Notion sidebar
    this.stageEl.addEventListener("dragover", (e) => {
      if (this.locked) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    });
    this.stageEl.addEventListener("drop", (e) => {
      if (this.locked) return;
      const raw = e.dataTransfer?.getData("text/plain") ?? "";
      if (!raw.startsWith("ennoia-page:")) return;
      e.preventDefault();
      const pageId = raw.slice("ennoia-page:".length).trim();
      if (!pageId || pageId === this.scopeId) return;
      const rect = this.canvasEl.getBoundingClientRect();
      const world = this.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      void this.placeExistingPage(pageId, world.x, world.y);
    });

    // Canvas mouse & wheel interactions
    this.canvasEl.addEventListener("mousedown", (e) => this.onMouseDown(e));
    window.addEventListener("mousemove", (e) => this.onMouseMove(e));
    window.addEventListener("mouseup", (e) => this.onMouseUp(e));
    this.canvasEl.addEventListener("dblclick", (e) => this.onDoubleClick(e));
    this.canvasEl.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = this.canvasEl.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.zoomAt(sx, sy, factor);
      },
      { passive: false },
    );

    // Keyboard shortcuts when working on the canvas
    window.addEventListener("keydown", (e) => {
      if (!this.active) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.key === "Escape") {
        if (!this.pickerPopEl.hidden || !this.typesPopEl.hidden) {
          this.closePopovers();
          return;
        }
        if (this.connectMode) {
          this.connectMode = false;
          this.connectSourceKey = null;
          this.syncToolbar();
          this.requestFrame();
          return;
        }
        if (this.selectedNodeKey || this.selectedEdgeKey) {
          this.selectedNodeKey = null;
          this.selectedEdgeKey = null;
          this.renderInspector();
          this.requestFrame();
        }
      } else if ((e.key === "Delete" || e.key === "Backspace") && !this.locked) {
        if (this.selectedEdgeKey) {
          const edge = this.renderEdges.find((ed) => ed.key === this.selectedEdgeKey);
          if (edge?.relation) {
            e.preventDefault();
            void this.removeRelation(edge.relation.id);
          }
        } else if (this.selectedNodeKey) {
          const node = this.nodeByKey.get(this.selectedNodeKey);
          if (node?.kind === "card") {
            e.preventDefault();
            void this.removeCard(node.id);
          } else if (node?.kind === "page" && this.canDetachPageNode(node.id)) {
            e.preventDefault();
            void this.detachPageFromMap(node.id);
          }
        }
      }
    });

    // Inspector delegated events
    this.inspectorEl.addEventListener("click", (e) => this.onInspectorClick(e));
    this.inspectorEl.addEventListener("change", (e) => this.onInspectorChange(e));
    this.inspectorEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.target as HTMLElement).matches("input[type='text']")) {
        e.preventDefault();
        (e.target as HTMLInputElement).blur();
      }
    });

    // Picker popover events
    this.pickerPopEl.addEventListener("input", (e) => {
      if ((e.target as HTMLElement).matches(".rmap-pick-search")) {
        this.renderPickerList((e.target as HTMLInputElement).value);
      }
    });
    this.pickerPopEl.addEventListener("change", (e) => {
      if ((e.target as HTMLElement).matches("[data-pick-ext]")) {
        this.pickerIncludeExternal = (e.target as HTMLInputElement).checked;
        const q = this.pickerPopEl.querySelector<HTMLInputElement>(".rmap-pick-search")?.value ?? "";
        this.renderPickerList(q);
      }
    });
    this.pickerPopEl.addEventListener("click", (e) => this.onPickerClick(e));

    // Relation types manager events
    this.typesPopEl.addEventListener("click", (e) => this.onTypeManagerClick(e));
    this.typesPopEl.addEventListener("submit", (e) => {
      e.preventDefault();
      void this.submitRelationTypeForm();
    });
  }

  private closePopovers(): void {
    this.pickerPopEl.hidden = true;
    this.typesPopEl.hidden = true;
  }

  // ------------------------------------------------------------------ Graph & Edge building

  private pageSubLabel(page: PageMeta, byId: Map<string, PageMeta>): string {
    if (page.kind === "db") return "Database";
    if (page.kind === "map") return "Peta";
    if (page.parentId && byId.get(page.parentId)?.kind === "db") return "Baris DB";
    return "Halaman";
  }

  private pageStatus(page: PageMeta, byId: Map<string, PageMeta>): string {
    if (page.parentId && byId.get(page.parentId)?.kind === "db") {
      return normalizeStatus(page.props?.status);
    }
    return "";
  }

  private scopeMeta(): PageMeta | undefined {
    return this.host.getPages().find((p) => p.id === this.scopeId);
  }

  /** Parent folder/database under which new pages or promoted cards created in this project should live. */
  private targetChildParentId(): string | null {
    const meta = this.scopeMeta();
    if (!meta) return this.parentPageId;
    if (meta.kind === "map") return meta.parentId;
    return meta.id;
  }

  /** True when a page node was attached manually (not an inherent sub-page of this project folder) and can be detached. */
  private canDetachPageNode(pageId: string): boolean {
    if (this.scopeId === GLOBAL_MAP_SCOPE || pageId === this.scopeId) return false;
    const meta = this.scopeMeta();
    if (meta?.kind === "map") return true;
    return !isUnderProject(this.host.getPages(), pageId, this.scopeId);
  }

  private rebuildGraph(resetPositions: boolean): void {
    const allPages = this.host.getPages();
    const visiblePages = allPages.filter((p) => isPageVisible(allPages, p));
    const byId = new Map(visiblePages.map((p) => [p.id, p]));
    const prevByKey = resetPositions ? new Map<string, GraphNode>() : this.nodeByKey;

    const pagesInScope =
      this.scopeId === GLOBAL_MAP_SCOPE
        ? visiblePages
        : projectScopePages(
            allPages,
            this.scopeId,
            new Set(this.placements.keys()),
            this.includeProjectRoot,
          );

    const nextNodes: GraphNode[] = [];
    const totalCount = pagesInScope.length + this.cards.length;

    pagesInScope.forEach((page, idx) => {
      const key = nodeKey("page", page.id);
      const prev = prevByKey.get(key);
      const placed = this.placements.get(page.id);
      const angle = idx * 2.399963229728653; // golden angle
      const radius = 65 * Math.sqrt(idx + 1) + (totalCount > 12 ? 30 : 0);
      const x = placed ? placed.x : prev ? prev.x : Math.cos(angle) * radius;
      const y = placed ? placed.y : prev ? prev.y : Math.sin(angle) * radius;
      const pinned = this.config.mode === "canvas" ? true : Boolean(placed?.pinned);
      nextNodes.push({
        key,
        id: page.id,
        kind: "page",
        title: page.title.trim() || "Tanpa judul",
        icon: page.icon || (page.kind === "db" ? "🗂️" : page.kind === "map" ? "🗺️" : "📄"),
        subLabel: this.pageSubLabel(page, byId),
        status: this.pageStatus(page, byId),
        note: page.props?.note ?? "",
        color: "",
        x,
        y,
        vx: prev?.vx ?? 0,
        vy: prev?.vy ?? 0,
        pinned,
        degree: 0,
      });
    });

    this.cards.forEach((card) => {
      const key = nodeKey("card", card.id);
      const prev = prevByKey.get(key);
      nextNodes.push({
        key,
        id: card.id,
        kind: "card",
        title: card.title.trim() || "Kartu baru",
        icon: card.icon || "🧩",
        subLabel: "Kartu",
        status: card.status || "",
        note: card.note || "",
        color: card.color || "",
        x: Number.isFinite(card.x) ? card.x : (prev?.x ?? 0),
        y: Number.isFinite(card.y) ? card.y : (prev?.y ?? 0),
        vx: prev?.vx ?? 0,
        vy: prev?.vy ?? 0,
        pinned: this.config.mode === "canvas",
        degree: 0,
      });
    });

    this.nodes = nextNodes;
    this.nodeByKey = new Map(nextNodes.map((n) => [n.key, n]));
    if (this.selectedNodeKey && !this.nodeByKey.has(this.selectedNodeKey)) {
      this.selectedNodeKey = null;
    }
    this.rebuildEdges();
    this.renderEmptyOverlay();
  }

  private rebuildEdges(): void {
    const typeById = new Map(this.relationTypes.map((t) => [t.id, t]));
    for (const n of this.nodes) n.degree = 0;

    const rawEdges: Omit<RenderEdge, "curveOffset" | "midX" | "midY" | "ctrlX" | "ctrlY">[] = [];
    const occupiedAutoPairs = new Set<string>();

    for (const rel of this.relations) {
      const src = this.nodeByKey.get(nodeKey(rel.sourceKind, rel.sourceId));
      const dst = this.nodeByKey.get(nodeKey(rel.targetKind, rel.targetId));
      if (!src || !dst || src.key === dst.key) continue;
      const rt = typeById.get(rel.typeId);
      if (!matchesModelFilter(rel, rt, this.config.modelFilter)) continue;

      const dir = effectiveDirection(rel, rt);
      const label = effectiveRelationLabel(rel, rt);
      const color = rt?.color || "#6366f1";
      const lineStyle: RelationLineStyle = rt?.lineStyle === "dashed" ? "dashed" : "solid";
      rawEdges.push({
        key: `rel:${rel.id}`,
        relation: rel,
        autoKind: "",
        source: src,
        target: dst,
        label,
        color,
        direction: dir,
        lineStyle,
      });
      src.degree++;
      dst.degree++;
      occupiedAutoPairs.add([src.key, dst.key].sort().join("|"));
    }

    if (this.config.showHierarchy) {
      const allPages = this.host.getPages();
      for (const p of allPages) {
        if (!p.parentId || p.trashed) continue;
        const src = this.nodeByKey.get(nodeKey("page", p.parentId));
        const dst = this.nodeByKey.get(nodeKey("page", p.id));
        if (!src || !dst || src.key === dst.key) continue;
        const pair = [src.key, dst.key].sort().join("|");
        if (occupiedAutoPairs.has(pair)) continue;
        occupiedAutoPairs.add(pair);
        rawEdges.push({
          key: `hier:${p.parentId}->${p.id}`,
          relation: null,
          autoKind: "hierarchy",
          source: src,
          target: dst,
          label: "",
          color: "",
          direction: "forward",
          lineStyle: "solid",
        });
        src.degree++;
        dst.degree++;
      }
    }

    if (this.config.showMentions) {
      for (const link of this.autoLinks) {
        const src = this.nodeByKey.get(nodeKey("page", link.sourceId));
        const dst = this.nodeByKey.get(nodeKey("page", link.targetId));
        if (!src || !dst || src.key === dst.key) continue;
        const pair = [src.key, dst.key].sort().join("|");
        if (occupiedAutoPairs.has(pair)) continue;
        occupiedAutoPairs.add(pair);
        rawEdges.push({
          key: `auto:${link.kind}:${link.sourceId}->${link.targetId}`,
          relation: null,
          autoKind: link.kind,
          source: src,
          target: dst,
          label: link.kind === "embed" ? "/halaman" : "@sebutan",
          color: "",
          direction: "forward",
          lineStyle: "dashed",
        });
        src.degree++;
        dst.degree++;
      }
    }

    // Group parallel edges between the same unordered pair so curves never overlap
    const groups = new Map<string, typeof rawEdges>();
    for (const edge of rawEdges) {
      const pair = [edge.source.key, edge.target.key].sort().join("|");
      if (!groups.has(pair)) groups.set(pair, []);
      groups.get(pair)!.push(edge);
    }

    const built: RenderEdge[] = [];
    for (const list of groups.values()) {
      const count = list.length;
      list.forEach((edge, i) => {
        const canonicalForward = edge.source.key < edge.target.key;
        const centered = i - (count - 1) / 2;
        const offset = centered * 40 * (canonicalForward ? 1 : -1);
        built.push({
          ...edge,
          curveOffset: offset,
          midX: 0,
          midY: 0,
          ctrlX: 0,
          ctrlY: 0,
        });
      });
    }

    this.renderEdges = built;
    if (this.selectedEdgeKey && !this.renderEdges.some((e) => e.key === this.selectedEdgeKey)) {
      this.selectedEdgeKey = null;
    }
    this.host.onStatsChange(this.nodes.length, this.renderEdges.length);
  }

  private renderEmptyOverlay(): void {
    const isEmptyMap = this.scopeId !== GLOBAL_MAP_SCOPE && this.nodes.length === 0;
    this.emptyOverlayEl.hidden = !isEmptyMap;
    if (!isEmptyMap) return;
    const allPages = this.host.getPages();
    const meta = this.scopeMeta();
    const isMapBoard = meta?.kind === "map";
    const isDb = meta?.kind === "db";
    const scopeTitle = meta?.title.trim() || "Project ini";
    const hasContextSiblings =
      isMapBoard &&
      allPages.some(
        (p) =>
          p.id !== this.scopeId &&
          isPageVisible(allPages, p) &&
          p.parentId === this.parentPageId,
      );
    this.emptyOverlayEl.innerHTML = `
      <div class="rmap-empty-card">
        <div class="rmap-empty-icon">${escapeHtml(meta?.icon || "🗺️")}</div>
        <div class="rmap-empty-title">Graph "${escapeHtml(scopeTitle)}" masih kosong</div>
        <p class="rmap-empty-desc">
          Graph ini khusus untuk <b>${escapeHtml(scopeTitle)}</b> saja sehingga tidak tercampur dengan halaman atau project lain.
          Tambahkan ${isDb ? "baris fitur" : "sub-halaman fitur/materi"} atau buat kartu konsep bebas untuk mulai memetakan kesinambungan.
        </p>
        <div class="rmap-empty-actions">
          <button type="button" class="rmap-btn primary" data-empty-act="new-sub">＋ ${isDb ? "Buat baris baru" : "Buat sub-halaman baru"}</button>
          <button type="button" class="rmap-btn" data-empty-act="card">🧩 Buat kartu fitur bebas</button>
          <button type="button" class="rmap-btn" data-empty-act="pick">📄 Tambah halaman lain</button>
          ${
            hasContextSiblings
              ? `<button type="button" class="rmap-btn" data-empty-act="siblings">📥 Masukkan halaman sefolder</button>`
              : ""
          }
        </div>
      </div>
    `;
  }

  private syncToolbar(): void {
    const isGraph = this.config.mode === "graph";
    this.modeGraphBtn.classList.toggle("active", isGraph);
    this.modeCanvasBtn.classList.toggle("active", !isGraph);
    this.modeGraphBtn.setAttribute("aria-pressed", String(isGraph));
    this.modeCanvasBtn.setAttribute("aria-pressed", String(!isGraph));

    // Model filter options
    const extraCats = Array.from(
      new Set(
        this.relationTypes
          .map((t) => t.category.trim().toLowerCase())
          .filter((c) => c && !MODEL_CATEGORIES.some((m) => m.id === c)),
      ),
    );
    this.modelSelectEl.innerHTML =
      MODEL_CATEGORIES.map(
        (m) =>
          `<option value="${m.id}"${this.config.modelFilter === m.id ? " selected" : ""}>${m.icon} ${escapeHtml(m.label)}</option>`,
      ).join("") +
      extraCats
        .map(
          (c) =>
            `<option value="${escapeHtml(c)}"${this.config.modelFilter === c ? " selected" : ""}>🏷️ ${escapeHtml(c)}</option>`,
        )
        .join("");

    // Brush relation type options grouped by model category
    const grouped = new Map<string, RelationType[]>();
    for (const t of this.relationTypes) {
      const cat = t.category || "kustom";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat)!.push(t);
    }
    let brushHtml = "";
    for (const [cat, list] of grouped.entries()) {
      brushHtml += `<optgroup label="${escapeHtml(categoryLabel(cat))}">`;
      for (const t of list) {
        const sym = directionSymbol(t.direction);
        brushHtml += `<option value="${escapeHtml(t.id)}"${t.id === this.activeBrushTypeId ? " selected" : ""}>${sym} ${escapeHtml(t.name)}</option>`;
      }
      brushHtml += `</optgroup>`;
    }
    brushHtml += `<option value=""${this.activeBrushTypeId === "" ? " selected" : ""}>→ Garis bebas (tanpa tipe)</option>`;
    this.brushSelectEl.innerHTML = brushHtml;

    this.mentionsChip.classList.toggle("on", this.config.showMentions);
    this.hierarchyChip.classList.toggle("on", this.config.showHierarchy);
    const isMapBoard = this.scopeMeta()?.kind === "map";
    this.rootChip.hidden = Boolean(isMapBoard) || this.scopeId === GLOBAL_MAP_SCOPE;
    this.rootChip.classList.toggle("on", this.includeProjectRoot);
    this.connectBtn.classList.toggle("on", this.connectMode);
    this.syncZoomLabel();
  }

  private syncZoomLabel(): void {
    this.zoomLabelEl.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  // ------------------------------------------------------------------ Mode & Auto-Layout

  private async switchMode(mode: "graph" | "canvas"): Promise<void> {
    if (this.config.mode === mode) return;
    this.config.mode = mode;
    await api.saveMapConfig(this.config);
    if (mode === "canvas") {
      // Freeze current positions onto the canvas so nothing jumps
      for (const n of this.nodes) {
        n.pinned = true;
        if (n.kind === "page") this.dirtyPlacementIds.add(n.id);
      }
      this.stopLoop();
      this.scheduleSavePlacements();
      this.requestFrame();
    } else {
      for (const n of this.nodes) {
        n.pinned = Boolean(this.placements.get(n.id)?.pinned) && n.kind === "page";
      }
      this.wakePhysics(0.8);
    }
    this.syncToolbar();
    this.renderInspector();
  }

  private applyFlowLayout(kind: FlowLayoutKind): void {
    if (this.nodes.length === 0) return;
    const keys = this.nodes.map((n) => n.key);
    const edges = this.renderEdges.map((e) => ({
      source: e.source.key,
      target: e.target.key,
      direction: e.direction,
      isExplicit: Boolean(e.relation),
    }));
    const applyPositions = (coords: Map<string, { x: number; y: number }>) => {
      const cardUpdates: MapCard[] = [];
      for (const n of this.nodes) {
        const pt = coords.get(n.key);
        if (!pt) continue;
        n.x = pt.x;
        n.y = pt.y;
        n.vx = 0;
        n.vy = 0;
        n.pinned = true;
        if (n.kind === "page") {
          this.placements.set(n.id, {
            scopeId: this.scopeId,
            nodeId: n.id,
            x: n.x,
            y: n.y,
            pinned: true,
          });
          this.dirtyPlacementIds.add(n.id);
        } else {
          const card = this.cards.find((c) => c.id === n.id);
          if (card) {
            card.x = n.x;
            card.y = n.y;
            cardUpdates.push(card);
          }
        }
      }
      this.scheduleSavePlacements();
      for (const c of cardUpdates) {
        void api.updateMapCard(c);
      }
      this.fitView(true);
      this.host.toast(
        kind === "lr"
          ? "Disusun mengikuti alur kiri → kanan"
          : kind === "tb"
            ? "Disusun mengikuti alur atas → bawah"
            : "Disusun dalam grid rapi",
      );
    };

    void api
      .computeGraphFlowLayout(keys, edges, kind)
      .then((res) => {
        if (!res || !Array.isArray(res.positions)) {
          applyPositions(computeFlowLayout(keys, edges, kind));
          return;
        }
        const map = new Map(res.positions.map((p) => [p.key, { x: p.x, y: p.y }]));
        applyPositions(map);
      })
      .catch(() => {
        applyPositions(computeFlowLayout(keys, edges, kind));
      });
  }

  private unpinAll(): void {
    for (const n of this.nodes) {
      n.pinned = false;
      if (n.kind === "page") {
        this.placements.set(n.id, {
          scopeId: this.scopeId,
          nodeId: n.id,
          x: n.x,
          y: n.y,
          pinned: false,
        });
        this.dirtyPlacementIds.add(n.id);
      }
    }
    this.scheduleSavePlacements();
    if (this.config.mode !== "graph") {
      void this.switchMode("graph");
    } else {
      // Offload initial 140-step force stabilization to Rust engine, then settle smoothly
      const inputs = this.nodes.map((n) => ({ key: n.key, x: n.x, y: n.y, pinned: false }));
      const edges = this.renderEdges.map((e) => ({
        source: e.source.key,
        target: e.target.key,
        direction: e.direction,
        isExplicit: Boolean(e.relation),
      }));
      void api
        .computeGraphForceLayout(inputs, edges, 140)
        .then((res) => {
          if (res && Array.isArray(res.positions)) {
            const byKey = new Map(res.positions.map((p) => [p.key, p]));
            for (const n of this.nodes) {
              const p = byKey.get(n.key);
              if (p) {
                n.x = p.x;
                n.y = p.y;
                n.vx = 0;
                n.vy = 0;
              }
            }
            this.scheduleSavePlacements();
            this.fitView(true);
          } else {
            this.wakePhysics(0.95);
          }
        })
        .catch(() => this.wakePhysics(0.95));
    }
    this.renderInspector();
    this.host.toast("Kunci posisi dilepas — menata jaring otomatis");
  }

  // ------------------------------------------------------------------ Physics & Rendering

  private wakePhysics(alpha = 0.65): void {
    if (!this.active || this.config.mode !== "graph") {
      this.requestFrame();
      return;
    }
    this.simAlpha = Math.max(this.simAlpha, alpha);
    this.startLoop();
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      this.rafId = null;
      if (!this.active) return;
      if (this.config.mode === "graph" && this.simAlpha > 0.006) {
        this.stepPhysics();
        this.simAlpha *= 0.965;
        this.draw();
        this.rafId = window.requestAnimationFrame(tick);
      } else {
        this.simAlpha = 0;
        this.draw();
      }
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.simAlpha = 0;
  }

  private requestFrame(): void {
    if (!this.active) return;
    if (this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      if (this.active) this.draw();
    });
  }

  private stepPhysics(): void {
    const n = this.nodes.length;
    if (n <= 1) return;
    const alpha = this.simAlpha;
    const repulsion = 8800;
    const springLen = 165;
    const springK = 0.042;
    const gravity = 0.0085;

    for (let i = 0; i < n; i++) {
      const a = this.nodes[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 4) {
          dx = (Math.random() - 0.5) * 4;
          dy = (Math.random() - 0.5) * 4;
          d2 = dx * dx + dy * dy + 1;
        }
        if (d2 > 520 * 520) continue;
        const d = Math.sqrt(d2);
        const f = ((repulsion / d2) * alpha) / d;
        const fx = dx * f;
        const fy = dy * f;
        if (!a.pinned) {
          a.vx -= fx;
          a.vy -= fy;
        }
        if (!b.pinned) {
          b.vx += fx;
          b.vy += fy;
        }
      }
    }

    for (const edge of this.renderEdges) {
      const a = edge.source;
      const b = edge.target;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const targetLen = edge.relation ? springLen : springLen * 1.15;
      const f = ((d - targetLen) * springK * alpha) / d;
      const fx = dx * f;
      const fy = dy * f;
      if (!a.pinned) {
        a.vx += fx;
        a.vy += fy;
      }
      if (!b.pinned) {
        b.vx -= fx;
        b.vy -= fy;
      }
    }

    for (const node of this.nodes) {
      if (node.pinned) {
        node.vx = 0;
        node.vy = 0;
        continue;
      }
      node.vx -= node.x * gravity * alpha;
      node.vy -= node.y * gravity * alpha;
      node.vx *= 0.78;
      node.vy *= 0.78;
      node.x += clamp(node.vx, -22, 22);
      node.y += clamp(node.vy, -22, 22);
    }
  }

  private resizeCanvas(): void {
    const rect = this.stageEl.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;
    if (this.canvasEl.width !== Math.floor(w * dpr) || this.canvasEl.height !== Math.floor(h * dpr)) {
      this.canvasEl.width = Math.floor(w * dpr);
      this.canvasEl.height = Math.floor(h * dpr);
      this.canvasEl.style.width = `${w}px`;
      this.canvasEl.style.height = `${h}px`;
    }
  }

  private worldToScreen(wx: number, wy: number): { x: number; y: number } {
    const w = this.stageEl.clientWidth;
    const h = this.stageEl.clientHeight;
    return {
      x: wx * this.zoom + this.panX + w / 2,
      y: wy * this.zoom + this.panY + h / 2,
    };
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const w = this.stageEl.clientWidth;
    const h = this.stageEl.clientHeight;
    return {
      x: (sx - w / 2 - this.panX) / this.zoom,
      y: (sy - h / 2 - this.panY) / this.zoom,
    };
  }

  private zoomAt(sx: number, sy: number, factor: number): void {
    const before = this.screenToWorld(sx, sy);
    this.zoom = clamp(this.zoom * factor, 0.24, 2.6);
    const w = this.stageEl.clientWidth;
    const h = this.stageEl.clientHeight;
    this.panX = sx - w / 2 - before.x * this.zoom;
    this.panY = sy - h / 2 - before.y * this.zoom;
    this.syncZoomLabel();
    this.requestFrame();
  }

  private zoomBy(factor: number): void {
    this.zoomAt(this.stageEl.clientWidth / 2, this.stageEl.clientHeight / 2, factor);
  }

  private centerOnNode(node: GraphNode, targetZoom = this.zoom): void {
    this.zoom = clamp(targetZoom, 0.35, 2.2);
    this.panX = -node.x * this.zoom;
    this.panY = -node.y * this.zoom;
    this.syncZoomLabel();
    this.requestFrame();
  }

  public fitView(animateRender = true): void {
    if (this.nodes.length === 0) {
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1;
      this.syncZoomLabel();
      if (animateRender) this.requestFrame();
      return;
    }
    const padX = this.config.mode === "canvas" ? CARD_W / 2 + 54 : 80;
    const padY = this.config.mode === "canvas" ? CARD_H / 2 + 54 : 80;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of this.nodes) {
      minX = Math.min(minX, n.x - padX);
      maxX = Math.max(maxX, n.x + padX);
      minY = Math.min(minY, n.y - padY);
      maxY = Math.max(maxY, n.y + padY);
    }
    const w = Math.max(240, this.stageEl.clientWidth - 64);
    const h = Math.max(200, this.stageEl.clientHeight - 72);
    const spanX = Math.max(220, maxX - minX);
    const spanY = Math.max(180, maxY - minY);
    this.zoom = clamp(Math.min(w / spanX, h / spanY), 0.32, 1.25);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.panX = -cx * this.zoom;
    this.panY = -cy * this.zoom;
    this.syncZoomLabel();
    if (animateRender) this.requestFrame();
  }

  private draw(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = this.stageEl.clientWidth;
    const h = this.stageEl.clientHeight;
    if (w <= 0 || h <= 0) return;

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dark = document.documentElement.dataset.theme === "dark";
    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue("--bg").trim() || (dark ? "#191919" : "#ffffff");
    const cardBg = styles.getPropertyValue("--bg-pop").trim() || (dark ? "#252525" : "#ffffff");
    const sideBg = styles.getPropertyValue("--bg-side").trim() || (dark ? "#202020" : "#f7f7f5");
    const textCol = styles.getPropertyValue("--text").trim() || (dark ? "#e8e7e4" : "#37352f");
    const softCol = styles.getPropertyValue("--text-soft").trim() || (dark ? "#b3b2af" : "#5f5e5b");
    const faintCol = styles.getPropertyValue("--faint").trim() || (dark ? "#7f7e7b" : "#9b9a97");
    const borderCol = styles.getPropertyValue("--border-strong").trim() || (dark ? "#3d3d3d" : "#dcdbd8");
    const accentCol = styles.getPropertyValue("--accent").trim() || "#4f46e5";

    const canvasMode = this.config.mode === "canvas";
    ctx.fillStyle = canvasMode ? sideBg : bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle Notion dot-grid
    const baseStep = 28;
    const step = baseStep * this.zoom;
    if (step >= 11) {
      ctx.fillStyle = dark ? "rgba(255,255,255,0.075)" : "rgba(55,53,47,0.09)";
      const ox = ((this.panX + w / 2) % step + step) % step;
      const oy = ((this.panY + h / 2) % step + step) % step;
      const dotR = canvasMode ? 1.15 : 0.9;
      for (let gx = ox; gx < w; gx += step) {
        for (let gy = oy; gy < h; gy += step) {
          ctx.beginPath();
          ctx.arc(gx, gy, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Neighborhood focus set (when hovering a node in Graph or Canvas)
    const focusKey = this.hoveredNodeKey;
    const neighborKeys = new Set<string>();
    if (focusKey) {
      neighborKeys.add(focusKey);
      for (const e of this.renderEdges) {
        if (e.source.key === focusKey) neighborKeys.add(e.target.key);
        if (e.target.key === focusKey) neighborKeys.add(e.source.key);
      }
    }

    // World space transform
    ctx.save();
    ctx.translate(w / 2 + this.panX, h / 2 + this.panY);
    ctx.scale(this.zoom, this.zoom);

    // 1. Draw Edges
    for (const edge of this.renderEdges) {
      const a = edge.source;
      const b = edge.target;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const ctrlX = (a.x + b.x) / 2 + nx * edge.curveOffset;
      const ctrlY = (a.y + b.y) / 2 + ny * edge.curveOffset;
      edge.ctrlX = ctrlX;
      edge.ctrlY = ctrlY;
      edge.midX = 0.25 * a.x + 0.5 * ctrlX + 0.25 * b.x;
      edge.midY = 0.25 * a.y + 0.5 * ctrlY + 0.25 * b.y;

      const startPt = boundaryPoint(a, ctrlX, ctrlY, canvasMode);
      const endPt = boundaryPoint(b, ctrlX, ctrlY, canvasMode);

      const isSelected = this.selectedEdgeKey === edge.key;
      const isHovered = this.hoveredEdgeKey === edge.key;
      const touchesFocus =
        !focusKey || edge.source.key === focusKey || edge.target.key === focusKey;
      const alpha = isSelected || isHovered ? 1 : touchesFocus ? 0.88 : 0.16;

      const stroke = edge.color || (dark ? "#686763" : "#b5b4b0");
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = isSelected ? accentCol : stroke;
      ctx.lineWidth = isSelected ? 2.8 : isHovered ? 2.4 : edge.relation ? 1.85 : 1.25;
      if (edge.lineStyle === "dashed") {
        ctx.setLineDash([6, 5]);
      } else {
        ctx.setLineDash([]);
      }

      ctx.beginPath();
      ctx.moveTo(startPt.x, startPt.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, endPt.x, endPt.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Arrowheads
      const arrowSize = isSelected ? 9.5 : 8;
      if (edge.direction === "forward" || edge.direction === "both") {
        const ang = Math.atan2(endPt.y - ctrlY, endPt.x - ctrlX);
        this.drawArrowhead(ctx, endPt.x, endPt.y, ang, arrowSize, isSelected ? accentCol : stroke);
      }
      if (edge.direction === "both") {
        const angBack = Math.atan2(startPt.y - ctrlY, startPt.x - ctrlX);
        this.drawArrowhead(
          ctx,
          startPt.x,
          startPt.y,
          angBack,
          arrowSize,
          isSelected ? accentCol : stroke,
        );
      }

      // Edge label pill
      const showLabel =
        Boolean(edge.label) &&
        (Boolean(edge.relation) || isHovered || isSelected || (focusKey && touchesFocus)) &&
        this.zoom >= 0.48;
      if (showLabel) {
        ctx.font = `500 11px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
        const labelText = edge.label.length > 34 ? edge.label.slice(0, 33) + "…" : edge.label;
        const tw = ctx.measureText(labelText).width;
        const pw = tw + 14;
        const ph = 20;
        const px = edge.midX - pw / 2;
        const py = edge.midY - ph / 2;
        roundRectPath(ctx, px, py, pw, ph, 10);
        ctx.fillStyle = cardBg;
        ctx.fill();
        ctx.lineWidth = isSelected ? 1.6 : 1;
        ctx.strokeStyle = isSelected ? accentCol : edge.color || borderCol;
        ctx.stroke();

        ctx.fillStyle = isSelected ? accentCol : edge.color || softCol;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(labelText, edge.midX, edge.midY + 0.5);
      }
      ctx.restore();
    }

    // 2. Live connection drag preview line
    if (this.dragKind === "connect" && this.dragNode) {
      const targetHover =
        this.hoveredNodeKey && this.hoveredNodeKey !== this.dragNode.key
          ? this.nodeByKey.get(this.hoveredNodeKey)
          : undefined;
      const toX = targetHover ? targetHover.x : this.connectCursorWorld.x;
      const toY = targetHover ? targetHover.y : this.connectCursorWorld.y;
      const startPt = boundaryPoint(this.dragNode, toX, toY, canvasMode);
      const endPt = targetHover ? boundaryPoint(targetHover, this.dragNode.x, this.dragNode.y, canvasMode) : { x: toX, y: toY };
      const activeType = this.relationTypes.find((t) => t.id === this.activeBrushTypeId);
      const col = activeType?.color || accentCol;

      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(startPt.x, startPt.y);
      ctx.lineTo(endPt.x, endPt.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const ang = Math.atan2(endPt.y - startPt.y, endPt.x - startPt.x);
      this.drawArrowhead(ctx, endPt.x, endPt.y, ang, 9, col);
      ctx.restore();
    }

    // 3. Draw Nodes
    for (const node of this.nodes) {
      const isSelected =
        this.selectedNodeKey === node.key || this.connectSourceKey === node.key;
      const isHovered = this.hoveredNodeKey === node.key;
      const matchesSearch =
        !this.filterQuery ||
        node.title.toLowerCase().includes(this.filterQuery) ||
        node.note.toLowerCase().includes(this.filterQuery);
      const inFocus = !focusKey || neighborKeys.has(node.key);
      const alpha = !matchesSearch ? 0.2 : inFocus || isSelected ? 1 : 0.24;

      ctx.save();
      ctx.globalAlpha = alpha;
      if (canvasMode) {
        this.drawCanvasCard(
          ctx,
          node,
          isSelected,
          isHovered,
          dark,
          cardBg,
          textCol,
          softCol,
          faintCol,
          borderCol,
          accentCol,
        );
      } else {
        this.drawGraphNode(
          ctx,
          node,
          isSelected,
          isHovered,
          dark,
          cardBg,
          textCol,
          softCol,
          borderCol,
          accentCol,
        );
      }
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  private drawArrowhead(
    ctx: CanvasRenderingContext2D,
    tipX: number,
    tipY: number,
    angle: number,
    size: number,
    color: string,
  ): void {
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, -size * 0.56);
    ctx.lineTo(-size * 0.82, 0);
    ctx.lineTo(-size, size * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private statusTint(status: string, dark: boolean): { bg: string; fg: string } | null {
    switch (status) {
      case "selesai":
        return dark ? { bg: "rgba(34,197,94,0.2)", fg: "#86efac" } : { bg: "#dcfce7", fg: "#166534" };
      case "jalan":
        return dark ? { bg: "rgba(59,130,246,0.22)", fg: "#93c5fd" } : { bg: "#dbeafe", fg: "#1d4ed8" };
      case "tertunda":
        return dark ? { bg: "rgba(245,158,11,0.22)", fg: "#fcd34d" } : { bg: "#fef3c7", fg: "#92400e" };
      case "belum":
        return dark ? { bg: "rgba(148,163,184,0.18)", fg: "#cbd5e1" } : { bg: "#f1f5f9", fg: "#475569" };
      default:
        return null;
    }
  }

  private drawGraphNode(
    ctx: CanvasRenderingContext2D,
    node: GraphNode,
    isSelected: boolean,
    isHovered: boolean,
    dark: boolean,
    cardBg: string,
    textCol: string,
    softCol: string,
    borderCol: string,
    accentCol: string,
  ): void {
    const r = GRAPH_R + Math.min(10, node.degree * 1.4);
    const ringCol =
      node.color ||
      (node.status === "selesai"
        ? "#10b981"
        : node.status === "jalan"
          ? "#3b82f6"
          : node.kind === "card"
            ? "#8b5cf6"
            : accentCol);

    if (isSelected || isHovered) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, r + 5, 0, Math.PI * 2);
      ctx.fillStyle = dark ? "rgba(139,135,255,0.2)" : "rgba(79,70,229,0.14)";
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
    ctx.fillStyle = cardBg;
    ctx.shadowColor = dark ? "rgba(0,0,0,0.45)" : "rgba(15,15,23,0.1)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.lineWidth = isSelected ? 2.6 : isHovered ? 2.1 : 1.6;
    ctx.strokeStyle = isSelected || isHovered || node.degree > 0 ? ringCol : borderCol;
    if (node.kind === "card") ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `${Math.round(r * 0.82)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(node.icon, node.x, node.y + 1);

    if (node.pinned) {
      ctx.beginPath();
      ctx.arc(node.x + r * 0.7, node.y - r * 0.7, 4, 0, Math.PI * 2);
      ctx.fillStyle = accentCol;
      ctx.fill();
    }

    // Quick-connect port on hover
    if ((isHovered || isSelected) && !this.locked) {
      const px = node.x + r + 8;
      const py = node.y;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fillStyle = accentCol;
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 10px sans-serif";
      ctx.fillText("+", px, py + 0.5);
    }

    if (this.zoom >= 0.42) {
      const label = node.title.length > 28 ? node.title.slice(0, 27) + "…" : node.title;
      ctx.font = `${isSelected ? "600" : "500"} 12.5px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = isSelected ? textCol : softCol;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(label, node.x, node.y + r + 7);
    }
  }

  private drawCanvasCard(
    ctx: CanvasRenderingContext2D,
    node: GraphNode,
    isSelected: boolean,
    isHovered: boolean,
    dark: boolean,
    cardBg: string,
    textCol: string,
    softCol: string,
    faintCol: string,
    borderCol: string,
    accentCol: string,
  ): void {
    const x = node.x - CARD_W / 2;
    const y = node.y - CARD_H / 2;

    ctx.save();
    roundRectPath(ctx, x, y, CARD_W, CARD_H, 10);
    ctx.fillStyle = cardBg;
    ctx.shadowColor = dark ? "rgba(0,0,0,0.42)" : "rgba(15,15,23,0.08)";
    ctx.shadowBlur = isSelected || isHovered ? 16 : 8;
    ctx.shadowOffsetY = 2;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.lineWidth = isSelected ? 2.2 : isHovered ? 1.6 : 1;
    ctx.strokeStyle = isSelected ? accentCol : node.color || borderCol;
    ctx.stroke();

    // Left accent strip if card has custom color or status
    const stripCol =
      node.color ||
      (node.status === "selesai"
        ? "#10b981"
        : node.status === "jalan"
          ? "#3b82f6"
          : node.status === "tertunda"
            ? "#f59e0b"
            : "");
    if (stripCol) {
      ctx.save();
      roundRectPath(ctx, x, y, CARD_W, CARD_H, 10);
      ctx.clip();
      ctx.fillStyle = stripCol;
      ctx.fillRect(x, y, 4, CARD_H);
      ctx.restore();
    }

    // Icon & Title
    ctx.font = `17px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(node.icon, x + 13, y + 24);

    ctx.font = `600 13.5px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = textCol;
    const maxTitleW = CARD_W - 48;
    let title = node.title;
    if (ctx.measureText(title).width > maxTitleW) {
      while (title.length > 4 && ctx.measureText(title + "…").width > maxTitleW) {
        title = title.slice(0, -1);
      }
      title += "…";
    }
    ctx.fillText(title, x + 37, y + 24);

    // Subtitle / Status pill / Note preview
    const tint = this.statusTint(node.status, dark);
    let badgeEndX = x + 13;
    ctx.font = `500 11px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = faintCol;
    ctx.fillText(node.subLabel, badgeEndX, y + 50);
    badgeEndX += ctx.measureText(node.subLabel).width + 8;

    if (tint) {
      const sText = statusLabel(node.status);
      const sw = ctx.measureText(sText).width + 12;
      roundRectPath(ctx, badgeEndX, y + 41, sw, 18, 9);
      ctx.fillStyle = tint.bg;
      ctx.fill();
      ctx.fillStyle = tint.fg;
      ctx.fillText(sText, badgeEndX + 6, y + 50.5);
      badgeEndX += sw + 6;
    }

    if (node.note.trim()) {
      ctx.font = `400 11px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = softCol;
      const cleanNote = node.note.trim().replace(/\s+/g, " ");
      const maxNoteW = CARD_W - 26;
      let snippet = cleanNote;
      if (ctx.measureText(snippet).width > maxNoteW) {
        while (snippet.length > 4 && ctx.measureText(snippet + "…").width > maxNoteW) {
          snippet = snippet.slice(0, -1);
        }
        snippet += "…";
      }
      ctx.fillText(snippet, x + 13, y + 68);
    }

    ctx.restore();

    // 4 connector ports when hovered/selected
    if ((isHovered || isSelected) && !this.locked) {
      const ports = this.cardPorts(node);
      for (const p of ports) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = accentCol;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = cardBg;
        ctx.stroke();
      }
    }
  }

  private cardPorts(node: GraphNode): Array<{ x: number; y: number }> {
    return [
      { x: node.x, y: node.y - CARD_H / 2 },
      { x: node.x + CARD_W / 2, y: node.y },
      { x: node.x, y: node.y + CARD_H / 2 },
      { x: node.x - CARD_W / 2, y: node.y },
    ];
  }

  // ------------------------------------------------------------------ Hit Testing & Pointer Events

  private hitTestPort(wx: number, wy: number): GraphNode | null {
    if (this.locked) return null;
    const tol = 10 / Math.max(0.5, this.zoom);
    if (this.config.mode === "canvas") {
      for (let i = this.nodes.length - 1; i >= 0; i--) {
        const node = this.nodes[i];
        if (this.hoveredNodeKey !== node.key && this.selectedNodeKey !== node.key) continue;
        for (const p of this.cardPorts(node)) {
          if (Math.hypot(wx - p.x, wy - p.y) <= tol) return node;
        }
      }
    } else {
      for (let i = this.nodes.length - 1; i >= 0; i--) {
        const node = this.nodes[i];
        if (this.hoveredNodeKey !== node.key && this.selectedNodeKey !== node.key) continue;
        const r = GRAPH_R + Math.min(10, node.degree * 1.4);
        if (Math.hypot(wx - (node.x + r + 8), wy - node.y) <= tol) return node;
      }
    }
    return null;
  }

  private hitTestNode(wx: number, wy: number): GraphNode | null {
    if (this.config.mode === "canvas") {
      for (let i = this.nodes.length - 1; i >= 0; i--) {
        const n = this.nodes[i];
        if (
          wx >= n.x - CARD_W / 2 &&
          wx <= n.x + CARD_W / 2 &&
          wy >= n.y - CARD_H / 2 &&
          wy <= n.y + CARD_H / 2
        ) {
          return n;
        }
      }
      return null;
    }
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      const r = GRAPH_R + Math.min(10, n.degree * 1.4) + 4;
      if (Math.hypot(wx - n.x, wy - n.y) <= r) return n;
    }
    return null;
  }

  private hitTestEdge(wx: number, wy: number): RenderEdge | null {
    const tol = 11 / Math.max(0.5, this.zoom);
    for (let i = this.renderEdges.length - 1; i >= 0; i--) {
      const e = this.renderEdges[i];
      // Check label pill first
      if (e.label && Math.abs(wx - e.midX) <= 56 && Math.abs(wy - e.midY) <= 13) {
        return e;
      }
      const d = distToQuadBezier(
        wx,
        wy,
        e.source.x,
        e.source.y,
        e.ctrlX,
        e.ctrlY,
        e.target.x,
        e.target.y,
      );
      if (d <= tol) return e;
    }
    return null;
  }

  private onMouseDown(e: MouseEvent): void {
    if (e.button !== 0 && e.button !== 1) return;
    this.closePopovers();
    const rect = this.canvasEl.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = this.screenToWorld(sx, sy);

    this.dragStartX = sx;
    this.dragStartY = sy;
    this.dragMoved = false;

    if (e.button === 1) {
      this.dragKind = "pan";
      return;
    }

    const portNode = this.hitTestPort(world.x, world.y);
    if (portNode && !this.locked) {
      this.dragKind = "connect";
      this.dragNode = portNode;
      this.connectCursorWorld = world;
      this.requestFrame();
      return;
    }

    const node = this.hitTestNode(world.x, world.y);
    if (node) {
      if (e.shiftKey && !this.locked) {
        this.dragKind = "connect";
        this.dragNode = node;
        this.connectCursorWorld = world;
        this.requestFrame();
        return;
      }
      if (this.connectMode && !this.locked) {
        if (!this.connectSourceKey) {
          this.connectSourceKey = node.key;
          this.selectedNodeKey = node.key;
          this.selectedEdgeKey = null;
          this.renderInspector();
          this.requestFrame();
        } else if (this.connectSourceKey !== node.key) {
          const src = this.nodeByKey.get(this.connectSourceKey);
          this.connectSourceKey = null;
          if (src) void this.connectNodes(src, node);
        } else {
          this.connectSourceKey = null;
          this.requestFrame();
        }
        return;
      }

      this.selectedNodeKey = node.key;
      this.selectedEdgeKey = null;
      this.renderInspector();
      if (!this.locked) {
        this.dragKind = "node";
        this.dragNode = node;
        this.dragNodeOrigX = node.x;
        this.dragNodeOrigY = node.y;
        this.dragNodeWasPinned = node.pinned;
        node.pinned = true;
      }
      this.requestFrame();
      return;
    }

    const edge = this.hitTestEdge(world.x, world.y);
    if (edge) {
      this.selectedEdgeKey = edge.key;
      this.selectedNodeKey = null;
      this.renderInspector();
      this.requestFrame();
      return;
    }

    this.selectedNodeKey = null;
    this.selectedEdgeKey = null;
    this.connectSourceKey = null;
    this.renderInspector();
    this.dragKind = "pan";
    this.requestFrame();
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.active) return;
    const rect = this.canvasEl.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (this.dragKind === "pan") {
      const dx = sx - this.dragStartX;
      const dy = sy - this.dragStartY;
      this.dragStartX = sx;
      this.dragStartY = sy;
      this.panX += dx;
      this.panY += dy;
      this.requestFrame();
      return;
    }

    const world = this.screenToWorld(sx, sy);

    if (this.dragKind === "node" && this.dragNode) {
      const dx = (sx - this.dragStartX) / this.zoom;
      const dy = (sy - this.dragStartY) / this.zoom;
      if (Math.hypot(sx - this.dragStartX, sy - this.dragStartY) > 3) {
        this.dragMoved = true;
      }
      this.dragNode.x = this.dragNodeOrigX + dx;
      this.dragNode.y = this.dragNodeOrigY + dy;
      if (this.config.mode === "graph") {
        this.wakePhysics(0.32);
      } else {
        this.requestFrame();
      }
      return;
    }

    if (this.dragKind === "connect" && this.dragNode) {
      this.connectCursorWorld = world;
      const target = this.hitTestNode(world.x, world.y);
      this.hoveredNodeKey = target && target.key !== this.dragNode.key ? target.key : null;
      this.requestFrame();
      return;
    }

    if (sx < 0 || sy < 0 || sx > rect.width || sy > rect.height) {
      if (this.hoveredNodeKey || this.hoveredEdgeKey) {
        this.hoveredNodeKey = null;
        this.hoveredEdgeKey = null;
        this.requestFrame();
      }
      return;
    }

    const portNode = this.hitTestPort(world.x, world.y);
    if (portNode) {
      this.canvasEl.style.cursor = "crosshair";
      return;
    }
    const hitNode = this.hitTestNode(world.x, world.y);
    const hitEdge = hitNode ? null : this.hitTestEdge(world.x, world.y);
    const nextNodeKey = hitNode?.key ?? null;
    const nextEdgeKey = hitEdge?.key ?? null;
    this.canvasEl.style.cursor =
      this.connectMode && hitNode
        ? "crosshair"
        : hitNode || hitEdge
          ? "pointer"
          : "grab";

    if (nextNodeKey !== this.hoveredNodeKey || nextEdgeKey !== this.hoveredEdgeKey) {
      this.hoveredNodeKey = nextNodeKey;
      this.hoveredEdgeKey = nextEdgeKey;
      this.requestFrame();
    }
  }

  private onMouseUp(e: MouseEvent): void {
    if (this.dragKind === "none") return;
    const kind = this.dragKind;
    const node = this.dragNode;
    this.dragKind = "none";
    this.dragNode = null;

    if (kind === "node" && node) {
      if (this.config.mode === "graph" && !this.dragMoved) {
        node.pinned = this.dragNodeWasPinned;
      } else if (this.dragMoved) {
        if (this.config.mode === "graph") {
          node.pinned = this.dragNodeWasPinned;
        } else {
          node.pinned = true;
        }
        if (node.kind === "page") {
          if (this.config.mode === "canvas" || node.pinned || this.scopeId !== GLOBAL_MAP_SCOPE) {
            this.placements.set(node.id, {
              scopeId: this.scopeId,
              nodeId: node.id,
              x: node.x,
              y: node.y,
              pinned: node.pinned,
            });
            this.dirtyPlacementIds.add(node.id);
            this.scheduleSavePlacements();
          }
        } else {
          const card = this.cards.find((c) => c.id === node.id);
          if (card) {
            card.x = node.x;
            card.y = node.y;
            void api.updateMapCard(card);
          }
        }
      }
      this.requestFrame();
      return;
    }

    if (kind === "connect" && node) {
      const rect = this.canvasEl.getBoundingClientRect();
      const world = this.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const target = this.hitTestNode(world.x, world.y);
      if (target && target.key !== node.key) {
        void this.connectNodes(node, target);
      }
      this.requestFrame();
    }
  }

  private onDoubleClick(e: MouseEvent): void {
    const rect = this.canvasEl.getBoundingClientRect();
    const world = this.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const node = this.hitTestNode(world.x, world.y);
    if (node) {
      if (node.kind === "page") {
        this.host.openPage(node.id);
      } else {
        this.selectedNodeKey = node.key;
        this.renderInspector();
        this.inspectorEl.querySelector<HTMLInputElement>('[data-card-field="title"]')?.focus();
      }
      return;
    }
    if (!this.locked && this.config.mode === "canvas" && !this.hitTestEdge(world.x, world.y)) {
      void this.createCardAt(world.x, world.y);
    }
  }

  // ------------------------------------------------------------------ Persistence Actions

  private scheduleSavePlacements(): void {
    if (this.dirtyPlacementIds.size === 0) return;
    if (this.savePosTimer !== null) window.clearTimeout(this.savePosTimer);
    this.savePosTimer = window.setTimeout(() => {
      this.savePosTimer = null;
      void this.flushPlacements();
    }, 260);
  }

  public async flushPlacements(): Promise<void> {
    if (this.savePosTimer !== null) {
      window.clearTimeout(this.savePosTimer);
      this.savePosTimer = null;
    }
    if (this.dirtyPlacementIds.size === 0) return;
    const items: MapPlacement[] = [];
    for (const id of this.dirtyPlacementIds) {
      const p = this.placements.get(id);
      if (p) items.push(p);
    }
    this.dirtyPlacementIds.clear();
    if (items.length > 0) {
      try {
        await api.saveMapPlacements(this.scopeId, items);
      } catch {
        /* ignore background placement save error */
      }
    }
  }

  private async connectNodes(source: GraphNode, target: GraphNode): Promise<void> {
    if (this.locked || source.key === target.key) return;
    try {
      const created = await api.createRelation({
        scopeId: this.scopeId,
        sourceId: source.id,
        sourceKind: source.kind,
        targetId: target.id,
        targetKind: target.kind,
        typeId: this.activeBrushTypeId,
        label: "",
        direction: "",
      });
      if (!created) return;
      this.relations.push(created);
      this.rebuildEdges();
      this.selectedEdgeKey = `rel:${created.id}`;
      this.selectedNodeKey = null;
      this.renderInspector();
      if (this.config.mode === "graph") this.wakePhysics(0.35);
      else this.requestFrame();
    } catch {
      this.host.toast("Gagal membuat relasi");
    }
  }

  private async removeRelation(relationId: string): Promise<void> {
    try {
      await api.deleteRelation(relationId);
      this.relations = this.relations.filter((r) => r.id !== relationId);
      this.selectedEdgeKey = null;
      this.rebuildEdges();
      this.renderInspector();
      this.requestFrame();
      this.host.toast("Relasi dihapus");
    } catch {
      this.host.toast("Gagal menghapus relasi");
    }
  }

  private async createCardAt(x: number, y: number): Promise<void> {
    try {
      const created = await api.createMapCard({
        scopeId: this.scopeId,
        title: "Fitur / Konsep baru",
        icon: "🧩",
        note: "",
        status: "",
        color: "",
        x: Math.round(x),
        y: Math.round(y),
      });
      this.cards.push(created);
      this.rebuildGraph(false);
      this.selectedNodeKey = nodeKey("card", created.id);
      this.selectedEdgeKey = null;
      this.renderInspector();
      this.requestFrame();
      const input = this.inspectorEl.querySelector<HTMLInputElement>('[data-card-field="title"]');
      if (input) {
        input.focus();
        input.select();
      }
    } catch {
      this.host.toast("Gagal membuat kartu");
    }
  }

  private async removeCard(cardId: string): Promise<void> {
    try {
      await api.deleteMapCard(cardId);
      this.cards = this.cards.filter((c) => c.id !== cardId);
      this.relations = this.relations.filter(
        (r) =>
          !(r.sourceKind === "card" && r.sourceId === cardId) &&
          !(r.targetKind === "card" && r.targetId === cardId),
      );
      this.selectedNodeKey = null;
      this.rebuildGraph(false);
      this.renderInspector();
      this.requestFrame();
      this.host.toast("Kartu dihapus dari peta");
    } catch {
      this.host.toast("Gagal menghapus kartu");
    }
  }

  private async promoteCardToPage(cardId: string, targetParentId: string | null): Promise<void> {
    try {
      const promoted = await api.promoteMapCard(cardId, targetParentId);
      if (!promoted) {
        this.host.toast("Gagal menjadikan halaman Notion");
        return;
      }
      await this.host.onPagesChanged();
      await this.load(this.scopeId, {
        locked: this.locked,
        parentPageId: this.parentPageId,
        isEmbeddedPage: !this.fullToggleBtn.hidden,
      });
      this.selectedNodeKey = nodeKey("page", promoted.id);
      this.renderInspector();
      this.requestFrame();
      this.host.toast(`"${promoted.title || "Fitur baru"}" kini menjadi halaman Notion`);
    } catch {
      this.host.toast("Gagal mengubah kartu menjadi halaman");
    }
  }

  private async placeExistingPage(pageId: string, x: number, y: number): Promise<void> {
    if (pageId === this.scopeId) return;
    const placement: MapPlacement = {
      scopeId: this.scopeId,
      nodeId: pageId,
      x: Math.round(x),
      y: Math.round(y),
      pinned: true,
    };
    try {
      await api.saveMapPlacements(this.scopeId, [placement]);
      this.placements.set(pageId, placement);
      this.rebuildGraph(false);
      const key = nodeKey("page", pageId);
      const node = this.nodeByKey.get(key);
      if (node) {
        node.x = placement.x;
        node.y = placement.y;
        this.selectedNodeKey = key;
        this.selectedEdgeKey = null;
      }
      this.renderInspector();
      this.requestFrame();
    } catch {
      this.host.toast("Gagal menambahkan halaman ke peta");
    }
  }

  private async detachPageFromMap(pageId: string): Promise<void> {
    if (this.scopeId === GLOBAL_MAP_SCOPE) return;
    try {
      await api.removeMapPlacement(this.scopeId, pageId);
      this.placements.delete(pageId);
      this.selectedNodeKey = null;
      this.rebuildGraph(false);
      this.renderInspector();
      this.requestFrame();
      this.host.toast("Halaman dilepas dari peta ini (halaman tetap aman)");
    } catch {
      this.host.toast("Gagal melepas halaman dari peta");
    }
  }

  private async importContextPages(): Promise<void> {
    const allPages = this.host.getPages();
    const candidates = allPages.filter(
      (p) =>
        p.id !== this.scopeId &&
        isPageVisible(allPages, p) &&
        (p.parentId === this.parentPageId ||
          (this.parentPageId !== null && p.parentId === this.parentPageId)),
    );
    if (candidates.length === 0) return;
    const cols = Math.max(1, Math.ceil(Math.sqrt(candidates.length)));
    const items: MapPlacement[] = candidates.map((p, i) => ({
      scopeId: this.scopeId,
      nodeId: p.id,
      x: (i % cols - (cols - 1) / 2) * 260,
      y: (Math.floor(i / cols) - (Math.ceil(candidates.length / cols) - 1) / 2) * 135,
      pinned: true,
    }));
    try {
      await api.saveMapPlacements(this.scopeId, items);
      for (const item of items) this.placements.set(item.nodeId, item);
      this.rebuildGraph(false);
      this.fitView(true);
      this.host.toast(`${items.length} halaman dimasukkan ke peta`);
    } catch {
      this.host.toast("Gagal memasukkan halaman");
    }
  }

  // ------------------------------------------------------------------ Page Picker Popover

  private togglePagePicker(): void {
    if (!this.pickerPopEl.hidden) {
      this.pickerPopEl.hidden = true;
      return;
    }
    this.typesPopEl.hidden = true;
    const meta = this.scopeMeta();
    const isMapBoard = meta?.kind === "map";
    const isDb = meta?.kind === "db";
    if (isMapBoard) this.pickerIncludeExternal = true;
    this.pickerPopEl.innerHTML = `
      <div class="rmap-pop-head">
        <span class="rmap-pop-title">📄 Halaman di Project Ini</span>
        <button type="button" class="icon-btn sm" data-pick-close aria-label="Tutup">✕</button>
      </div>
      <input type="text" class="rmap-pick-search" placeholder="Cari halaman / fitur…" spellcheck="false" autocomplete="off" />
      ${
        !isMapBoard
          ? `<label class="rmap-ext-toggle">
              <input type="checkbox" data-pick-ext${this.pickerIncludeExternal ? " checked" : ""} />
              <span>Tampilkan juga halaman dari luar project ini</span>
            </label>`
          : ""
      }
      <div class="rmap-pick-list"></div>
      <div class="rmap-pop-foot">
        <button type="button" class="rmap-btn primary full" data-pick-create>＋ ${isDb ? "Buat baris baru di database ini" : "Buat sub-halaman baru di project ini"}</button>
      </div>
    `;
    this.renderPickerList("");
    this.pickerPopEl.hidden = false;
    this.pickerPopEl.querySelector<HTMLInputElement>(".rmap-pick-search")?.focus();
  }

  private renderPickerList(query: string): void {
    const listEl = this.pickerPopEl.querySelector(".rmap-pick-list");
    if (!listEl) return;
    const q = query.trim().toLowerCase();
    const allPages = this.host.getPages();
    const byId = new Map(allPages.map((p) => [p.id, p]));
    const isMapBoard = this.scopeMeta()?.kind === "map";
    const visible = allPages.filter((p) => {
      if (p.id === this.scopeId || !isPageVisible(allPages, p)) return false;
      if (!isMapBoard && !this.pickerIncludeExternal) {
        if (!isUnderProject(allPages, p.id, this.scopeId) && !this.placements.has(p.id)) {
          return false;
        }
      }
      return !q || (p.title.trim() || "Tanpa judul").toLowerCase().includes(q);
    });
    if (visible.length === 0) {
      listEl.innerHTML = `<div class="side-empty">${
        !isMapBoard && !this.pickerIncludeExternal
          ? "Belum ada sub-halaman di project ini. Klik tombol di bawah untuk membuat baru, atau centang opsi halaman luar."
          : "Tidak ada halaman yang cocok."
      }</div>`;
      return;
    }
    listEl.innerHTML = visible
      .slice(0, 50)
      .map((p) => {
        const already = this.nodeByKey.has(nodeKey("page", p.id));
        const parent = p.parentId ? byId.get(p.parentId) : undefined;
        const hint = parent ? `di ${parent.title.trim() || "Tanpa judul"}` : this.pageSubLabel(p, byId);
        return `<button type="button" class="rmap-pick-item" data-pick-page="${p.id}">
          <span class="rmap-pick-icon">${escapeHtml(p.icon || "📄")}</span>
          <span class="rmap-pick-body">
            <span class="rmap-pick-name">${escapeHtml(p.title.trim() || "Tanpa judul")}</span>
            <span class="rmap-pick-sub">${escapeHtml(hint)}</span>
          </span>
          <span class="rmap-pick-badge">${already ? "Fokus" : "＋ Tambah"}</span>
        </button>`;
      })
      .join("");
  }

  private onPickerClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (target.closest("[data-pick-close]")) {
      this.pickerPopEl.hidden = true;
      return;
    }
    if (target.closest("[data-pick-create]")) {
      this.pickerPopEl.hidden = true;
      void (async () => {
        const center = this.screenToWorld(
          this.stageEl.clientWidth / 2 + (Math.random() - 0.5) * 60,
          this.stageEl.clientHeight / 2 + (Math.random() - 0.5) * 40,
        );
        const created = await this.host.createPage(this.targetChildParentId());
        if (!created) return;
        await this.placeExistingPage(created.id, center.x, center.y);
        this.host.toast("Sub-halaman Notion baru ditambahkan ke project");
      })();
      return;
    }
    const item = target.closest<HTMLButtonElement>("[data-pick-page]");
    if (!item?.dataset.pickPage) return;
    const pageId = item.dataset.pickPage;
    this.pickerPopEl.hidden = true;
    const existing = this.nodeByKey.get(nodeKey("page", pageId));
    if (existing) {
      this.selectedNodeKey = existing.key;
      this.selectedEdgeKey = null;
      this.centerOnNode(existing, Math.max(this.zoom, 1));
      this.renderInspector();
      return;
    }
    const center = this.screenToWorld(
      this.stageEl.clientWidth / 2 + (Math.random() - 0.5) * 70,
      this.stageEl.clientHeight / 2 + (Math.random() - 0.5) * 50,
    );
    void this.placeExistingPage(pageId, center.x, center.y);
  }

  // ------------------------------------------------------------------ Continuity Model Manager

  private renderTypeManager(): void {
    const editing = this.editingTypeId
      ? this.relationTypes.find((t) => t.id === this.editingTypeId)
      : undefined;
    const defName = editing?.name ?? "";
    const defCat = editing?.category ?? (this.config.modelFilter !== "all" ? this.config.modelFilter : "project");
    const defDir: RelationDirection = editing?.direction ?? "forward";
    const defStyle: RelationLineStyle = editing?.lineStyle ?? "solid";
    const defColor = editing?.color ?? RELATION_PALETTE[0];

    this.typesPopEl.innerHTML = `
      <div class="rmap-pop-head">
        <span class="rmap-pop-title">⚙ Model Kesinambungan & Tipe Relasi</span>
        <button type="button" class="icon-btn sm" data-types-close aria-label="Tutup">✕</button>
      </div>
      <form class="rmap-type-form">
        <div class="rmap-form-title">${editing ? `Edit tipe "${escapeHtml(editing.name)}"` : "＋ Buat tipe relasi baru (tanpa batas)"}</div>
        <div class="rmap-form-row">
          <input type="text" name="name" class="rmap-input" placeholder="Nama relasi (mis. Prasyarat, API Call, Turunan…)" value="${escapeHtml(defName)}" maxlength="120" required />
        </div>
        <div class="rmap-form-grid">
          <label class="rmap-field">
            <span>Model</span>
            <select name="category" class="rmap-select">
              <option value="pembelajaran"${defCat === "pembelajaran" ? " selected" : ""}>📚 Pembelajaran</option>
              <option value="project"${defCat === "project" ? " selected" : ""}>🚀 Project & Fitur</option>
              <option value="kustom"${defCat === "kustom" ? " selected" : ""}>✨ Kustom</option>
            </select>
          </label>
          <label class="rmap-field">
            <span>Arah panah</span>
            <select name="direction" class="rmap-select">
              <option value="forward"${defDir === "forward" ? " selected" : ""}>→ Satu arah</option>
              <option value="both"${defDir === "both" ? " selected" : ""}>↔ Dua arah</option>
              <option value="none"${defDir === "none" ? " selected" : ""}>— Tanpa arah</option>
            </select>
          </label>
          <label class="rmap-field">
            <span>Garis</span>
            <select name="lineStyle" class="rmap-select">
              <option value="solid"${defStyle === "solid" ? " selected" : ""}>━ Tegas</option>
              <option value="dashed"${defStyle === "dashed" ? " selected" : ""}>┅ Putus-putus</option>
            </select>
          </label>
          <label class="rmap-field">
            <span>Warna</span>
            <input type="color" name="color" class="rmap-color-input" value="${escapeHtml(defColor)}" />
          </label>
        </div>
        <div class="rmap-form-actions">
          ${editing ? `<button type="button" class="rmap-btn" data-type-cancel>Batal edit</button>` : ""}
          <button type="submit" class="rmap-btn primary">${editing ? "Simpan perubahan" : "＋ Tambah tipe relasi"}</button>
        </div>
      </form>
      <div class="rmap-type-list">
        ${this.relationTypes
          .map(
            (t) => `<div class="rmap-type-row">
              <span class="rmap-type-dot" style="background:${escapeHtml(t.color)}"></span>
              <span class="rmap-type-info">
                <span class="rmap-type-name">${directionSymbol(t.direction)} ${escapeHtml(t.name)}</span>
                <span class="rmap-type-meta">${escapeHtml(categoryLabel(t.category))} · ${t.lineStyle === "dashed" ? "putus-putus" : "tegas"}</span>
              </span>
              <button type="button" class="rmap-mini-btn" data-type-edit="${escapeHtml(t.id)}" title="Ubah">Edit</button>
              <button type="button" class="rmap-mini-btn danger" data-type-del="${escapeHtml(t.id)}" title="Hapus">✕</button>
            </div>`,
          )
          .join("")}
      </div>
    `;
  }

  private async submitRelationTypeForm(): Promise<void> {
    const form = this.typesPopEl.querySelector<HTMLFormElement>(".rmap-type-form");
    if (!form) return;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    if (!name) return;
    const category = String(data.get("category") ?? "kustom");
    const direction = (String(data.get("direction") ?? "forward") as RelationDirection);
    const lineStyle = (String(data.get("lineStyle") ?? "solid") as RelationLineStyle);
    const color = String(data.get("color") ?? "#4f46e5");
    try {
      const saved = await api.upsertRelationType({
        id: this.editingTypeId,
        name,
        category,
        direction,
        lineStyle,
        color,
      });
      const idx = this.relationTypes.findIndex((t) => t.id === saved.id);
      if (idx >= 0) this.relationTypes[idx] = saved;
      else this.relationTypes.push(saved);
      this.activeBrushTypeId = saved.id;
      this.editingTypeId = null;
      this.host.onRelationTypesChanged?.(this.relationTypes);
      this.syncToolbar();
      this.rebuildEdges();
      this.renderTypeManager();
      this.renderInspector();
      this.requestFrame();
      this.host.toast(`Tipe relasi "${saved.name}" disimpan`);
    } catch {
      this.host.toast("Gagal menyimpan tipe relasi");
    }
  }

  private onTypeManagerClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (target.closest("[data-types-close]")) {
      this.typesPopEl.hidden = true;
      return;
    }
    if (target.closest("[data-type-cancel]")) {
      this.editingTypeId = null;
      this.renderTypeManager();
      return;
    }
    const editBtn = target.closest<HTMLButtonElement>("[data-type-edit]");
    if (editBtn?.dataset.typeEdit) {
      this.editingTypeId = editBtn.dataset.typeEdit;
      this.renderTypeManager();
      return;
    }
    const delBtn = target.closest<HTMLButtonElement>("[data-type-del]");
    if (delBtn?.dataset.typeDel) {
      const id = delBtn.dataset.typeDel;
      void (async () => {
        try {
          await api.deleteRelationType(id);
          this.relationTypes = this.relationTypes.filter((t) => t.id !== id);
          if (this.activeBrushTypeId === id) {
            this.activeBrushTypeId = this.relationTypes[0]?.id ?? "";
          }
          if (this.editingTypeId === id) this.editingTypeId = null;
          this.host.onRelationTypesChanged?.(this.relationTypes);
          this.syncToolbar();
          this.rebuildEdges();
          this.renderTypeManager();
          this.renderInspector();
          this.requestFrame();
          this.host.toast("Tipe relasi dihapus");
        } catch {
          this.host.toast("Gagal menghapus tipe relasi");
        }
      })();
    }
  }

  // ------------------------------------------------------------------ Floating Node & Edge Inspector

  private renderInspector(): void {
    if (this.selectedNodeKey) {
      const node = this.nodeByKey.get(this.selectedNodeKey);
      if (!node) {
        this.inspectorEl.hidden = true;
        return;
      }
      this.inspectorEl.hidden = false;
      const dis = this.locked ? " disabled" : "";
      if (node.kind === "page") {
        const canDetach = this.canDetachPageNode(node.id);
        const isGraph = this.config.mode === "graph";
        this.inspectorEl.innerHTML = `
          <div class="rmap-insp-row">
            <span class="rmap-insp-icon">${escapeHtml(node.icon)}</span>
            <div class="rmap-insp-main">
              <div class="rmap-insp-title">${escapeHtml(node.title)}</div>
              <div class="rmap-insp-sub">${escapeHtml(node.subLabel)}${node.status ? ` · ${escapeHtml(statusLabel(node.status))}` : ""} · ${node.degree} koneksi</div>
            </div>
            <div class="rmap-insp-actions">
              ${
                this.host.peekPage
                  ? `<button type="button" class="rmap-btn primary" data-insp-peek="${escapeHtml(node.id)}" title="Buka halaman ini di Side Peek tanpa meninggalkan peta">◧ Side peek</button>`
                  : ""
              }
              <button type="button" class="rmap-btn${this.host.peekPage ? "" : " primary"}" data-insp-open="${escapeHtml(node.id)}">↗ Buka penuh</button>
              <button type="button" class="rmap-btn" data-insp-start-link="${escapeHtml(node.key)}"${dis}>🔗 Hubungkan</button>
              ${
                isGraph
                  ? `<button type="button" class="rmap-btn${node.pinned ? " on" : ""}" data-insp-pin="${escapeHtml(node.key)}"${dis}>${node.pinned ? "📌 Terkunci" : "📌 Kunci posisi"}</button>`
                  : ""
              }
              ${
                canDetach
                  ? `<button type="button" class="rmap-btn danger" data-insp-detach="${escapeHtml(node.id)}"${dis} title="Lepas dari peta ini tanpa menghapus halaman">✕ Lepas</button>`
                  : ""
              }
            </div>
          </div>
        `;
      } else {
        const dbs = this.host
          .getPages()
          .filter((p) => p.kind === "db" && isPageVisible(this.host.getPages(), p));
        this.inspectorEl.innerHTML = `
          <div class="rmap-insp-card-edit">
            <div class="rmap-insp-top">
              <select class="rmap-emoji-sel" data-card-field="icon" aria-label="Ikon kartu"${dis}>
                ${CARD_EMOJIS.map((em) => `<option value="${em}"${em === node.icon ? " selected" : ""}>${em}</option>`).join("")}
              </select>
              <input type="text" class="rmap-input" data-card-field="title" value="${escapeHtml(node.title)}" placeholder="Nama fitur / konsep…" maxlength="200"${dis} />
              <select class="rmap-select" data-card-field="status" aria-label="Status kartu"${dis}>
                <option value=""${!node.status ? " selected" : ""}>Tanpa status</option>
                ${ROW_STATUSES.map((s) => `<option value="${s.id}"${node.status === s.id ? " selected" : ""}>${escapeHtml(s.label)}</option>`).join("")}
              </select>
              <input type="color" class="rmap-color-input" data-card-field="color" value="${escapeHtml(node.color || "#4f46e5")}" title="Warna kartu"${dis} />
            </div>
            <div class="rmap-insp-bottom">
              <input type="text" class="rmap-input rmap-note-in" data-card-field="note" value="${escapeHtml(node.note)}" placeholder="Catatan singkat fitur / materi…" maxlength="500"${dis} />
              <button type="button" class="rmap-btn" data-insp-start-link="${escapeHtml(node.key)}"${dis}>🔗 Hubungkan</button>
              <button type="button" class="rmap-btn primary" data-insp-promote="${escapeHtml(node.id)}" data-promote-parent=""${dis} title="Ubah kartu ini menjadi halaman Notion penuh dengan tetap menjaga posisi & semua relasi">📄 Jadikan halaman</button>
              ${
                dbs.length > 0
                  ? `<select class="rmap-select" data-card-promote-db="${escapeHtml(node.id)}" aria-label="Masukkan sebagai baris database"${dis}>
                      <option value="">🗂️ Ke database…</option>
                      ${dbs.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.title.trim() || "Database")}</option>`).join("")}
                    </select>`
                  : ""
              }
              <button type="button" class="rmap-btn danger" data-insp-del-card="${escapeHtml(node.id)}"${dis}>🗑</button>
            </div>
          </div>
        `;
      }
      return;
    }

    if (this.selectedEdgeKey) {
      const edge = this.renderEdges.find((e) => e.key === this.selectedEdgeKey);
      if (!edge) {
        this.inspectorEl.hidden = true;
        return;
      }
      this.inspectorEl.hidden = false;
      if (!edge.relation) {
        const autoDesc =
          edge.autoKind === "hierarchy"
            ? "Relasi struktural otomatis (Induk → Sub-halaman / Baris Database)"
            : "Tautan otomatis dari isi halaman (@sebutan / blok halaman)";
        this.inspectorEl.innerHTML = `
          <div class="rmap-insp-row">
            <div class="rmap-insp-main">
              <div class="rmap-insp-title">${escapeHtml(edge.source.title)} → ${escapeHtml(edge.target.title)}</div>
              <div class="rmap-insp-sub">${escapeHtml(autoDesc)}</div>
            </div>
            ${
              !this.locked
                ? `<button type="button" class="rmap-btn primary" data-insp-upgrade-auto>＋ Jadikan relasi kesinambungan</button>`
                : ""
            }
          </div>
        `;
        return;
      }

      const rel = edge.relation;
      const dis = this.locked ? " disabled" : "";
      const effDir = edge.direction;
      this.inspectorEl.innerHTML = `
        <div class="rmap-insp-card-edit">
          <div class="rmap-insp-top">
            <span class="rmap-edge-endpoints"><b>${escapeHtml(edge.source.title)}</b> ${directionSymbol(effDir)} <b>${escapeHtml(edge.target.title)}</b></span>
            <button type="button" class="rmap-btn" data-edge-flip="${escapeHtml(rel.id)}" title="Balik arah asal & tujuan"${dis}>⇄ Balik arah</button>
            <button type="button" class="rmap-btn danger" data-edge-del="${escapeHtml(rel.id)}" title="Hapus relasi"${dis}>🗑 Hapus</button>
          </div>
          <div class="rmap-insp-bottom">
            <select class="rmap-select" data-edge-field="typeId" aria-label="Tipe relasi"${dis}>
              <option value=""${!rel.typeId ? " selected" : ""}>Tanpa tipe (bebas)</option>
              ${this.relationTypes
                .map(
                  (t) =>
                    `<option value="${escapeHtml(t.id)}"${t.id === rel.typeId ? " selected" : ""}>${directionSymbol(t.direction)} ${escapeHtml(t.name)} (${escapeHtml(t.category)})</option>`,
                )
                .join("")}
            </select>
            <select class="rmap-select" data-edge-field="direction" aria-label="Arah panah"${dis}>
              <option value=""${rel.direction === "" ? " selected" : ""}>Ikuti tipe</option>
              <option value="forward"${rel.direction === "forward" ? " selected" : ""}>→ Satu arah</option>
              <option value="both"${rel.direction === "both" ? " selected" : ""}>↔ Dua arah</option>
              <option value="none"${rel.direction === "none" ? " selected" : ""}>— Tanpa arah</option>
            </select>
            <input type="text" class="rmap-input rmap-note-in" data-edge-field="label" value="${escapeHtml(rel.label)}" placeholder="Label / keterangan khusus di garis ini…" maxlength="240"${dis} />
          </div>
        </div>
      `;
      return;
    }

    this.inspectorEl.hidden = true;
  }

  private onInspectorClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const peekBtn = target.closest<HTMLButtonElement>("[data-insp-peek]");
    if (peekBtn?.dataset.inspPeek) {
      this.host.peekPage?.(peekBtn.dataset.inspPeek);
      return;
    }
    const openBtn = target.closest<HTMLButtonElement>("[data-insp-open]");
    if (openBtn?.dataset.inspOpen) {
      this.host.openPage(openBtn.dataset.inspOpen);
      return;
    }
    const linkBtn = target.closest<HTMLButtonElement>("[data-insp-start-link]");
    if (linkBtn?.dataset.inspStartLink && !this.locked) {
      this.connectMode = true;
      this.connectSourceKey = linkBtn.dataset.inspStartLink;
      this.syncToolbar();
      this.host.toast("Sekarang klik item tujuan untuk menghubungkan");
      this.requestFrame();
      return;
    }
    const pinBtn = target.closest<HTMLButtonElement>("[data-insp-pin]");
    if (pinBtn?.dataset.inspPin && !this.locked) {
      const node = this.nodeByKey.get(pinBtn.dataset.inspPin);
      if (node && node.kind === "page") {
        node.pinned = !node.pinned;
        this.placements.set(node.id, {
          scopeId: this.scopeId,
          nodeId: node.id,
          x: node.x,
          y: node.y,
          pinned: node.pinned,
        });
        this.dirtyPlacementIds.add(node.id);
        this.scheduleSavePlacements();
        if (!node.pinned) this.wakePhysics(0.4);
        else this.requestFrame();
        this.renderInspector();
      }
      return;
    }
    const detachBtn = target.closest<HTMLButtonElement>("[data-insp-detach]");
    if (detachBtn?.dataset.inspDetach && !this.locked) {
      void this.detachPageFromMap(detachBtn.dataset.inspDetach);
      return;
    }
    const delCardBtn = target.closest<HTMLButtonElement>("[data-insp-del-card]");
    if (delCardBtn?.dataset.inspDelCard && !this.locked) {
      void this.removeCard(delCardBtn.dataset.inspDelCard);
      return;
    }
    const promBtn = target.closest<HTMLButtonElement>("[data-insp-promote]");
    if (promBtn?.dataset.inspPromote && !this.locked) {
      void this.promoteCardToPage(promBtn.dataset.inspPromote, this.targetChildParentId());
      return;
    }
    const upgradeBtn = target.closest<HTMLButtonElement>("[data-insp-upgrade-auto]");
    if (upgradeBtn && !this.locked && this.selectedEdgeKey) {
      const edge = this.renderEdges.find((ed) => ed.key === this.selectedEdgeKey);
      if (edge) void this.connectNodes(edge.source, edge.target);
      return;
    }
    const flipBtn = target.closest<HTMLButtonElement>("[data-edge-flip]");
    if (flipBtn?.dataset.edgeFlip && !this.locked) {
      const rel = this.relations.find((r) => r.id === flipBtn.dataset.edgeFlip);
      if (rel) void this.saveEdgeChanges(rel, rel.typeId, rel.label, rel.direction, true);
      return;
    }
    const delEdgeBtn = target.closest<HTMLButtonElement>("[data-edge-del]");
    if (delEdgeBtn?.dataset.edgeDel && !this.locked) {
      void this.removeRelation(delEdgeBtn.dataset.edgeDel);
    }
  }

  private onInspectorChange(e: Event): void {
    if (this.locked) return;
    const target = e.target as HTMLInputElement | HTMLSelectElement;

    if (target.dataset.cardPromoteDb && target.value) {
      const cardId = target.dataset.cardPromoteDb;
      const dbId = target.value;
      target.value = "";
      void this.promoteCardToPage(cardId, dbId);
      return;
    }

    if (target.dataset.cardField && this.selectedNodeKey) {
      const node = this.nodeByKey.get(this.selectedNodeKey);
      const card = node?.kind === "card" ? this.cards.find((c) => c.id === node.id) : undefined;
      if (!node || !card) return;
      const field = target.dataset.cardField;
      if (field === "title") {
        card.title = target.value.trim() || "Kartu baru";
        node.title = card.title;
      } else if (field === "icon") {
        card.icon = target.value || "🧩";
        node.icon = card.icon;
      } else if (field === "status") {
        card.status = target.value;
        node.status = card.status;
      } else if (field === "note") {
        card.note = target.value.trim();
        node.note = card.note;
      } else if (field === "color") {
        card.color = target.value;
        node.color = card.color;
      }
      void api.updateMapCard(card);
      this.requestFrame();
      return;
    }

    if (target.dataset.edgeField && this.selectedEdgeKey) {
      const edge = this.renderEdges.find((ed) => ed.key === this.selectedEdgeKey);
      const rel = edge?.relation;
      if (!rel) return;
      const field = target.dataset.edgeField;
      const nextType = field === "typeId" ? target.value : rel.typeId;
      const nextDir = (field === "direction" ? target.value : rel.direction) as "" | RelationDirection;
      const nextLabel = field === "label" ? target.value : rel.label;
      void this.saveEdgeChanges(rel, nextType, nextLabel, nextDir, false);
    }
  }

  private async saveEdgeChanges(
    rel: Relation,
    typeId: string,
    label: string,
    direction: "" | RelationDirection,
    flip: boolean,
  ): Promise<void> {
    try {
      const updated = await api.updateRelation({
        id: rel.id,
        typeId,
        label,
        direction,
        flip,
      });
      if (!updated) return;
      const idx = this.relations.findIndex((r) => r.id === updated.id);
      if (idx >= 0) this.relations[idx] = updated;
      this.rebuildEdges();
      this.renderInspector();
      this.requestFrame();
    } catch {
      this.host.toast("Gagal memperbarui relasi");
    }
  }
}
