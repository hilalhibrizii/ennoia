use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RowProps {
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub priority: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub due_date: String,
    #[serde(default)]
    pub custom: HashMap<String, String>,
}

fn default_kind() -> String {
    "doc".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageMeta {
    pub id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub icon: String,
    pub position: i64,
    pub favorite: bool,
    pub trashed: bool,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default)]
    pub cover: String,
    #[serde(default)]
    pub locked: bool,
    #[serde(default = "default_kind")]
    pub kind: String,
    #[serde(default)]
    pub props: RowProps,
    #[serde(default)]
    pub section_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SidebarSection {
    pub id: String,
    pub name: String,
    pub position: i64,
    pub collapsed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PageComment {
    pub id: String,
    pub page_id: String,
    pub author: String,
    pub body: String,
    pub resolved: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Block {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub checked: bool,
    #[serde(default)]
    pub depth: i64,
    #[serde(default)]
    pub ref_id: Option<String>,
    #[serde(default)]
    pub lang: String,
    #[serde(default)]
    pub collapsed: bool,
    #[serde(default)]
    pub meta: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    #[serde(flatten)]
    pub meta: PageMeta,
    pub blocks: Vec<Block>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub page: PageMeta,
    pub snippet: String,
    pub in_title: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionMeta {
    pub id: String,
    pub page_id: String,
    pub title: String,
    pub created_at: i64,
    pub block_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RelationType {
    pub id: String,
    pub name: String,
    pub category: String,
    pub direction: String,
    pub line_style: String,
    pub color: String,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MapCard {
    pub id: String,
    pub scope_id: String,
    pub title: String,
    pub icon: String,
    pub note: String,
    pub status: String,
    pub color: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MapPlacement {
    pub scope_id: String,
    pub node_id: String,
    pub x: f64,
    pub y: f64,
    pub pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Relation {
    pub id: String,
    pub scope_id: String,
    pub source_id: String,
    pub source_kind: String,
    pub target_id: String,
    pub target_kind: String,
    pub type_id: String,
    pub label: String,
    pub direction: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub struct AutoLink {
    pub source_id: String,
    pub target_id: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MapConfig {
    pub scope_id: String,
    pub mode: String,
    pub model_filter: String,
    pub show_mentions: bool,
    pub show_hierarchy: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphSnapshot {
    pub scope_id: String,
    pub config: MapConfig,
    pub relation_types: Vec<RelationType>,
    pub relations: Vec<Relation>,
    pub auto_links: Vec<AutoLink>,
    pub placements: Vec<MapPlacement>,
    pub cards: Vec<MapCard>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageRelations {
    pub relation_types: Vec<RelationType>,
    pub relations: Vec<Relation>,
    pub auto_links: Vec<AutoLink>,
}

const PAGE_COLS: &str = "id, parent_id, title, icon, position, favorite, trashed, created_at, updated_at, cover, locked, kind, props, section_id";
const VERSION_INTERVAL_MS: i64 = 10 * 60 * 1000;
const VERSION_KEEP: i64 = 20;

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn new_id() -> String {
    Uuid::new_v4().to_string()
}

fn row_to_meta(row: &Row) -> rusqlite::Result<PageMeta> {
    Ok(PageMeta {
        id: row.get(0)?,
        parent_id: row.get(1)?,
        title: row.get(2)?,
        icon: row.get(3)?,
        position: row.get(4)?,
        favorite: row.get::<_, i64>(5)? != 0,
        trashed: row.get::<_, i64>(6)? != 0,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
        cover: row.get(9)?,
        locked: row.get::<_, i64>(10)? != 0,
        kind: {
            let kind: String = row.get(11)?;
            if kind.is_empty() {
                "doc".to_string()
            } else {
                kind
            }
        },
        props: {
            let raw: String = row.get(12)?;
            serde_json::from_str(&raw).unwrap_or_default()
        },
        section_id: row.get(13)?,
    })
}

const SCHEMA_V1: &str = "
CREATE TABLE IF NOT EXISTS pages (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES pages(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  trashed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  checked INTEGER NOT NULL DEFAULT 0,
  depth INTEGER NOT NULL DEFAULT 0,
  ref_id TEXT,
  position INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_blocks_page ON blocks(page_id, position);
CREATE INDEX IF NOT EXISTS idx_pages_parent ON pages(parent_id);
";

const SCHEMA_V2: &str = "
ALTER TABLE pages ADD COLUMN cover TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN locked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE blocks ADD COLUMN lang TEXT NOT NULL DEFAULT '';
ALTER TABLE blocks ADD COLUMN collapsed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE blocks ADD COLUMN plain TEXT NOT NULL DEFAULT '';
ALTER TABLE blocks ADD COLUMN meta TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS page_versions (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  blocks_json TEXT NOT NULL,
  block_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_page ON page_versions(page_id, created_at);
CREATE INDEX IF NOT EXISTS idx_blocks_plain ON blocks(page_id);
";

const SCHEMA_V3: &str = "
ALTER TABLE pages ADD COLUMN kind TEXT NOT NULL DEFAULT 'doc';
ALTER TABLE pages ADD COLUMN props TEXT NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_pages_kind ON pages(kind);
";

const SCHEMA_V4: &str = "
CREATE TABLE IF NOT EXISTS relation_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'kustom',
  direction TEXT NOT NULL DEFAULT 'forward',
  line_style TEXT NOT NULL DEFAULT 'solid',
  color TEXT NOT NULL DEFAULT '#6366f1',
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS map_cards (
  id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL DEFAULT '__global__',
  title TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '🧩',
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  x REAL NOT NULL DEFAULT 0,
  y REAL NOT NULL DEFAULT 0,
  width REAL NOT NULL DEFAULT 210,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_map_cards_scope ON map_cards(scope_id);
CREATE TABLE IF NOT EXISTS map_placements (
  scope_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  x REAL NOT NULL DEFAULT 0,
  y REAL NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (scope_id, node_id)
);
CREATE INDEX IF NOT EXISTS idx_map_placements_scope ON map_placements(scope_id);
CREATE TABLE IF NOT EXISTS relations (
  id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL DEFAULT '__global__',
  source_id TEXT NOT NULL,
  source_kind TEXT NOT NULL DEFAULT 'page',
  target_id TEXT NOT NULL,
  target_kind TEXT NOT NULL DEFAULT 'page',
  type_id TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  direction TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_relations_source ON relations(source_id);
CREATE INDEX IF NOT EXISTS idx_relations_target ON relations(target_id);
CREATE INDEX IF NOT EXISTS idx_relations_scope ON relations(scope_id);
CREATE TABLE IF NOT EXISTS map_configs (
  scope_id TEXT PRIMARY KEY,
  mode TEXT NOT NULL DEFAULT 'canvas',
  model_filter TEXT NOT NULL DEFAULT 'all',
  show_mentions INTEGER NOT NULL DEFAULT 1,
  show_hierarchy INTEGER NOT NULL DEFAULT 1
);
";

const SCHEMA_V5: &str = "
CREATE TABLE IF NOT EXISTS sections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE pages ADD COLUMN section_id TEXT NOT NULL DEFAULT '';
";

const SCHEMA_V6: &str = "
CREATE TABLE IF NOT EXISTS page_comments (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  author TEXT NOT NULL DEFAULT 'Saya',
  body TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_page ON page_comments(page_id, created_at);
";

pub const DEFAULT_SECTION_ID: &str = "pribadi";

fn seed_default_section(conn: &Connection) -> rusqlite::Result<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM sections", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }
    conn.execute(
        "INSERT INTO sections (id, name, position, collapsed) VALUES (?1, 'Pribadi', 1, 0)",
        [DEFAULT_SECTION_ID],
    )?;
    Ok(())
}

pub const GLOBAL_SCOPE: &str = "__global__";

fn seed_default_relation_types(conn: &Connection) -> rusqlite::Result<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM relation_types", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }
    let ts = now();
    let presets: &[(&str, &str, &str, &str, &str, &str)] = &[
        ("learn-prereq", "Prasyarat → Lanjutan", "pembelajaran", "forward", "solid", "#2563eb"),
        ("learn-practice", "Konsep → Praktik", "pembelajaran", "forward", "solid", "#059669"),
        ("learn-branch", "Pendalaman Materi", "pembelajaran", "forward", "dashed", "#7c3aed"),
        ("learn-ref", "Referensi Terkait", "pembelajaran", "both", "dashed", "#0d9488"),
        ("proj-depends", "Bergantung pada", "project", "forward", "solid", "#ea580c"),
        ("proj-blocks", "Memblokir", "project", "forward", "solid", "#e11d48"),
        ("proj-part", "Bagian dari / Sub-fitur", "project", "forward", "solid", "#4f46e5"),
        ("proj-flow", "Alur Fitur / Data", "project", "forward", "solid", "#0284c7"),
        ("proj-sync", "Integrasi Dua Arah", "project", "both", "dashed", "#9333ea"),
    ];
    let mut stmt = conn.prepare(
        "INSERT INTO relation_types (id, name, category, direction, line_style, color, position, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )?;
    for (idx, (id, name, category, direction, line_style, color)) in presets.iter().enumerate() {
        stmt.execute(params![id, name, category, direction, line_style, color, (idx + 1) as i64, ts])?;
    }
    Ok(())
}

/// Applies pending schema migrations tracked with PRAGMA user_version.
pub fn init(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch("PRAGMA foreign_keys = ON;")?;
    migrate(conn)?;
    seed_if_empty(conn)
}

pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 1 {
        conn.execute_batch(SCHEMA_V1)?;
        conn.pragma_update(None, "user_version", 1)?;
    }
    if version < 2 {
        conn.execute_batch(SCHEMA_V2)?;
        conn.pragma_update(None, "user_version", 2)?;
    }
    if version < 3 {
        conn.execute_batch(SCHEMA_V3)?;
        conn.pragma_update(None, "user_version", 3)?;
    }
    if version < 4 {
        conn.execute_batch(SCHEMA_V4)?;
        seed_default_relation_types(conn)?;
        conn.pragma_update(None, "user_version", 4)?;
    }
    if version < 5 {
        conn.execute_batch(SCHEMA_V5)?;
        seed_default_section(conn)?;
        conn.pragma_update(None, "user_version", 5)?;
    }
    if version < 6 {
        conn.execute_batch(SCHEMA_V6)?;
        conn.pragma_update(None, "user_version", 6)?;
    }
    Ok(())
}

/// Converts stored block HTML to plain text (used for search and context).
pub fn html_to_text(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut chars = html.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '<' {
            let mut tag = String::new();
            for t in chars.by_ref() {
                if t == '>' {
                    break;
                }
                tag.push(t);
            }
            let name = tag.trim_start_matches('/').trim_start().to_ascii_lowercase();
            if name.starts_with("br") {
                out.push('\n');
            }
        } else if c == '&' {
            let mut ent = String::new();
            while let Some(&n) = chars.peek() {
                if n == ';' {
                    chars.next();
                    break;
                }
                if ent.len() > 8 || !(n.is_ascii_alphanumeric() || n == '#') {
                    break;
                }
                ent.push(n);
                chars.next();
            }
            let decoded = match ent.as_str() {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some(' '),
                other => other.strip_prefix('#').and_then(|num| {
                    if let Some(hex) = num.strip_prefix('x').or_else(|| num.strip_prefix('X')) {
                        u32::from_str_radix(hex, 16).ok().and_then(char::from_u32)
                    } else {
                        num.parse::<u32>().ok().and_then(char::from_u32)
                    }
                }),
            };
            match decoded {
                Some(d) => out.push(d),
                None => {
                    out.push('&');
                    out.push_str(&ent);
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn plain_for_block(block: &Block) -> String {
    match block.kind.as_str() {
        "code" => block.content.clone(),
        "table" => {
            #[derive(Deserialize)]
            struct TableContent {
                #[serde(default)]
                rows: Vec<Vec<String>>,
            }
            serde_json::from_str::<TableContent>(&block.content)
                .map(|t| {
                    t.rows
                        .iter()
                        .map(|r| r.join(" | "))
                        .collect::<Vec<_>>()
                        .join("\n")
                })
                .unwrap_or_default()
        }
        "file" => {
            #[derive(Deserialize)]
            struct FileContent {
                #[serde(default)]
                name: String,
            }
            serde_json::from_str::<FileContent>(&block.content)
                .map(|f| f.name)
                .unwrap_or_default()
        }
        "image" => {
            #[derive(Deserialize)]
            struct ImageContent {
                #[serde(default)]
                name: String,
            }
            serde_json::from_str::<ImageContent>(&block.content)
                .ok()
                .map(|i| {
                    if i.name.is_empty() {
                        "[gambar]".to_string()
                    } else {
                        format!("[gambar: {}]", i.name)
                    }
                })
                .unwrap_or_else(|| "[gambar]".to_string())
        }
        "page" | "divider" => String::new(),
        _ => html_to_text(&block.content),
    }
}

fn insert_blocks(conn: &Connection, page_id: &str, blocks: &[Block]) -> rusqlite::Result<()> {
    let mut stmt = conn.prepare(
        "INSERT INTO blocks (id, page_id, type, content, checked, depth, ref_id, lang, collapsed, meta, plain, position)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
    )?;
    for (i, b) in blocks.iter().enumerate() {
        stmt.execute(params![
            b.id,
            page_id,
            b.kind,
            b.content,
            b.checked as i64,
            b.depth,
            b.ref_id,
            b.lang,
            b.collapsed as i64,
            b.meta,
            plain_for_block(b),
            i as i64
        ])?;
    }
    Ok(())
}

fn blocks_for_page(conn: &Connection, id: &str) -> rusqlite::Result<Vec<Block>> {
    let mut stmt = conn.prepare(
        "SELECT id, type, content, checked, depth, ref_id, lang, collapsed, meta
         FROM blocks WHERE page_id = ?1 ORDER BY position, rowid",
    )?;
    let rows = stmt.query_map([id], |row| {
        Ok(Block {
            id: row.get(0)?,
            kind: row.get(1)?,
            content: row.get(2)?,
            checked: row.get::<_, i64>(3)? != 0,
            depth: row.get(4)?,
            ref_id: row.get(5)?,
            lang: row.get(6)?,
            collapsed: row.get::<_, i64>(7)? != 0,
            meta: row.get(8)?,
        })
    })?;
    rows.collect()
}

pub fn list_pages(conn: &Connection) -> rusqlite::Result<Vec<PageMeta>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {PAGE_COLS} FROM pages ORDER BY position, created_at"
    ))?;
    let rows = stmt.query_map([], row_to_meta)?;
    rows.collect()
}

fn get_meta(conn: &Connection, id: &str) -> rusqlite::Result<Option<PageMeta>> {
    conn.query_row(
        &format!("SELECT {PAGE_COLS} FROM pages WHERE id = ?1"),
        [id],
        row_to_meta,
    )
    .optional()
}

pub fn get_page(conn: &Connection, id: &str) -> rusqlite::Result<Option<Page>> {
    let Some(meta) = get_meta(conn, id)? else {
        return Ok(None);
    };
    let blocks = blocks_for_page(conn, id)?;
    Ok(Some(Page { meta, blocks }))
}

pub fn create_page(conn: &Connection, parent_id: Option<&str>) -> rusqlite::Result<Page> {
    let id = new_id();
    let ts = now();
    let position: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), 0) + 1 FROM pages WHERE parent_id IS ?1",
        params![parent_id],
        |r| r.get(0),
    )?;
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO pages (id, parent_id, title, icon, position, favorite, trashed, created_at, updated_at, kind, props)
         VALUES (?1, ?2, '', '📄', ?3, 0, 0, ?4, ?4, 'doc', '{}')",
        params![id, parent_id, position, ts],
    )?;
    let blocks = vec![Block {
        id: new_id(),
        kind: "paragraph".into(),
        content: String::new(),
        checked: false,
        depth: 0,
        ref_id: None,
        lang: String::new(),
        collapsed: false,
        meta: String::new(),
    }];
    insert_blocks(&tx, &id, &blocks)?;
    tx.commit()?;
    Ok(Page {
        meta: PageMeta {
            id,
            parent_id: parent_id.map(str::to_string),
            title: String::new(),
            icon: "📄".into(),
            position,
            favorite: false,
            trashed: false,
            created_at: ts,
            updated_at: ts,
            cover: String::new(),
            locked: false,
            kind: "doc".into(),
            props: RowProps::default(),
            section_id: String::new(),
        },
        blocks,
    })
}

// ------------------------------------------------------------------ sidebar sections

pub fn list_sections(conn: &Connection) -> rusqlite::Result<Vec<SidebarSection>> {
    seed_default_section(conn)?;
    let mut stmt = conn.prepare(
        "SELECT id, name, position, collapsed FROM sections ORDER BY position, rowid",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(SidebarSection {
            id: r.get(0)?,
            name: r.get(1)?,
            position: r.get(2)?,
            collapsed: r.get::<_, i64>(3)? != 0,
        })
    })?;
    rows.collect()
}

pub fn create_section(conn: &Connection, name: &str) -> rusqlite::Result<SidebarSection> {
    seed_default_section(conn)?;
    let clean: String = name.trim().chars().take(60).collect();
    let clean = if clean.is_empty() {
        "Grup baru".to_string()
    } else {
        clean
    };
    let id = new_id();
    let position: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), 0) + 1 FROM sections",
        [],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO sections (id, name, position, collapsed) VALUES (?1, ?2, ?3, 0)",
        params![id, clean, position],
    )?;
    Ok(SidebarSection {
        id,
        name: clean,
        position,
        collapsed: false,
    })
}

pub fn rename_section(conn: &Connection, id: &str, name: &str) -> rusqlite::Result<bool> {
    let clean: String = name.trim().chars().take(60).collect();
    if clean.is_empty() {
        return Ok(false);
    }
    let changed = conn.execute(
        "UPDATE sections SET name = ?1 WHERE id = ?2",
        params![clean, id],
    )?;
    Ok(changed > 0)
}

pub fn set_section_collapsed(conn: &Connection, id: &str, collapsed: bool) -> rusqlite::Result<bool> {
    let changed = conn.execute(
        "UPDATE sections SET collapsed = ?1 WHERE id = ?2",
        params![collapsed as i64, id],
    )?;
    Ok(changed > 0)
}

pub fn delete_section(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    let sections = list_sections(conn)?;
    if sections.len() <= 1 {
        return Ok(false);
    }
    let Some(fallback) = sections.iter().find(|s| s.id != id) else {
        return Ok(false);
    };
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE pages SET section_id = ?1 WHERE section_id = ?2",
        params![fallback.id, id],
    )?;
    let deleted = tx.execute("DELETE FROM sections WHERE id = ?1", [id])?;
    tx.commit()?;
    Ok(deleted > 0)
}

pub fn set_page_section(conn: &Connection, id: &str, section_id: &str) -> rusqlite::Result<bool> {
    let changed = conn.execute(
        "UPDATE pages SET section_id = ?1, updated_at = ?2 WHERE id = ?3",
        params![section_id.trim(), now(), id],
    )?;
    Ok(changed > 0)
}

/// Creates a root page rendered as a database table (kind = "db").
pub fn create_database_page(conn: &Connection) -> rusqlite::Result<Page> {
    let mut page = create_page(conn, None)?;
    conn.execute(
        "UPDATE pages SET kind = 'db', updated_at = ?1 WHERE id = ?2",
        params![now(), page.meta.id],
    )?;
    page.meta.kind = "db".into();
    Ok(page)
}

/// Creates a page rendered as an interactive relationship graph & free-form mapping canvas (kind = "map").
pub fn create_map_page(conn: &Connection, parent_id: Option<&str>) -> rusqlite::Result<Page> {
    let mut page = create_page(conn, parent_id)?;
    conn.execute(
        "UPDATE pages SET kind = 'map', icon = '🗺️', updated_at = ?1 WHERE id = ?2",
        params![now(), page.meta.id],
    )?;
    page.meta.kind = "map".into();
    page.meta.icon = "🗺️".into();
    Ok(page)
}

/// Creates a row (child page) inside a database page with default properties.
pub fn create_row(conn: &Connection, db_id: &str) -> rusqlite::Result<Option<Page>> {
    let Some(parent) = get_meta(conn, db_id)? else {
        return Ok(None);
    };
    if parent.kind != "db" {
        return Ok(None);
    }
    let row = create_page(conn, Some(db_id))?;
    let props = RowProps {
        status: "belum".into(),
        priority: "sedang".into(),
        note: String::new(),
        due_date: String::new(),
        custom: HashMap::new(),
    };
    set_row_props(conn, &row.meta.id, &props)?;
    get_page(conn, &row.meta.id)
}

pub fn set_row_props(conn: &Connection, id: &str, props: &RowProps) -> rusqlite::Result<bool> {
    let json = serde_json::to_string(props).unwrap_or_else(|_| "{}".into());
    let changed = conn.execute(
        "UPDATE pages SET props = ?1, updated_at = ?2 WHERE id = ?3",
        params![json, now(), id],
    )?;
    Ok(changed > 0)
}

/// Persists custom column names for a database page inside its own props.custom["__columns__"].
pub fn set_db_columns(conn: &Connection, db_id: &str, columns: &[String]) -> rusqlite::Result<bool> {
    let Some(mut meta) = get_meta(conn, db_id)? else {
        return Ok(false);
    };
    if meta.kind != "db" {
        return Ok(false);
    }
    let mut clean: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for raw in columns {
        let name: String = raw.trim().chars().take(60).collect();
        if name.is_empty() || name.starts_with("__") {
            continue;
        }
        let lower = name.to_lowercase();
        if seen.insert(lower) {
            clean.push(name);
            if clean.len() >= 30 {
                break;
            }
        }
    }
    let encoded = serde_json::to_string(&clean).unwrap_or_else(|_| "[]".into());
    meta.props.custom.insert("__columns__".into(), encoded);
    set_row_props(conn, db_id, &meta.props)
}

pub fn rename_page(conn: &Connection, id: &str, title: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE pages SET title = ?1, updated_at = ?2 WHERE id = ?3",
        params![title, now(), id],
    )?;
    Ok(())
}

pub fn set_page_icon(conn: &Connection, id: &str, icon: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE pages SET icon = ?1, updated_at = ?2 WHERE id = ?3",
        params![icon, now(), id],
    )?;
    Ok(())
}

pub fn set_page_cover(conn: &Connection, id: &str, cover: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE pages SET cover = ?1, updated_at = ?2 WHERE id = ?3",
        params![cover, now(), id],
    )?;
    Ok(())
}

pub fn set_page_favorite(conn: &Connection, id: &str, favorite: bool) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE pages SET favorite = ?1, updated_at = ?2 WHERE id = ?3",
        params![favorite as i64, now(), id],
    )?;
    Ok(())
}

pub fn set_page_locked(conn: &Connection, id: &str, locked: bool) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE pages SET locked = ?1, updated_at = ?2 WHERE id = ?3",
        params![locked as i64, now(), id],
    )?;
    Ok(())
}

pub fn trash_page(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE pages SET trashed = 1, updated_at = ?1 WHERE id = ?2",
        params![now(), id],
    )?;
    Ok(())
}

/// Restores a page together with any trashed ancestors so it is reachable again.
pub fn restore_page(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    let ts = now();
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE pages SET trashed = 0, updated_at = ?1 WHERE id = ?2",
        params![ts, id],
    )?;
    let mut cursor: Option<String> = tx.query_row(
        "SELECT parent_id FROM pages WHERE id = ?1",
        [id],
        |r| r.get(0),
    )?;
    while let Some(parent) = cursor {
        let row: Option<(Option<String>, i64)> = tx
            .query_row(
                "SELECT parent_id, trashed FROM pages WHERE id = ?1",
                [&parent],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((next, trashed)) = row else { break };
        if trashed != 0 {
            tx.execute(
                "UPDATE pages SET trashed = 0, updated_at = ?1 WHERE id = ?2",
                params![ts, parent],
            )?;
        }
        cursor = next;
    }
    tx.commit()
}

pub fn delete_page(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM pages WHERE id = ?1", [id])?;
    tx.execute_batch(
        "DELETE FROM map_placements WHERE node_id NOT IN (SELECT id FROM pages);
         DELETE FROM map_placements WHERE scope_id != '__global__' AND scope_id NOT IN (SELECT id FROM pages);
         DELETE FROM map_cards WHERE scope_id != '__global__' AND scope_id NOT IN (SELECT id FROM pages);
         DELETE FROM map_configs WHERE scope_id != '__global__' AND scope_id NOT IN (SELECT id FROM pages);
         DELETE FROM relations WHERE
           (source_kind = 'page' AND source_id NOT IN (SELECT id FROM pages))
           OR (target_kind = 'page' AND target_id NOT IN (SELECT id FROM pages))
           OR (source_kind = 'card' AND source_id NOT IN (SELECT id FROM map_cards))
           OR (target_kind = 'card' AND target_id NOT IN (SELECT id FROM map_cards))
           OR (scope_id != '__global__' AND scope_id NOT IN (SELECT id FROM pages));",
    )?;
    tx.commit()
}

/// Moves a page under `new_parent` at `index` among its new siblings.
/// Returns false when the page or target parent does not exist, or the move would create a cycle.
pub fn move_page(conn: &Connection, id: &str, new_parent: Option<&str>, index: i64) -> rusqlite::Result<bool> {
    let Some(page) = get_meta(conn, id)? else {
        return Ok(false);
    };
    if new_parent == Some(id) {
        return Ok(false);
    }
    if let Some(parent) = new_parent {
        if get_meta(conn, parent)?.is_none() {
            return Ok(false);
        }
        let mut cursor = Some(parent.to_string());
        let mut guard = 0;
        while let Some(cur) = cursor {
            if cur == id {
                return Ok(false);
            }
            cursor = conn
                .query_row("SELECT parent_id FROM pages WHERE id = ?1", [&cur], |r| r.get(0))
                .optional()?
                .flatten();
            guard += 1;
            if guard > 10_000 {
                return Ok(false);
            }
        }
    }

    let tx = conn.unchecked_transaction()?;
    let mut new_siblings = siblings_of(&tx, new_parent, id)?;
    let at = index.clamp(0, new_siblings.len() as i64) as usize;
    new_siblings.insert(at, id.to_string());
    tx.execute(
        "UPDATE pages SET parent_id = ?1, updated_at = ?2 WHERE id = ?3",
        params![new_parent, now(), id],
    )?;
    for (i, sibling) in new_siblings.iter().enumerate() {
        tx.execute(
            "UPDATE pages SET position = ?1 WHERE id = ?2",
            params![(i + 1) as i64, sibling],
        )?;
    }
    if page.parent_id.as_deref() != new_parent {
        let old_siblings = siblings_of(&tx, page.parent_id.as_deref(), id)?;
        for (i, sibling) in old_siblings.iter().enumerate() {
            tx.execute(
                "UPDATE pages SET position = ?1 WHERE id = ?2",
                params![(i + 1) as i64, sibling],
            )?;
        }
    }
    tx.commit()?;
    Ok(true)
}

fn siblings_of(conn: &Connection, parent: Option<&str>, exclude: &str) -> rusqlite::Result<Vec<String>> {
    let sql = if parent.is_some() {
        "SELECT id FROM pages WHERE parent_id = ?1 AND id != ?2 ORDER BY position, created_at"
    } else {
        "SELECT id FROM pages WHERE parent_id IS NULL AND id != ?1 AND ?2 = ?2 ORDER BY position, created_at"
    };
    let mut stmt = conn.prepare(sql)?;
    let rows: Vec<String> = if let Some(p) = parent {
        let mapped = stmt.query_map(params![p, exclude], |r| r.get(0))?;
        mapped.collect::<rusqlite::Result<_>>()?
    } else {
        let mapped = stmt.query_map(params![exclude, exclude], |r| r.get(0))?;
        mapped.collect::<rusqlite::Result<_>>()?
    };
    Ok(rows)
}

fn make_snippet(text: &str, query_lower: &str, radius: usize) -> String {
    let lower = text.to_lowercase();
    let Some(byte_idx) = lower.find(query_lower) else {
        return String::new();
    };
    let char_idx = lower[..byte_idx].chars().count();
    let chars: Vec<char> = text.chars().collect();
    let qlen = query_lower.chars().count();
    let start = char_idx.saturating_sub(radius);
    let end = (char_idx + qlen + radius).min(chars.len());
    let mut out = String::new();
    if start > 0 {
        out.push('…');
    }
    out.extend(&chars[start..end]);
    if end < chars.len() {
        out.push('…');
    }
    out
}

fn visible_pages(conn: &Connection) -> rusqlite::Result<Vec<PageMeta>> {
    let pages = list_pages(conn)?;
    let by_id: HashMap<String, usize> = pages
        .iter()
        .enumerate()
        .map(|(i, p)| (p.id.clone(), i))
        .collect();
    let visible = pages
        .iter()
        .filter(|page| {
            if page.trashed {
                return false;
            }
            let mut cursor = page.parent_id.as_deref();
            let mut guard = 0;
            while let Some(pid) = cursor {
                let Some(&idx) = by_id.get(pid) else { break };
                let parent = &pages[idx];
                if parent.trashed {
                    return false;
                }
                cursor = parent.parent_id.as_deref();
                guard += 1;
                if guard > 10_000 {
                    break;
                }
            }
            true
        })
        .cloned()
        .collect();
    Ok(visible)
}

/// Searches visible (not trashed) pages by title and block text. One hit per page.
pub fn search_pages(conn: &Connection, query: &str) -> rusqlite::Result<Vec<SearchHit>> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let pages = visible_pages(conn)?;
    let mut title_hits = Vec::new();
    let mut body_hits = Vec::new();
    for page in pages {
        if page.title.to_lowercase().contains(&q) {
            title_hits.push(SearchHit {
                page,
                snippet: String::new(),
                in_title: true,
            });
            continue;
        }
        let mut stmt = conn.prepare(
            "SELECT plain FROM blocks WHERE page_id = ?1 AND plain != '' ORDER BY position, rowid",
        )?;
        let plains: Vec<String> = stmt
            .query_map([&page.id], |r| r.get(0))?
            .filter_map(Result::ok)
            .collect();
        for plain in plains {
            if plain.to_lowercase().contains(&q) {
                body_hits.push(SearchHit {
                    snippet: make_snippet(&plain, &q, 48),
                    page,
                    in_title: false,
                });
                break;
            }
        }
    }
    title_hits.extend(body_hits);
    title_hits.truncate(60);
    Ok(title_hits)
}

// ------------------------------------------------------------------ versions

fn snapshot_current(conn: &Connection, page_id: &str) -> rusqlite::Result<bool> {
    let Some(meta) = get_meta(conn, page_id)? else {
        return Ok(false);
    };
    let blocks = blocks_for_page(conn, page_id)?;
    let json = serde_json::to_string(&blocks).unwrap_or_else(|_| "[]".to_string());
    conn.execute(
        "INSERT INTO page_versions (id, page_id, title, blocks_json, block_count, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![new_id(), page_id, meta.title, json, blocks.len() as i64, now()],
    )?;
    conn.execute(
        "DELETE FROM page_versions WHERE page_id = ?1 AND id NOT IN (
           SELECT id FROM page_versions WHERE page_id = ?1 ORDER BY created_at DESC, rowid DESC LIMIT ?2
         )",
        params![page_id, VERSION_KEEP],
    )?;
    Ok(true)
}

fn maybe_snapshot(conn: &Connection, page_id: &str) -> rusqlite::Result<()> {
    let latest: i64 = conn.query_row(
        "SELECT COALESCE(MAX(created_at), 0) FROM page_versions WHERE page_id = ?1",
        [page_id],
        |r| r.get(0),
    )?;
    if now() - latest >= VERSION_INTERVAL_MS {
        snapshot_current(conn, page_id)?;
    }
    Ok(())
}

/// Forces a version snapshot of the page's current state.
pub fn snapshot_page(conn: &Connection, page_id: &str) -> rusqlite::Result<bool> {
    snapshot_current(conn, page_id)
}

pub fn list_versions(conn: &Connection, page_id: &str) -> rusqlite::Result<Vec<VersionMeta>> {
    let mut stmt = conn.prepare(
        "SELECT id, page_id, title, created_at, block_count
         FROM page_versions WHERE page_id = ?1 ORDER BY created_at DESC, rowid DESC",
    )?;
    let rows = stmt.query_map([page_id], |r| {
        Ok(VersionMeta {
            id: r.get(0)?,
            page_id: r.get(1)?,
            title: r.get(2)?,
            created_at: r.get(3)?,
            block_count: r.get(4)?,
        })
    })?;
    rows.collect()
}

/// Restores a page from a saved version. The current state is snapshotted first.
pub fn restore_version(conn: &Connection, version_id: &str) -> rusqlite::Result<Option<Page>> {
    let row: Option<(String, String, String)> = conn
        .query_row(
            "SELECT page_id, title, blocks_json FROM page_versions WHERE id = ?1",
            [version_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((page_id, title, json)) = row else {
        return Ok(None);
    };
    if get_meta(conn, &page_id)?.is_none() {
        return Ok(None);
    }
    let blocks: Vec<Block> = serde_json::from_str(&json).unwrap_or_default();
    snapshot_current(conn, &page_id)?;
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM blocks WHERE page_id = ?1", [&page_id])?;
    if !blocks.is_empty() {
        insert_blocks(&tx, &page_id, &blocks)?;
    }
    tx.execute(
        "UPDATE pages SET title = ?1, updated_at = ?2 WHERE id = ?3",
        params![title, now(), page_id],
    )?;
    tx.commit()?;
    get_page(conn, &page_id)
}

pub fn save_blocks(conn: &Connection, page_id: &str, blocks: &[Block]) -> rusqlite::Result<()> {
    maybe_snapshot(conn, page_id)?;
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM blocks WHERE page_id = ?1", [page_id])?;
    insert_blocks(&tx, page_id, blocks)?;
    tx.execute(
        "UPDATE pages SET updated_at = ?1 WHERE id = ?2",
        params![now(), page_id],
    )?;
    tx.commit()
}

// ------------------------------------------------------------------ relations & visual mapping

pub fn default_map_config(scope_id: &str, is_map_board: bool) -> MapConfig {
    MapConfig {
        scope_id: scope_id.to_string(),
        mode: if is_map_board { "canvas".into() } else { "graph".into() },
        model_filter: "all".into(),
        show_mentions: true,
        show_hierarchy: !is_map_board,
    }
}

pub fn get_map_config(conn: &Connection, scope_id: &str) -> rusqlite::Result<MapConfig> {
    let found = conn
        .query_row(
            "SELECT scope_id, mode, model_filter, show_mentions, show_hierarchy
             FROM map_configs WHERE scope_id = ?1",
            [scope_id],
            |r| {
                Ok(MapConfig {
                    scope_id: r.get(0)?,
                    mode: r.get(1)?,
                    model_filter: r.get(2)?,
                    show_mentions: r.get::<_, i64>(3)? != 0,
                    show_hierarchy: r.get::<_, i64>(4)? != 0,
                })
            },
        )
        .optional()?;
    if let Some(cfg) = found {
        return Ok(cfg);
    }
    let is_map_board = get_meta(conn, scope_id)?
        .map(|m| m.kind == "map")
        .unwrap_or(false);
    Ok(default_map_config(scope_id, is_map_board))
}

pub fn save_map_config(conn: &Connection, cfg: &MapConfig) -> rusqlite::Result<()> {
    let mode = if cfg.mode == "graph" { "graph" } else { "canvas" };
    conn.execute(
        "INSERT INTO map_configs (scope_id, mode, model_filter, show_mentions, show_hierarchy)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(scope_id) DO UPDATE SET
           mode = excluded.mode,
           model_filter = excluded.model_filter,
           show_mentions = excluded.show_mentions,
           show_hierarchy = excluded.show_hierarchy",
        params![
            cfg.scope_id,
            mode,
            cfg.model_filter,
            cfg.show_mentions as i64,
            cfg.show_hierarchy as i64
        ],
    )?;
    Ok(())
}

pub fn list_relation_types(conn: &Connection) -> rusqlite::Result<Vec<RelationType>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, category, direction, line_style, color, position
         FROM relation_types ORDER BY position, created_at",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(RelationType {
            id: r.get(0)?,
            name: r.get(1)?,
            category: r.get(2)?,
            direction: r.get(3)?,
            line_style: r.get(4)?,
            color: r.get(5)?,
            position: r.get(6)?,
        })
    })?;
    rows.collect()
}

pub fn upsert_relation_type(
    conn: &Connection,
    id: Option<&str>,
    name: &str,
    category: &str,
    direction: &str,
    line_style: &str,
    color: &str,
) -> rusqlite::Result<RelationType> {
    let clean_name: String = name.trim().chars().take(120).collect();
    let clean_name = if clean_name.is_empty() {
        "Relasi baru".to_string()
    } else {
        clean_name
    };
    let clean_cat: String = {
        let c: String = category.trim().chars().take(48).collect();
        if c.is_empty() { "kustom".into() } else { c }
    };
    let clean_dir = match direction {
        "both" | "none" | "forward" => direction,
        _ => "forward",
    };
    let clean_style = if line_style == "dashed" { "dashed" } else { "solid" };
    let clean_color: String = {
        let c: String = color.trim().chars().take(32).collect();
        if c.is_empty() { "#6366f1".into() } else { c }
    };

    if let Some(existing_id) = id.filter(|s| !s.trim().is_empty()) {
        let existing_pos: Option<i64> = conn
            .query_row(
                "SELECT position FROM relation_types WHERE id = ?1",
                [existing_id],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(pos) = existing_pos {
            conn.execute(
                "UPDATE relation_types
                 SET name = ?1, category = ?2, direction = ?3, line_style = ?4, color = ?5
                 WHERE id = ?6",
                params![clean_name, clean_cat, clean_dir, clean_style, clean_color, existing_id],
            )?;
            return Ok(RelationType {
                id: existing_id.to_string(),
                name: clean_name,
                category: clean_cat,
                direction: clean_dir.to_string(),
                line_style: clean_style.to_string(),
                color: clean_color,
                position: pos,
            });
        }
    }

    let new_type_id = new_id();
    let position: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), 0) + 1 FROM relation_types",
        [],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO relation_types (id, name, category, direction, line_style, color, position, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            new_type_id,
            clean_name,
            clean_cat,
            clean_dir,
            clean_style,
            clean_color,
            position,
            now()
        ],
    )?;
    Ok(RelationType {
        id: new_type_id,
        name: clean_name,
        category: clean_cat,
        direction: clean_dir.to_string(),
        line_style: clean_style.to_string(),
        color: clean_color,
        position,
    })
}

pub fn delete_relation_type(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    let deleted = conn.execute("DELETE FROM relation_types WHERE id = ?1", [id])?;
    Ok(deleted > 0)
}

fn row_to_relation(r: &Row) -> rusqlite::Result<Relation> {
    Ok(Relation {
        id: r.get(0)?,
        scope_id: r.get(1)?,
        source_id: r.get(2)?,
        source_kind: r.get(3)?,
        target_id: r.get(4)?,
        target_kind: r.get(5)?,
        type_id: r.get(6)?,
        label: r.get(7)?,
        direction: r.get(8)?,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

pub fn create_relation(
    conn: &Connection,
    scope_id: &str,
    source_id: &str,
    source_kind: &str,
    target_id: &str,
    target_kind: &str,
    type_id: &str,
    label: &str,
    direction: &str,
) -> rusqlite::Result<Option<Relation>> {
    if source_id.is_empty() || target_id.is_empty() {
        return Ok(None);
    }
    if source_id == target_id && source_kind == target_kind {
        return Ok(None);
    }
    let sk = if source_kind == "card" { "card" } else { "page" };
    let tk = if target_kind == "card" { "card" } else { "page" };
    // Page-to-page relations live in GLOBAL_SCOPE so they show up on the pages,
    // the global graph, and any map page containing both pages.
    let eff_scope = if sk == "page" && tk == "page" {
        GLOBAL_SCOPE
    } else if scope_id.trim().is_empty() {
        GLOBAL_SCOPE
    } else {
        scope_id.trim()
    };
    let clean_label: String = label.trim().chars().take(240).collect();
    let clean_dir = match direction {
        "forward" | "both" | "none" => direction,
        _ => "",
    };
    let ts = now();
    let id = new_id();
    conn.execute(
        "INSERT INTO relations (id, scope_id, source_id, source_kind, target_id, target_kind, type_id, label, direction, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
        params![id, eff_scope, source_id, sk, target_id, tk, type_id.trim(), clean_label, clean_dir, ts],
    )?;
    Ok(Some(Relation {
        id,
        scope_id: eff_scope.to_string(),
        source_id: source_id.to_string(),
        source_kind: sk.to_string(),
        target_id: target_id.to_string(),
        target_kind: tk.to_string(),
        type_id: type_id.trim().to_string(),
        label: clean_label,
        direction: clean_dir.to_string(),
        created_at: ts,
        updated_at: ts,
    }))
}

pub fn update_relation(
    conn: &Connection,
    id: &str,
    type_id: &str,
    label: &str,
    direction: &str,
    flip: bool,
) -> rusqlite::Result<Option<Relation>> {
    let existing = conn
        .query_row(
            "SELECT id, scope_id, source_id, source_kind, target_id, target_kind, type_id, label, direction, created_at, updated_at
             FROM relations WHERE id = ?1",
            [id],
            row_to_relation,
        )
        .optional()?;
    let Some(mut rel) = existing else {
        return Ok(None);
    };
    if flip {
        std::mem::swap(&mut rel.source_id, &mut rel.target_id);
        std::mem::swap(&mut rel.source_kind, &mut rel.target_kind);
    }
    rel.type_id = type_id.trim().to_string();
    rel.label = label.trim().chars().take(240).collect();
    rel.direction = match direction {
        "forward" | "both" | "none" => direction.to_string(),
        _ => String::new(),
    };
    rel.updated_at = now();
    conn.execute(
        "UPDATE relations
         SET source_id = ?1, source_kind = ?2, target_id = ?3, target_kind = ?4,
             type_id = ?5, label = ?6, direction = ?7, updated_at = ?8
         WHERE id = ?9",
        params![
            rel.source_id,
            rel.source_kind,
            rel.target_id,
            rel.target_kind,
            rel.type_id,
            rel.label,
            rel.direction,
            rel.updated_at,
            rel.id
        ],
    )?;
    Ok(Some(rel))
}

pub fn delete_relation(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    let changed = conn.execute("DELETE FROM relations WHERE id = ?1", [id])?;
    Ok(changed > 0)
}

/// Extracts `page://<id>` targets from inline block HTML.
fn extract_inline_page_refs(html: &str) -> Vec<String> {
    let mut refs = Vec::new();
    let needle = "page://";
    let mut rest = html;
    while let Some(pos) = rest.find(needle) {
        let after = &rest[pos + needle.len()..];
        let id: String = after
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .collect();
        let len = id.len();
        if !id.is_empty() {
            refs.push(id);
        }
        rest = &after[len..];
    }
    refs
}

/// Scans non-trashed pages' blocks for `@mention` (`page://<id>`) and `/halaman` (`type = 'page'`) links.
pub fn list_auto_links(conn: &Connection) -> rusqlite::Result<Vec<AutoLink>> {
    let visible = visible_pages(conn)?;
    let valid_ids: HashSet<String> = visible.into_iter().map(|p| p.id).collect();
    let mut stmt = conn.prepare(
        "SELECT page_id, type, content, ref_id
         FROM blocks
         WHERE (type = 'page' AND ref_id IS NOT NULL AND ref_id != '')
            OR (type != 'code' AND content LIKE '%page://%')",
    )?;
    let mut seen: HashSet<AutoLink> = HashSet::new();
    let mut out: Vec<AutoLink> = Vec::new();
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let page_id: String = row.get(0)?;
        if !valid_ids.contains(&page_id) {
            continue;
        }
        let kind: String = row.get(1)?;
        let content: String = row.get(2)?;
        let ref_id: Option<String> = row.get(3)?;
        if kind == "page" {
            if let Some(target) = ref_id {
                if target != page_id && valid_ids.contains(&target) {
                    let link = AutoLink {
                        source_id: page_id.clone(),
                        target_id: target,
                        kind: "embed".into(),
                    };
                    if seen.insert(link.clone()) {
                        out.push(link);
                    }
                }
            }
        } else {
            for target in extract_inline_page_refs(&content) {
                if target != page_id && valid_ids.contains(&target) {
                    let link = AutoLink {
                        source_id: page_id.clone(),
                        target_id: target,
                        kind: "mention".into(),
                    };
                    if seen.insert(link.clone()) {
                        out.push(link);
                    }
                }
            }
        }
    }
    Ok(out)
}

pub fn list_map_placements(conn: &Connection, scope_id: &str) -> rusqlite::Result<Vec<MapPlacement>> {
    let mut stmt = conn.prepare(
        "SELECT scope_id, node_id, x, y, pinned FROM map_placements WHERE scope_id = ?1",
    )?;
    let rows = stmt.query_map([scope_id], |r| {
        Ok(MapPlacement {
            scope_id: r.get(0)?,
            node_id: r.get(1)?,
            x: r.get(2)?,
            y: r.get(3)?,
            pinned: r.get::<_, i64>(4)? != 0,
        })
    })?;
    rows.collect()
}

pub fn save_map_placements(
    conn: &Connection,
    scope_id: &str,
    items: &[MapPlacement],
) -> rusqlite::Result<()> {
    let ts = now();
    let tx = conn.unchecked_transaction()?;
    let mut stmt = tx.prepare(
        "INSERT INTO map_placements (scope_id, node_id, x, y, pinned, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(scope_id, node_id) DO UPDATE SET
           x = excluded.x,
           y = excluded.y,
           pinned = excluded.pinned,
           updated_at = excluded.updated_at",
    )?;
    for item in items {
        if item.node_id.is_empty() {
            continue;
        }
        let x = if item.x.is_finite() { item.x } else { 0.0 };
        let y = if item.y.is_finite() { item.y } else { 0.0 };
        stmt.execute(params![scope_id, item.node_id, x, y, item.pinned as i64, ts])?;
    }
    drop(stmt);
    tx.commit()
}

pub fn remove_map_placement(conn: &Connection, scope_id: &str, node_id: &str) -> rusqlite::Result<bool> {
    let deleted = conn.execute(
        "DELETE FROM map_placements WHERE scope_id = ?1 AND node_id = ?2",
        params![scope_id, node_id],
    )?;
    Ok(deleted > 0)
}

fn row_to_card(r: &Row) -> rusqlite::Result<MapCard> {
    Ok(MapCard {
        id: r.get(0)?,
        scope_id: r.get(1)?,
        title: r.get(2)?,
        icon: r.get(3)?,
        note: r.get(4)?,
        status: r.get(5)?,
        color: r.get(6)?,
        x: r.get(7)?,
        y: r.get(8)?,
        width: r.get(9)?,
        created_at: r.get(10)?,
        updated_at: r.get(11)?,
    })
}

pub fn list_map_cards(conn: &Connection, scope_id: &str) -> rusqlite::Result<Vec<MapCard>> {
    let mut stmt = conn.prepare(
        "SELECT id, scope_id, title, icon, note, status, color, x, y, width, created_at, updated_at
         FROM map_cards WHERE scope_id = ?1 ORDER BY created_at",
    )?;
    let rows = stmt.query_map([scope_id], row_to_card)?;
    rows.collect()
}

pub fn create_map_card(
    conn: &Connection,
    scope_id: &str,
    title: &str,
    icon: &str,
    note: &str,
    status: &str,
    color: &str,
    x: f64,
    y: f64,
) -> rusqlite::Result<MapCard> {
    let id = new_id();
    let ts = now();
    let clean_scope = if scope_id.trim().is_empty() { GLOBAL_SCOPE } else { scope_id.trim() };
    let clean_title: String = title.trim().chars().take(200).collect();
    let clean_icon: String = {
        let ic: String = icon.trim().chars().take(12).collect();
        if ic.is_empty() { "🧩".into() } else { ic }
    };
    let clean_note: String = note.trim().chars().take(2000).collect();
    let clean_status = match status {
        "belum" | "jalan" | "tertunda" | "selesai" => status,
        _ => "",
    };
    let clean_color: String = color.trim().chars().take(32).collect();
    let sx = if x.is_finite() { x } else { 0.0 };
    let sy = if y.is_finite() { y } else { 0.0 };
    conn.execute(
        "INSERT INTO map_cards (id, scope_id, title, icon, note, status, color, x, y, width, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 210.0, ?10, ?10)",
        params![id, clean_scope, clean_title, clean_icon, clean_note, clean_status, clean_color, sx, sy, ts],
    )?;
    Ok(MapCard {
        id,
        scope_id: clean_scope.to_string(),
        title: clean_title,
        icon: clean_icon,
        note: clean_note,
        status: clean_status.to_string(),
        color: clean_color,
        x: sx,
        y: sy,
        width: 210.0,
        created_at: ts,
        updated_at: ts,
    })
}

pub fn update_map_card(
    conn: &Connection,
    id: &str,
    title: &str,
    icon: &str,
    note: &str,
    status: &str,
    color: &str,
    x: f64,
    y: f64,
) -> rusqlite::Result<Option<MapCard>> {
    let existing = conn
        .query_row(
            "SELECT id, scope_id, title, icon, note, status, color, x, y, width, created_at, updated_at
             FROM map_cards WHERE id = ?1",
            [id],
            row_to_card,
        )
        .optional()?;
    let Some(mut card) = existing else {
        return Ok(None);
    };
    card.title = title.trim().chars().take(200).collect();
    let ic: String = icon.trim().chars().take(12).collect();
    card.icon = if ic.is_empty() { "🧩".into() } else { ic };
    card.note = note.trim().chars().take(2000).collect();
    card.status = match status {
        "belum" | "jalan" | "tertunda" | "selesai" => status.to_string(),
        _ => String::new(),
    };
    card.color = color.trim().chars().take(32).collect();
    if x.is_finite() {
        card.x = x;
    }
    if y.is_finite() {
        card.y = y;
    }
    card.updated_at = now();
    conn.execute(
        "UPDATE map_cards
         SET title = ?1, icon = ?2, note = ?3, status = ?4, color = ?5, x = ?6, y = ?7, updated_at = ?8
         WHERE id = ?9",
        params![
            card.title,
            card.icon,
            card.note,
            card.status,
            card.color,
            card.x,
            card.y,
            card.updated_at,
            card.id
        ],
    )?;
    Ok(Some(card))
}

pub fn delete_map_card(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    let tx = conn.unchecked_transaction()?;
    let deleted = tx.execute("DELETE FROM map_cards WHERE id = ?1", [id])?;
    tx.execute(
        "DELETE FROM relations WHERE (source_kind = 'card' AND source_id = ?1) OR (target_kind = 'card' AND target_id = ?1)",
        [id],
    )?;
    tx.commit()?;
    Ok(deleted > 0)
}

fn escape_basic_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Promotes a free-form mapping card into a full Notion page (or database row if parent is a `db`),
/// preserving its exact canvas position and transferring all incoming & outgoing relationships.
pub fn promote_map_card(
    conn: &Connection,
    card_id: &str,
    parent_id: Option<&str>,
) -> rusqlite::Result<Option<Page>> {
    let existing = conn
        .query_row(
            "SELECT id, scope_id, title, icon, note, status, color, x, y, width, created_at, updated_at
             FROM map_cards WHERE id = ?1",
            [card_id],
            row_to_card,
        )
        .optional()?;
    let Some(card) = existing else {
        return Ok(None);
    };

    let parent_meta = match parent_id {
        Some(pid) => get_meta(conn, pid)?,
        None => None,
    };
    let effective_parent = parent_meta.as_ref().map(|p| p.id.as_str());
    let created = create_page(conn, effective_parent)?;
    let page_id = created.meta.id.clone();
    let title = if card.title.trim().is_empty() {
        "Fitur baru".to_string()
    } else {
        card.title.clone()
    };
    rename_page(conn, &page_id, &title)?;
    if !card.icon.trim().is_empty() {
        set_page_icon(conn, &page_id, &card.icon)?;
    }
    if !card.note.trim().is_empty() {
        let blk = Block {
            id: new_id(),
            kind: "paragraph".into(),
            content: escape_basic_html(&card.note).replace('\n', "<br>"),
            checked: false,
            depth: 0,
            ref_id: None,
            lang: String::new(),
            collapsed: false,
            meta: String::new(),
        };
        save_blocks(conn, &page_id, &[blk])?;
    }
    if parent_meta.as_ref().map(|p| p.kind.as_str()) == Some("db") {
        let status = match card.status.as_str() {
            "belum" | "jalan" | "tertunda" | "selesai" => card.status.clone(),
            _ => "belum".into(),
        };
        set_row_props(
            conn,
            &page_id,
            &RowProps {
                status,
                priority: "sedang".into(),
                note: card.note.clone(),
                due_date: String::new(),
                custom: HashMap::new(),
            },
        )?;
    }

    let ts = now();
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO map_placements (scope_id, node_id, x, y, pinned, updated_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5)
         ON CONFLICT(scope_id, node_id) DO UPDATE SET x = excluded.x, y = excluded.y, pinned = 1, updated_at = excluded.updated_at",
        params![card.scope_id, page_id, card.x, card.y, ts],
    )?;
    tx.execute(
        "UPDATE relations SET source_id = ?1, source_kind = 'page', updated_at = ?2
         WHERE source_kind = 'card' AND source_id = ?3",
        params![page_id, ts, card_id],
    )?;
    tx.execute(
        "UPDATE relations SET target_id = ?1, target_kind = 'page', updated_at = ?2
         WHERE target_kind = 'card' AND target_id = ?3",
        params![page_id, ts, card_id],
    )?;
    tx.execute(
        "UPDATE relations SET scope_id = '__global__'
         WHERE source_kind = 'page' AND target_kind = 'page' AND scope_id != '__global__'",
        [],
    )?;
    tx.execute("DELETE FROM map_cards WHERE id = ?1", [card_id])?;
    tx.commit()?;

    get_page(conn, &page_id)
}

pub fn get_graph_snapshot(conn: &Connection, scope_id: &str) -> rusqlite::Result<GraphSnapshot> {
    let eff_scope = if scope_id.trim().is_empty() {
        GLOBAL_SCOPE
    } else {
        scope_id.trim()
    };
    let config = get_map_config(conn, eff_scope)?;
    let relation_types = list_relation_types(conn)?;
    let placements = list_map_placements(conn, eff_scope)?;
    let cards = list_map_cards(conn, eff_scope)?;
    let auto_links = list_auto_links(conn)?;

    let mut stmt = conn.prepare(
        "SELECT id, scope_id, source_id, source_kind, target_id, target_kind, type_id, label, direction, created_at, updated_at
         FROM relations
         WHERE scope_id = '__global__' OR scope_id = ?1
         ORDER BY created_at",
    )?;
    let relations: Vec<Relation> = stmt
        .query_map([eff_scope], row_to_relation)?
        .collect::<rusqlite::Result<_>>()?;

    Ok(GraphSnapshot {
        scope_id: eff_scope.to_string(),
        config,
        relation_types,
        relations,
        auto_links,
        placements,
        cards,
    })
}

pub fn list_page_relations(conn: &Connection, page_id: &str) -> rusqlite::Result<PageRelations> {
    let relation_types = list_relation_types(conn)?;
    let mut stmt = conn.prepare(
        "SELECT id, scope_id, source_id, source_kind, target_id, target_kind, type_id, label, direction, created_at, updated_at
         FROM relations
         WHERE (source_kind = 'page' AND source_id = ?1)
            OR (target_kind = 'page' AND target_id = ?1)
         ORDER BY created_at",
    )?;
    let relations: Vec<Relation> = stmt
        .query_map([page_id], row_to_relation)?
        .collect::<rusqlite::Result<_>>()?;
    let auto_links = list_auto_links(conn)?
        .into_iter()
        .filter(|l| l.source_id == page_id || l.target_id == page_id)
        .collect();
    Ok(PageRelations {
        relation_types,
        relations,
        auto_links,
    })
}

fn seed_block(kind: &str, content: &str) -> Block {
    Block {
        id: new_id(),
        kind: kind.into(),
        content: content.into(),
        checked: false,
        depth: 0,
        ref_id: None,
        lang: String::new(),
        collapsed: false,
        meta: String::new(),
    }
}

fn seed_if_empty(conn: &Connection) -> rusqlite::Result<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM pages", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }

    let home = create_page(conn, None)?;
    let guide = create_page(conn, Some(&home.meta.id))?;
    rename_page(conn, &home.meta.id, "Selamat datang di Ennoia")?;
    set_page_icon(conn, &home.meta.id, "👋")?;
    rename_page(conn, &guide.meta.id, "Pintasan & tips")?;
    set_page_icon(conn, &guide.meta.id, "💡")?;

    let mut page_link = seed_block("page", "");
    page_link.ref_id = Some(guide.meta.id.clone());
    let mut done = seed_block("todo", "Jelajahi halaman contoh di bawah");
    done.checked = true;
    let mut todo = seed_block("todo", "Tulis catatan pertamamu");
    todo.checked = false;
    let mut todo2 = seed_block("todo", "Coba blok kode dan kutipan");
    todo2.checked = false;

    let home_blocks = vec![
        seed_block(
            "paragraph",
            "Ennoia adalah ruang kerja lokal milikmu — catatan, rencana, dan ide tersimpan di komputermu sendiri.",
        ),
        seed_block("h2", "Mulai menulis"),
        seed_block(
            "bulleted",
            "Klik di mana saja lalu mulai mengetik. Setiap baris adalah blok yang bisa diatur.",
        ),
        seed_block(
            "bulleted",
            "Ketik <code>/</code> untuk membuka menu blok: judul, daftar, todo, kode, kutipan, dan lainnya.",
        ),
        seed_block(
            "bulleted",
            "Di awal baris, ketik <code>#</code>, <code>##</code>, <code>-</code>, <code>1.</code>, <code>[]</code>, atau <code>&gt;</code> lalu spasi untuk mengubah jenis blok.",
        ),
        seed_block("h2", "Rencanakan hari ini"),
        done,
        todo,
        todo2,
        seed_block(
            "quote",
            "Tulis ide, rencanakan proyek, dan susun pengetahuanmu di satu tempat.",
        ),
        seed_block("h2", "Contoh blok kode"),
        seed_block("code", "fn main() {\n    println!(\"Halo, Ennoia!\");\n}"),
        seed_block("h2", "Halaman lain"),
        page_link,
        seed_block("paragraph", ""),
    ];
    save_blocks(conn, &home.meta.id, &home_blocks)?;

    let mut extra_todo = seed_block("todo", "Buat sub-halaman baru lewat / Halaman");
    extra_todo.checked = false;
    let guide_blocks = vec![
        seed_block("h2", "Pintasan papan tik"),
        seed_block(
            "bulleted",
            "Enter — buat blok baru. Shift+Enter — baris baru di blok yang sama.",
        ),
        seed_block(
            "bulleted",
            "Tab dan Shift+Tab — geser item daftar menjorok ke dalam atau ke luar.",
        ),
        seed_block(
            "bulleted",
            "Backspace di awal blok — gabungkan dengan blok sebelumnya, atau ubah blok menjadi teks biasa.",
        ),
        seed_block(
            "bulleted",
            "Panah atas dan bawah — berpindah antar blok saat kursor berada di ujung blok.",
        ),
        seed_block("h2", "Format teks"),
        seed_block(
            "paragraph",
            "Pilih teks untuk memunculkan bilah format: tebal, miring, garis bawah, coret, kode, dan tautan.",
        ),
        seed_block("h2", "Menu blok"),
        seed_block(
            "paragraph",
            "Arahkan kursor ke sebuah blok lalu klik pegangan <code>⋮⋮</code> di kirinya untuk menduplikasi, memindahkan, atau menghapus blok.",
        ),
        extra_todo,
        seed_block("divider", ""),
        seed_block("paragraph", "Semua perubahan tersimpan otomatis."),
    ];
    save_blocks(conn, &guide.meta.id, &guide_blocks)?;
    Ok(())
}

// ------------------------------------------------------------------ page comments

pub fn list_comments(conn: &Connection, page_id: &str) -> rusqlite::Result<Vec<PageComment>> {
    let mut stmt = conn.prepare(
        "SELECT id, page_id, author, body, resolved, created_at
         FROM page_comments
         WHERE page_id = ?1
         ORDER BY created_at ASC",
    )?;
    let rows = stmt.query_map([page_id], |r| {
        Ok(PageComment {
            id: r.get(0)?,
            page_id: r.get(1)?,
            author: r.get(2)?,
            body: r.get(3)?,
            resolved: r.get::<_, i64>(4)? != 0,
            created_at: r.get(5)?,
        })
    })?;
    rows.collect()
}

pub fn add_comment(
    conn: &Connection,
    page_id: &str,
    author: &str,
    body: &str,
) -> rusqlite::Result<Option<PageComment>> {
    let clean_body = body.trim();
    if clean_body.is_empty() || get_meta(conn, page_id)?.is_none() {
        return Ok(None);
    }
    let clean_author = if author.trim().is_empty() {
        "Saya"
    } else {
        author.trim()
    };
    let comment = PageComment {
        id: new_id(),
        page_id: page_id.to_string(),
        author: clean_author.to_string(),
        body: clean_body.to_string(),
        resolved: false,
        created_at: now(),
    };
    conn.execute(
        "INSERT INTO page_comments (id, page_id, author, body, resolved, created_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?5)",
        params![
            comment.id,
            comment.page_id,
            comment.author,
            comment.body,
            comment.created_at
        ],
    )?;
    Ok(Some(comment))
}

pub fn set_comment_resolved(
    conn: &Connection,
    id: &str,
    resolved: bool,
) -> rusqlite::Result<bool> {
    let changed = conn.execute(
        "UPDATE page_comments SET resolved = ?1 WHERE id = ?2",
        params![resolved as i64, id],
    )?;
    Ok(changed > 0)
}

pub fn delete_comment(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    let changed = conn.execute("DELETE FROM page_comments WHERE id = ?1", [id])?;
    Ok(changed > 0)
}

// ------------------------------------------------------------------ cloud sync bundle (Laptop <-> Android)

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSection {
    pub id: String,
    pub name: String,
    pub position: i64,
    pub collapsed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPage {
    pub id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub icon: String,
    pub cover: String,
    pub kind: String,
    pub props: String,
    pub section_id: String,
    pub position: i64,
    pub favorite: bool,
    pub locked: bool,
    pub trashed: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncBlock {
    pub id: String,
    pub page_id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub content: String,
    pub checked: bool,
    pub depth: i64,
    pub ref_id: Option<String>,
    pub position: i64,
    pub lang: String,
    pub collapsed: bool,
    pub plain: String,
    pub meta: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncMapConfig {
    pub scope_id: String,
    pub mode: String,
    pub model_filter: String,
    pub show_mentions: bool,
    pub show_hierarchy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SyncBundle {
    #[serde(default)]
    pub sections: Vec<SyncSection>,
    #[serde(default)]
    pub pages: Vec<SyncPage>,
    #[serde(default)]
    pub blocks: Vec<SyncBlock>,
    #[serde(default)]
    pub comments: Vec<PageComment>,
    #[serde(default)]
    pub relation_types: Vec<RelationType>,
    #[serde(default)]
    pub relations: Vec<Relation>,
    #[serde(default)]
    pub map_cards: Vec<MapCard>,
    #[serde(default)]
    pub map_placements: Vec<MapPlacement>,
    #[serde(default)]
    pub map_configs: Vec<SyncMapConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncImportStats {
    pub pages_merged: usize,
    pub blocks_merged: usize,
    pub sections_merged: usize,
    pub relations_merged: usize,
}

pub fn export_sync_bundle(conn: &Connection) -> rusqlite::Result<SyncBundle> {
    let sections = {
        let mut st = conn.prepare("SELECT id, name, position, collapsed FROM sections ORDER BY position, id")?;
        let rows = st.query_map([], |r| {
            Ok(SyncSection {
                id: r.get(0)?,
                name: r.get(1)?,
                position: r.get(2)?,
                collapsed: r.get::<_, i64>(3)? != 0,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let pages = {
        let mut st = conn.prepare(
            "SELECT id, parent_id, title, icon, COALESCE(cover, ''), COALESCE(kind, 'doc'),
                    COALESCE(props, '{}'), COALESCE(section_id, ''), position, favorite,
                    COALESCE(locked, 0), trashed, created_at, updated_at
             FROM pages ORDER BY created_at, position",
        )?;
        let rows = st.query_map([], |r| {
            Ok(SyncPage {
                id: r.get(0)?,
                parent_id: r.get(1)?,
                title: r.get(2)?,
                icon: r.get(3)?,
                cover: r.get(4)?,
                kind: r.get(5)?,
                props: r.get(6)?,
                section_id: r.get(7)?,
                position: r.get(8)?,
                favorite: r.get::<_, i64>(9)? != 0,
                locked: r.get::<_, i64>(10)? != 0,
                trashed: r.get::<_, i64>(11)? != 0,
                created_at: r.get(12)?,
                updated_at: r.get(13)?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let blocks = {
        let mut st = conn.prepare(
            "SELECT id, page_id, type, content, checked, depth, ref_id, position,
                    COALESCE(lang, ''), COALESCE(collapsed, 0), COALESCE(plain, ''), COALESCE(meta, '')
             FROM blocks ORDER BY page_id, position",
        )?;
        let rows = st.query_map([], |r| {
            Ok(SyncBlock {
                id: r.get(0)?,
                page_id: r.get(1)?,
                kind: r.get(2)?,
                content: r.get(3)?,
                checked: r.get::<_, i64>(4)? != 0,
                depth: r.get(5)?,
                ref_id: r.get(6)?,
                position: r.get(7)?,
                lang: r.get(8)?,
                collapsed: r.get::<_, i64>(9)? != 0,
                plain: r.get(10)?,
                meta: r.get(11)?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let comments = {
        let mut st = conn.prepare(
            "SELECT id, page_id, author, body, resolved, created_at FROM page_comments ORDER BY created_at",
        )?;
        let rows = st.query_map([], |r| {
            Ok(PageComment {
                id: r.get(0)?,
                page_id: r.get(1)?,
                author: r.get(2)?,
                body: r.get(3)?,
                resolved: r.get::<_, i64>(4)? != 0,
                created_at: r.get(5)?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let relation_types = {
        let mut st = conn.prepare(
            "SELECT id, name, category, direction, line_style, color, position FROM relation_types ORDER BY position",
        )?;
        let rows = st.query_map([], |r| {
            Ok(RelationType {
                id: r.get(0)?,
                name: r.get(1)?,
                category: r.get(2)?,
                direction: r.get(3)?,
                line_style: r.get(4)?,
                color: r.get(5)?,
                position: r.get(6)?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let relations = {
        let mut st = conn.prepare(
            "SELECT id, scope_id, source_id, source_kind, target_id, target_kind, type_id, label, direction, created_at, updated_at
             FROM relations ORDER BY created_at",
        )?;
        let rows = st.query_map([], row_to_relation)?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let map_cards = {
        let mut st = conn.prepare(
            "SELECT id, scope_id, title, icon, note, status, color, x, y, width, created_at, updated_at
             FROM map_cards ORDER BY created_at",
        )?;
        let rows = st.query_map([], |r| {
            Ok(MapCard {
                id: r.get(0)?,
                scope_id: r.get(1)?,
                title: r.get(2)?,
                icon: r.get(3)?,
                note: r.get(4)?,
                status: r.get(5)?,
                color: r.get(6)?,
                x: r.get(7)?,
                y: r.get(8)?,
                width: r.get(9)?,
                created_at: r.get(10)?,
                updated_at: r.get(11)?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let map_placements = {
        let mut st = conn.prepare(
            "SELECT scope_id, node_id, x, y, pinned FROM map_placements",
        )?;
        let rows = st.query_map([], |r| {
            Ok(MapPlacement {
                scope_id: r.get(0)?,
                node_id: r.get(1)?,
                x: r.get(2)?,
                y: r.get(3)?,
                pinned: r.get::<_, i64>(4)? != 0,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let map_configs = {
        let mut st = conn.prepare(
            "SELECT scope_id, mode, model_filter, show_mentions, show_hierarchy FROM map_configs",
        )?;
        let rows = st.query_map([], |r| {
            Ok(SyncMapConfig {
                scope_id: r.get(0)?,
                mode: r.get(1)?,
                model_filter: r.get(2)?,
                show_mentions: r.get::<_, i64>(3)? != 0,
                show_hierarchy: r.get::<_, i64>(4)? != 0,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    Ok(SyncBundle {
        sections,
        pages,
        blocks,
        comments,
        relation_types,
        relations,
        map_cards,
        map_placements,
        map_configs,
    })
}

pub fn import_sync_bundle(
    conn: &mut Connection,
    bundle: SyncBundle,
    force_overwrite: bool,
) -> rusqlite::Result<SyncImportStats> {
    conn.execute_batch("PRAGMA foreign_keys = OFF;")?;
    let res = (|| -> rusqlite::Result<SyncImportStats> {
        let tx = conn.transaction()?;

        // If this is a fresh device holding only the default seeded welcome pages and cloud has real pages, clear seed pages first
        if !bundle.pages.is_empty() {
            let local_titles: Vec<String> = {
                let mut st = tx.prepare("SELECT title FROM pages")?;
                let rows = st.query_map([], |r| r.get::<_, String>(0))?;
                rows.collect::<rusqlite::Result<Vec<_>>>()?
            };
            let only_seed = !local_titles.is_empty()
                && local_titles.len() <= 2
                && local_titles
                    .iter()
                    .all(|t| t == "Selamat datang di Ennoia" || t == "Pintasan & tips");
            if only_seed || force_overwrite {
                tx.execute("DELETE FROM page_comments", [])?;
                tx.execute("DELETE FROM blocks", [])?;
                tx.execute("DELETE FROM pages", [])?;
                if !bundle.sections.is_empty() {
                    tx.execute("DELETE FROM sections", [])?;
                }
            }
        }

        let mut sections_merged = 0usize;
        for s in &bundle.sections {
            tx.execute(
                "INSERT INTO sections (id, name, position, collapsed)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   position = excluded.position,
                   collapsed = excluded.collapsed",
                params![s.id, s.name, s.position, s.collapsed as i64],
            )?;
            sections_merged += 1;
        }

        // Track existing local page updated_at timestamps for Last-Write-Wins
        let mut local_updated: HashMap<String, i64> = HashMap::new();
        {
            let mut st = tx.prepare("SELECT id, updated_at FROM pages")?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
            for row in rows {
                let (id, ts) = row?;
                local_updated.insert(id, ts);
            }
        }

        let mut winning_pages: HashSet<String> = HashSet::new();
        let mut pages_merged = 0usize;
        for p in &bundle.pages {
            let local_ts = local_updated.get(&p.id).copied();
            let should_apply = force_overwrite || match local_ts {
                None => true,
                Some(ts) => p.updated_at > ts,
            };
            if should_apply {
                tx.execute(
                    "INSERT INTO pages (id, parent_id, title, icon, cover, kind, props, section_id, position, favorite, locked, trashed, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
                     ON CONFLICT(id) DO UPDATE SET
                       parent_id = excluded.parent_id,
                       title = excluded.title,
                       icon = excluded.icon,
                       cover = excluded.cover,
                       kind = excluded.kind,
                       props = excluded.props,
                       section_id = excluded.section_id,
                       position = excluded.position,
                       favorite = excluded.favorite,
                       locked = excluded.locked,
                       trashed = excluded.trashed,
                       updated_at = excluded.updated_at",
                    params![
                        p.id,
                        p.parent_id,
                        p.title,
                        p.icon,
                        p.cover,
                        p.kind,
                        p.props,
                        p.section_id,
                        p.position,
                        p.favorite as i64,
                        p.locked as i64,
                        p.trashed as i64,
                        p.created_at,
                        p.updated_at
                    ],
                )?;
                winning_pages.insert(p.id.clone());
                pages_merged += 1;
            }
        }

        // Replace blocks for pages that won from cloud (eliminates stale/deleted blocks)
        let mut blocks_by_page: HashMap<&str, Vec<&SyncBlock>> = HashMap::new();
        for b in &bundle.blocks {
            blocks_by_page.entry(b.page_id.as_str()).or_default().push(b);
        }
        let mut blocks_merged = 0usize;
        for pid in &winning_pages {
            tx.execute("DELETE FROM blocks WHERE page_id = ?1", [pid])?;
            if let Some(list) = blocks_by_page.get(pid.as_str()) {
                for b in list {
                    tx.execute(
                        "INSERT INTO blocks (id, page_id, type, content, checked, depth, ref_id, position, lang, collapsed, plain, meta)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                         ON CONFLICT(id) DO UPDATE SET
                           page_id = excluded.page_id,
                           type = excluded.type,
                           content = excluded.content,
                           checked = excluded.checked,
                           depth = excluded.depth,
                           ref_id = excluded.ref_id,
                           position = excluded.position,
                           lang = excluded.lang,
                           collapsed = excluded.collapsed,
                           plain = excluded.plain,
                           meta = excluded.meta",
                        params![
                            b.id,
                            b.page_id,
                            b.kind,
                            b.content,
                            b.checked as i64,
                            b.depth,
                            b.ref_id,
                            b.position,
                            b.lang,
                            b.collapsed as i64,
                            b.plain,
                            b.meta
                        ],
                    )?;
                    blocks_merged += 1;
                }
            }
        }

        // Comments
        for c in &bundle.comments {
            tx.execute(
                "INSERT INTO page_comments (id, page_id, author, body, resolved, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(id) DO UPDATE SET
                   body = excluded.body,
                   resolved = excluded.resolved",
                params![c.id, c.page_id, c.author, c.body, c.resolved as i64, c.created_at],
            )?;
        }

        // Relation types
        for rt in &bundle.relation_types {
            tx.execute(
                "INSERT INTO relation_types (id, name, category, direction, line_style, color, position, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   category = excluded.category,
                   direction = excluded.direction,
                   line_style = excluded.line_style,
                   color = excluded.color,
                   position = excluded.position",
                params![rt.id, rt.name, rt.category, rt.direction, rt.line_style, rt.color, rt.position, now()],
            )?;
        }

        // Relations
        let mut relations_merged = 0usize;
        for r in &bundle.relations {
            tx.execute(
                "INSERT INTO relations (id, scope_id, source_id, source_kind, target_id, target_kind, type_id, label, direction, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                 ON CONFLICT(id) DO UPDATE SET
                   scope_id = excluded.scope_id,
                   source_id = excluded.source_id,
                   source_kind = excluded.source_kind,
                   target_id = excluded.target_id,
                   target_kind = excluded.target_kind,
                   type_id = excluded.type_id,
                   label = excluded.label,
                   direction = excluded.direction,
                   updated_at = excluded.updated_at
                 WHERE excluded.updated_at >= relations.updated_at",
                params![
                    r.id,
                    r.scope_id,
                    r.source_id,
                    r.source_kind,
                    r.target_id,
                    r.target_kind,
                    r.type_id,
                    r.label,
                    r.direction,
                    r.created_at,
                    r.updated_at
                ],
            )?;
            relations_merged += 1;
        }

        // Map cards
        for c in &bundle.map_cards {
            tx.execute(
                "INSERT INTO map_cards (id, scope_id, title, icon, note, status, color, x, y, width, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                 ON CONFLICT(id) DO UPDATE SET
                   title = excluded.title,
                   icon = excluded.icon,
                   note = excluded.note,
                   status = excluded.status,
                   color = excluded.color,
                   x = excluded.x,
                   y = excluded.y,
                   width = excluded.width,
                   updated_at = excluded.updated_at
                 WHERE excluded.updated_at >= map_cards.updated_at",
                params![c.id, c.scope_id, c.title, c.icon, c.note, c.status, c.color, c.x, c.y, c.width, c.created_at, c.updated_at],
            )?;
        }

        // Map placements
        for pl in &bundle.map_placements {
            tx.execute(
                "INSERT INTO map_placements (scope_id, node_id, x, y, pinned, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(scope_id, node_id) DO UPDATE SET
                   x = excluded.x,
                   y = excluded.y,
                   pinned = excluded.pinned,
                   updated_at = excluded.updated_at",
                params![pl.scope_id, pl.node_id, pl.x, pl.y, pl.pinned as i64, now()],
            )?;
        }

        // Map configs
        for cfg in &bundle.map_configs {
            tx.execute(
                "INSERT INTO map_configs (scope_id, mode, model_filter, show_mentions, show_hierarchy)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(scope_id) DO UPDATE SET
                   mode = excluded.mode,
                   model_filter = excluded.model_filter,
                   show_mentions = excluded.show_mentions,
                   show_hierarchy = excluded.show_hierarchy",
                params![cfg.scope_id, cfg.mode, cfg.model_filter, cfg.show_mentions as i64, cfg.show_hierarchy as i64],
            )?;
        }

        // Clean any dangling parent_id or orphaned blocks/comments so FK integrity stays 100% clean
        tx.execute(
            "UPDATE pages SET parent_id = NULL WHERE parent_id IS NOT NULL AND parent_id NOT IN (SELECT id FROM pages)",
            [],
        )?;
        tx.execute("DELETE FROM blocks WHERE page_id NOT IN (SELECT id FROM pages)", [])?;
        tx.execute("DELETE FROM page_comments WHERE page_id NOT IN (SELECT id FROM pages)", [])?;

        tx.commit()?;
        Ok(SyncImportStats {
            pages_merged,
            blocks_merged,
            sections_merged,
            relations_merged,
        })
    })();
    let _ = conn.execute_batch("PRAGMA foreign_keys = ON;");
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        init(&conn).unwrap();
        conn
    }

    fn blk(kind: &str, content: &str) -> Block {
        Block {
            id: new_id(),
            kind: kind.into(),
            content: content.into(),
            checked: false,
            depth: 0,
            ref_id: None,
            lang: String::new(),
            collapsed: false,
            meta: String::new(),
        }
    }

    #[test]
    fn seeds_welcome_pages_once() {
        let conn = mem();
        let pages = list_pages(&conn).unwrap();
        assert_eq!(pages.len(), 2);
        let home = pages.iter().find(|p| p.parent_id.is_none()).unwrap();
        assert_eq!(home.title, "Selamat datang di Ennoia");
        let child = pages.iter().find(|p| p.parent_id.is_some()).unwrap();
        assert_eq!(child.parent_id.as_deref(), Some(home.id.as_str()));
        let page = get_page(&conn, &home.id).unwrap().unwrap();
        assert!(page
            .blocks
            .iter()
            .any(|b| b.kind == "page" && b.ref_id.as_deref() == Some(child.id.as_str())));
        init(&conn).unwrap();
        assert_eq!(list_pages(&conn).unwrap().len(), 2);
    }

    #[test]
    fn page_and_blocks_roundtrip() {
        let conn = mem();
        let page = create_page(&conn, None).unwrap();
        assert_eq!(page.blocks.len(), 1);
        let mut h = blk("h1", "Judul <b>tebal</b>");
        h.lang = String::new();
        let mut todo = blk("todo", "Tugas");
        todo.checked = true;
        todo.depth = 2;
        let blocks = vec![h, todo];
        save_blocks(&conn, &page.meta.id, &blocks).unwrap();
        rename_page(&conn, &page.meta.id, "Catatan").unwrap();
        set_page_icon(&conn, &page.meta.id, "📝").unwrap();
        set_page_favorite(&conn, &page.meta.id, true).unwrap();
        set_page_cover(&conn, &page.meta.id, "cover.png").unwrap();
        set_page_locked(&conn, &page.meta.id, true).unwrap();
        let loaded = get_page(&conn, &page.meta.id).unwrap().unwrap();
        assert_eq!(loaded.meta.title, "Catatan");
        assert_eq!(loaded.meta.icon, "📝");
        assert_eq!(loaded.meta.cover, "cover.png");
        assert!(loaded.meta.locked);
        assert!(loaded.meta.favorite);
        assert_eq!(loaded.blocks.len(), 2);
        assert_eq!(loaded.blocks[0].kind, "h1");
        assert_eq!(loaded.blocks[0].content, "Judul <b>tebal</b>");
        assert!(loaded.blocks[1].checked);
        assert_eq!(loaded.blocks[1].depth, 2);
        assert!(get_page(&conn, "tidak-ada").unwrap().is_none());
    }

    #[test]
    fn trash_restore_and_cascade_delete() {
        let conn = mem();
        let root = create_page(&conn, None).unwrap();
        let child = create_page(&conn, Some(&root.meta.id)).unwrap();
        let grandchild = create_page(&conn, Some(&child.meta.id)).unwrap();

        trash_page(&conn, &root.meta.id).unwrap();
        assert!(get_page(&conn, &root.meta.id).unwrap().unwrap().meta.trashed);

        restore_page(&conn, &grandchild.meta.id).unwrap();
        let pages = list_pages(&conn).unwrap();
        for id in [&root.meta.id, &child.meta.id, &grandchild.meta.id] {
            let p = pages.iter().find(|p| &p.id == id).unwrap();
            assert!(!p.trashed);
        }

        delete_page(&conn, &root.meta.id).unwrap();
        let pages = list_pages(&conn).unwrap();
        assert!(pages
            .iter()
            .all(|p| p.id != root.meta.id && p.id != child.meta.id && p.id != grandchild.meta.id));
        let orphan_blocks: i64 = conn
            .query_row("SELECT COUNT(*) FROM blocks WHERE page_id = ?1", [&child.meta.id], |r| r.get(0))
            .unwrap();
        assert_eq!(orphan_blocks, 0);
    }

    #[test]
    fn sibling_positions_increment() {
        let conn = mem();
        let p1 = create_page(&conn, None).unwrap();
        seed_if_empty(&conn).unwrap();
        let before: i64 = conn
            .query_row("SELECT COUNT(*) FROM pages WHERE parent_id IS NULL", [], |r| r.get(0))
            .unwrap();
        let p2 = create_page(&conn, None).unwrap();
        let p3 = create_page(&conn, None).unwrap();
        assert!(p1.meta.position >= 1);
        assert!(p2.meta.position > before);
        assert!(p3.meta.position > p2.meta.position);
    }

    #[test]
    fn migrations_upgrade_v1_database_without_losing_data() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        conn.execute_batch(SCHEMA_V1).unwrap();
        conn.execute(
            "INSERT INTO pages (id, parent_id, title, icon, position, favorite, trashed, created_at, updated_at)
             VALUES ('p1', NULL, 'Lama', '📄', 1, 0, 0, 1, 1)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO blocks (id, page_id, type, content, checked, depth, ref_id, position)
             VALUES ('b1', 'p1', 'paragraph', 'Isi <b>lama</b>', 0, 0, NULL, 0)",
            [],
        )
        .unwrap();
        // user_version stays 0, as with databases created before migrations existed
        init(&conn).unwrap();
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, 6);
        let page = get_page(&conn, "p1").unwrap().unwrap();
        assert_eq!(page.meta.title, "Lama");
        assert_eq!(page.meta.cover, "");
        assert!(!page.meta.locked);
        assert_eq!(page.meta.kind, "doc");
        assert_eq!(page.meta.props, RowProps::default());
        assert_eq!(page.blocks[0].content, "Isi <b>lama</b>");
        assert_eq!(page.blocks[0].lang, "");
        let plain: String = conn
            .query_row("SELECT plain FROM blocks WHERE id = 'b1'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(plain, "");
        // saving recomputes plain text
        save_blocks(&conn, "p1", &page.blocks).unwrap();
        let plain: String = conn
            .query_row("SELECT plain FROM blocks WHERE page_id = 'p1'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(plain, "Isi lama");
    }

    #[test]
    fn move_page_reorders_and_reparents() {
        let conn = Connection::open_in_memory().unwrap();
        init(&conn).unwrap();
        let a = create_page(&conn, None).unwrap();
        let b = create_page(&conn, None).unwrap();
        let c = create_page(&conn, None).unwrap();
        let root = list_pages(&conn).unwrap().into_iter().find(|p| p.parent_id.is_none()).unwrap();

        // move c before root's first position (index 0)
        assert!(move_page(&conn, &c.meta.id, None, 0).unwrap());
        let roots: Vec<String> = list_pages(&conn).unwrap().into_iter().filter(|p| p.parent_id.is_none()).map(|p| p.id).collect();
        assert_eq!(roots[0], c.meta.id);

        // move a into root as its last child
        assert!(move_page(&conn, &a.meta.id, Some(&root.id), 99).unwrap());
        let a_meta = list_pages(&conn).unwrap().into_iter().find(|p| p.id == a.meta.id).unwrap();
        assert_eq!(a_meta.parent_id.as_deref(), Some(root.id.as_str()));
        let children: Vec<String> = list_pages(&conn).unwrap().into_iter().filter(|p| p.parent_id.as_deref() == Some(root.id.as_str())).map(|p| p.id).collect();
        assert_eq!(children.last().map(String::as_str), Some(a.meta.id.as_str()));

        // cycles rejected; reordering among roots is allowed
        assert!(!move_page(&conn, &root.id, Some(&a.meta.id), 0).unwrap());
        assert!(move_page(&conn, &root.id, None, 0).unwrap());
        assert!(!move_page(&conn, &b.meta.id, Some(&b.meta.id), 0).unwrap());
        assert!(!move_page(&conn, "missing", None, 0).unwrap());
    }

    #[test]
    fn search_finds_titles_and_block_text_and_skips_trashed() {
        let conn = Connection::open_in_memory().unwrap();
        init(&conn).unwrap();
        let page = create_page(&conn, None).unwrap();
        save_blocks(
            &conn,
            &page.meta.id,
            &[
                blk("paragraph", "Belajar <b>fotosintesis</b> itu menyenangkan"),
                blk("code", "fn hitung() {}"),
            ],
        )
        .unwrap();
        rename_page(&conn, &page.meta.id, "Biologi").unwrap();
        let hits = search_pages(&conn, "fotosintesis").unwrap();
        assert_eq!(hits.len(), 1);
        assert!(!hits[0].in_title);
        assert!(hits[0].snippet.contains("fotosintesis"));
        let hits = search_pages(&conn, "biologi").unwrap();
        assert!(hits.iter().any(|h| h.in_title && h.page.id == page.meta.id));
        let hits = search_pages(&conn, "hitung").unwrap();
        assert!(hits.iter().any(|h| h.page.id == page.meta.id));

        trash_page(&conn, &page.meta.id).unwrap();
        assert!(search_pages(&conn, "fotosintesis").unwrap().is_empty());
        assert!(search_pages(&conn, "   ").unwrap().is_empty());
    }

    #[test]
    fn versions_snapshot_and_restore() {
        let conn = Connection::open_in_memory().unwrap();
        init(&conn).unwrap();
        let page = create_page(&conn, None).unwrap();
        // first save creates the initial snapshot of the empty page
        save_blocks(&conn, &page.meta.id, &[blk("paragraph", "Versi satu")]).unwrap();
        assert_eq!(list_versions(&conn, &page.meta.id).unwrap().len(), 1);
        // second save within the interval does not add another snapshot
        save_blocks(&conn, &page.meta.id, &[blk("paragraph", "Versi dua")]).unwrap();
        assert_eq!(list_versions(&conn, &page.meta.id).unwrap().len(), 1);
        // forced snapshot captures "Versi dua"
        assert!(snapshot_page(&conn, &page.meta.id).unwrap());
        let versions = list_versions(&conn, &page.meta.id).unwrap();
        assert_eq!(versions.len(), 2);
        let latest = &versions[0];
        assert_eq!(latest.block_count, 1);
        let restored = restore_version(&conn, &latest.id).unwrap().unwrap();
        assert_eq!(restored.blocks[0].content, "Versi dua");
        // restoring created a snapshot of the previous state; total grows by one
        assert_eq!(list_versions(&conn, &page.meta.id).unwrap().len(), 3);
        assert!(restore_version(&conn, "missing").unwrap().is_none());

        // deleting the page cascades to versions
        delete_page(&conn, &page.meta.id).unwrap();
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM page_versions WHERE page_id = ?1", [&page.meta.id], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 0);
    }

    #[test]
    fn database_rows_and_props() {
        let conn = mem();
        let db = create_database_page(&conn).unwrap();
        assert_eq!(db.meta.kind, "db");
        assert!(db.meta.parent_id.is_none());

        let row = create_row(&conn, &db.meta.id).unwrap().unwrap();
        assert_eq!(row.meta.parent_id.as_deref(), Some(db.meta.id.as_str()));
        assert_eq!(row.meta.kind, "doc");
        assert_eq!(
            row.meta.props,
            RowProps {
                status: "belum".into(),
                priority: "sedang".into(),
                note: String::new(),
                due_date: String::new(),
                custom: HashMap::new(),
            }
        );

        let mut custom = HashMap::new();
        custom.insert("Estimasi jam".into(), "6".into());
        custom.insert("Level".into(), "Dasar".into());
        let next = RowProps {
            status: "jalan".into(),
            priority: "tinggi".into(),
            note: "Bab 1".into(),
            due_date: "2026-12-30".into(),
            custom,
        };
        assert!(set_row_props(&conn, &row.meta.id, &next).unwrap());
        assert!(set_db_columns(&conn, &db.meta.id, &["Estimasi jam".into(), "Level".into()]).unwrap());
        let listed = list_pages(&conn).unwrap();
        let listed_row = listed.iter().find(|p| p.id == row.meta.id).unwrap();
        assert_eq!(listed_row.props, next);
        let listed_db = listed.iter().find(|p| p.id == db.meta.id).unwrap();
        assert_eq!(listed_db.kind, "db");
        assert_eq!(
            listed_db.props.custom.get("__columns__").map(String::as_str),
            Some(r#"["Estimasi jam","Level"]"#)
        );

        // only database pages accept rows
        let doc = create_page(&conn, None).unwrap();
        assert!(create_row(&conn, &doc.meta.id).unwrap().is_none());
        assert!(create_row(&conn, "missing").unwrap().is_none());
        assert!(!set_row_props(&conn, "missing", &next).unwrap());

        // deleting the database removes its rows
        delete_page(&conn, &db.meta.id).unwrap();
        assert!(get_page(&conn, &row.meta.id).unwrap().is_none());
    }

    #[test]
    fn migrations_upgrade_v2_database_without_losing_data() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        conn.execute_batch(SCHEMA_V1).unwrap();
        conn.execute_batch(SCHEMA_V2).unwrap();
        conn.pragma_update(None, "user_version", 2).unwrap();
        conn.execute(
            "INSERT INTO pages (id, parent_id, title, icon, position, favorite, trashed, created_at, updated_at, cover, locked)
             VALUES ('p1', NULL, 'V2', '📄', 1, 0, 0, 1, 1, '', 0)",
            [],
        )
        .unwrap();
        init(&conn).unwrap();
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, 6);
        let page = get_page(&conn, "p1").unwrap().unwrap();
        assert_eq!(page.meta.title, "V2");
        assert_eq!(page.meta.kind, "doc");
        assert_eq!(page.meta.props, RowProps::default());
        let db = create_database_page(&conn).unwrap();
        assert!(create_row(&conn, &db.meta.id).unwrap().is_some());
    }

    #[test]
    fn html_to_text_helpers() {
        assert_eq!(html_to_text("Halo <b>dunia</b><br>baris &amp; lagi &lt;3"), "Halo dunia\nbaris & lagi <3");
        assert_eq!(html_to_text("<a href=\"https://x.id\">tautan</a> &nbsp; ok"), "tautan   ok");
        let table = blk("table", r#"{"rows":[["Nama","Nilai"],["Ani","90"]]}"#);
        assert_eq!(plain_for_block(&table), "Nama | Nilai\nAni | 90");
        let file = blk("file", r#"{"name":"laporan.pdf","stored":"x__laporan.pdf"}"#);
        assert_eq!(plain_for_block(&file), "laporan.pdf");
    }

    #[test]
    fn continuity_models_relations_and_auto_links() {
        let conn = mem();
        let types = list_relation_types(&conn).unwrap();
        assert!(types.iter().any(|t| t.category == "pembelajaran"));
        assert!(types.iter().any(|t| t.category == "project"));

        // Custom continuity model without restrictions
        let custom = upsert_relation_type(
            &conn,
            None,
            "API Webhook",
            "kustom",
            "both",
            "dashed",
            "#10b981",
        )
        .unwrap();
        assert_eq!(custom.name, "API Webhook");
        assert_eq!(custom.direction, "both");
        assert_eq!(custom.line_style, "dashed");

        let updated_type = upsert_relation_type(
            &conn,
            Some(&custom.id),
            "REST / Webhook",
            "project",
            "forward",
            "solid",
            "#0ea5e9",
        )
        .unwrap();
        assert_eq!(updated_type.id, custom.id);
        assert_eq!(updated_type.name, "REST / Webhook");

        let p1 = create_page(&conn, None).unwrap();
        let p2 = create_page(&conn, None).unwrap();
        rename_page(&conn, &p1.meta.id, "Auth Service").unwrap();
        rename_page(&conn, &p2.meta.id, "User Dashboard").unwrap();

        // Mention link in block HTML -> auto-detected backlink
        save_blocks(
            &conn,
            &p2.meta.id,
            &[blk(
                "paragraph",
                &format!("Butuh <a href=\"page://{}\" data-page=\"{}\">Auth</a>", p1.meta.id, p1.meta.id),
            )],
        )
        .unwrap();

        let rel = create_relation(
            &conn,
            "map-anything",
            &p1.meta.id,
            "page",
            &p2.meta.id,
            "page",
            &custom.id,
            "JWT Token",
            "forward",
        )
        .unwrap()
        .unwrap();
        // Page-to-page relations automatically elevate to global scope
        assert_eq!(rel.scope_id, GLOBAL_SCOPE);
        // Self-loop rejected
        assert!(create_relation(&conn, GLOBAL_SCOPE, &p1.meta.id, "page", &p1.meta.id, "page", "", "", "").unwrap().is_none());

        let flipped = update_relation(&conn, &rel.id, &custom.id, "Membutuhkan JWT", "both", true)
            .unwrap()
            .unwrap();
        assert_eq!(flipped.source_id, p2.meta.id);
        assert_eq!(flipped.target_id, p1.meta.id);
        assert_eq!(flipped.label, "Membutuhkan JWT");
        assert_eq!(flipped.direction, "both");

        let p1_rels = list_page_relations(&conn, &p1.meta.id).unwrap();
        assert_eq!(p1_rels.relations.len(), 1);
        assert!(p1_rels
            .auto_links
            .iter()
            .any(|l| l.source_id == p2.meta.id && l.target_id == p1.meta.id && l.kind == "mention"));

        // Deleting a page removes its relations cleanly
        delete_page(&conn, &p2.meta.id).unwrap();
        assert!(list_page_relations(&conn, &p1.meta.id).unwrap().relations.is_empty());
        assert!(delete_relation_type(&conn, &custom.id).unwrap());
    }

    #[test]
    fn map_pages_cards_placements_and_promotion() {
        let conn = mem();
        let map_page = create_map_page(&conn, None).unwrap();
        assert_eq!(map_page.meta.kind, "map");
        assert_eq!(map_page.meta.icon, "🗺️");

        let feature_page = create_page(&conn, None).unwrap();
        rename_page(&conn, &feature_page.meta.id, "Database Core").unwrap();

        save_map_placements(
            &conn,
            &map_page.meta.id,
            &[MapPlacement {
                scope_id: map_page.meta.id.clone(),
                node_id: feature_page.meta.id.clone(),
                x: 120.0,
                y: 240.0,
                pinned: true,
            }],
        )
        .unwrap();

        let card = create_map_card(
            &conn,
            &map_page.meta.id,
            "Fitur Notifikasi",
            "🔔",
            "Push & email",
            "jalan",
            "#4f46e5",
            360.0,
            240.0,
        )
        .unwrap();
        let card_rel = create_relation(
            &conn,
            &map_page.meta.id,
            &card.id,
            "card",
            &feature_page.meta.id,
            "page",
            "proj-depends",
            "",
            "forward",
        )
        .unwrap()
        .unwrap();
        assert_eq!(card_rel.scope_id, map_page.meta.id);

        let snap = get_graph_snapshot(&conn, &map_page.meta.id).unwrap();
        assert_eq!(snap.config.mode, "canvas");
        assert_eq!(snap.placements.len(), 1);
        assert_eq!(snap.cards.len(), 1);
        assert!(snap.relations.iter().any(|r| r.id == card_rel.id));

        // Promote the free-form card into a real Notion page and verify placement + relation transfer!
        let promoted = promote_map_card(&conn, &card.id, None).unwrap().unwrap();
        assert_eq!(promoted.meta.title, "Fitur Notifikasi");
        assert_eq!(promoted.meta.icon, "🔔");
        assert!(promoted.blocks[0].content.contains("Push &amp; email"));

        let snap_after = get_graph_snapshot(&conn, &map_page.meta.id).unwrap();
        assert!(snap_after.cards.is_empty());
        let placed = snap_after
            .placements
            .iter()
            .find(|p| p.node_id == promoted.meta.id)
            .unwrap();
        assert_eq!((placed.x, placed.y), (360.0, 240.0));
        let transferred_rel = snap_after
            .relations
            .iter()
            .find(|r| r.id == card_rel.id)
            .unwrap();
        assert_eq!(transferred_rel.source_id, promoted.meta.id);
        assert_eq!(transferred_rel.source_kind, "page");
        assert_eq!(transferred_rel.scope_id, GLOBAL_SCOPE);
    }

    #[test]
    fn sidebar_sections_create_rename_assign_and_delete() {
        let conn = mem();
        let secs = list_sections(&conn).unwrap();
        assert_eq!(secs.len(), 1);
        assert_eq!(secs[0].name, "Pribadi");
        // Cannot delete the last remaining section
        assert!(!delete_section(&conn, &secs[0].id).unwrap());

        let proj = create_section(&conn, "Project 2026").unwrap();
        assert_eq!(proj.name, "Project 2026");
        assert!(rename_section(&conn, &proj.id, "Project Aktif").unwrap());
        assert!(set_section_collapsed(&conn, &proj.id, true).unwrap());

        let page = create_page(&conn, None).unwrap();
        assert!(set_page_section(&conn, &page.meta.id, &proj.id).unwrap());
        let loaded = get_page(&conn, &page.meta.id).unwrap().unwrap();
        assert_eq!(loaded.meta.section_id, proj.id);

        // Deleting section moves its pages safely back to the remaining section
        assert!(delete_section(&conn, &proj.id).unwrap());
        let after = get_page(&conn, &page.meta.id).unwrap().unwrap();
        assert_eq!(after.meta.section_id, secs[0].id);
        assert_eq!(list_sections(&conn).unwrap().len(), 1);
    }

    #[test]
    fn page_comments_add_resolve_and_delete() {
        let conn = mem();
        let page = create_page(&conn, None).unwrap();
        assert!(list_comments(&conn, &page.meta.id).unwrap().is_empty());

        let c1 = add_comment(&conn, &page.meta.id, "Alex", "Cek lagi bagian ini").unwrap().unwrap();
        assert_eq!(c1.author, "Alex");
        assert!(!c1.resolved);

        assert!(set_comment_resolved(&conn, &c1.id, true).unwrap());
        let list = list_comments(&conn, &page.meta.id).unwrap();
        assert_eq!(list.len(), 1);
        assert!(list[0].resolved);

        assert!(delete_comment(&conn, &c1.id).unwrap());
        assert!(list_comments(&conn, &page.meta.id).unwrap().is_empty());
    }

    #[test]
    fn sync_bundle_roundtrip_and_last_write_wins() {
        let src = mem();
        let page = create_page(&src, None).unwrap();
        rename_page(&src, &page.meta.id, "Catatan Laptop").unwrap();
        let b1 = Block {
            id: "blk-1".into(),
            kind: "paragraph".into(),
            content: "Isi dari laptop".into(),
            checked: false,
            depth: 0,
            ref_id: None,
            lang: String::new(),
            collapsed: false,
            meta: String::new(),
        };
        save_blocks(&src, &page.meta.id, &[b1]).unwrap();
        let bundle = export_sync_bundle(&src).unwrap();
        assert!(bundle.pages.iter().any(|p| p.id == page.meta.id));

        // Import into fresh Android-like database replaces seeded pages cleanly
        let mut dst = mem();
        let stats = import_sync_bundle(&mut dst, bundle.clone(), false).unwrap();
        assert!(stats.pages_merged >= 1);
        let loaded = get_page(&dst, &page.meta.id).unwrap().unwrap();
        assert_eq!(loaded.meta.title, "Catatan Laptop");
        assert_eq!(loaded.blocks.len(), 1);
        assert_eq!(loaded.blocks[0].content, "Isi dari laptop");

        // Newer local edit on dst is NOT overwritten by older bundle
        rename_page(&dst, &page.meta.id, "Catatan Lebih Baru di HP").unwrap();
        // Force dst updated_at strictly greater than bundle
        dst.execute("UPDATE pages SET updated_at = updated_at + 5000 WHERE id = ?1", [&page.meta.id]).unwrap();
        let _ = import_sync_bundle(&mut dst, bundle, false).unwrap();
        let still_new = get_page(&dst, &page.meta.id).unwrap().unwrap();
        assert_eq!(still_new.meta.title, "Catatan Lebih Baru di HP");
    }
}
