mod crypto;
mod db;
mod graph_engine;
mod markdown_engine;
mod search;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use db::{
    Block, GraphSnapshot, MapCard, MapConfig, MapPlacement, Page, PageComment, PageMeta,
    PageRelations, Relation, RelationType, SearchHit, SidebarSection, VersionMeta,
};
use rusqlite::backup::Backup;
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

struct AppState {
    db: Mutex<Connection>,
}

type CmdResult<T> = Result<T, String>;

fn db_err(e: rusqlite::Error) -> String {
    e.to_string()
}

fn lock<'a>(state: &'a State<'_, AppState>) -> CmdResult<std::sync::MutexGuard<'a, Connection>> {
    state
        .db
        .lock()
        .map_err(|_| "basis data sedang tidak dapat diakses".to_string())
}

// ------------------------------------------------------------------ pages

#[tauri::command]
fn list_pages(state: State<AppState>) -> CmdResult<Vec<PageMeta>> {
    let conn = lock(&state)?;
    db::list_pages(&conn).map_err(db_err)
}

#[tauri::command]
fn get_page(state: State<AppState>, id: String) -> CmdResult<Option<Page>> {
    let conn = lock(&state)?;
    db::get_page(&conn, &id).map_err(db_err)
}

#[tauri::command]
fn create_page(state: State<AppState>, parent_id: Option<String>) -> CmdResult<Page> {
    let conn = lock(&state)?;
    db::create_page(&conn, parent_id.as_deref()).map_err(db_err)
}

#[tauri::command]
fn rename_page(state: State<AppState>, id: String, title: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::rename_page(&conn, &id, &title).map_err(db_err)
}

#[tauri::command]
fn set_page_icon(state: State<AppState>, id: String, icon: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::set_page_icon(&conn, &id, &icon).map_err(db_err)
}

#[tauri::command]
fn set_page_cover(state: State<AppState>, id: String, cover: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::set_page_cover(&conn, &id, &cover).map_err(db_err)
}

#[tauri::command]
fn set_page_favorite(state: State<AppState>, id: String, favorite: bool) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::set_page_favorite(&conn, &id, favorite).map_err(db_err)
}

#[tauri::command]
fn set_page_locked(state: State<AppState>, id: String, locked: bool) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::set_page_locked(&conn, &id, locked).map_err(db_err)
}

#[tauri::command]
fn trash_page(state: State<AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::trash_page(&conn, &id).map_err(db_err)
}

#[tauri::command]
fn restore_page(state: State<AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::restore_page(&conn, &id).map_err(db_err)
}

#[tauri::command]
fn delete_page(state: State<AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::delete_page(&conn, &id).map_err(db_err)
}

#[tauri::command]
fn move_page(
    state: State<AppState>,
    id: String,
    parent_id: Option<String>,
    index: i64,
) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::move_page(&conn, &id, parent_id.as_deref(), index).map_err(db_err)
}

#[tauri::command]
fn search_pages(state: State<AppState>, query: String) -> CmdResult<Vec<SearchHit>> {
    let conn = lock(&state)?;
    db::search_pages(&conn, &query).map_err(db_err)
}

// ------------------------------------------------------------------ database rows

fn clean_row_props(
    status: String,
    priority: String,
    note: String,
    due_date: Option<String>,
    custom: Option<HashMap<String, String>>,
) -> CmdResult<db::RowProps> {
    if !matches!(status.as_str(), "belum" | "jalan" | "tertunda" | "selesai") {
        return Err("status baris tidak valid".into());
    }
    if !matches!(priority.as_str(), "tinggi" | "sedang" | "rendah") {
        return Err("prioritas baris tidak valid".into());
    }
    let note: String = note.trim().chars().take(2000).collect();
    let due_date: String = due_date.unwrap_or_default().trim().chars().take(32).collect();
    let mut clean_custom = HashMap::new();
    if let Some(map) = custom {
        for (k, v) in map {
            let key: String = k.trim().chars().take(60).collect();
            if key.is_empty() || key.starts_with("__") {
                continue;
            }
            let val: String = v.trim().chars().take(500).collect();
            if !val.is_empty() {
                clean_custom.insert(key, val);
                if clean_custom.len() >= 40 {
                    break;
                }
            }
        }
    }
    Ok(db::RowProps {
        status,
        priority,
        note,
        due_date,
        custom: clean_custom,
    })
}

#[tauri::command]
fn create_database_page(state: State<AppState>) -> CmdResult<Page> {
    let conn = lock(&state)?;
    db::create_database_page(&conn).map_err(db_err)
}

#[tauri::command]
fn create_row(state: State<AppState>, db_id: String) -> CmdResult<Option<Page>> {
    let conn = lock(&state)?;
    db::create_row(&conn, &db_id).map_err(db_err)
}

#[tauri::command]
fn set_row_props(
    state: State<AppState>,
    id: String,
    status: String,
    priority: String,
    note: String,
    due_date: Option<String>,
    custom: Option<HashMap<String, String>>,
) -> CmdResult<bool> {
    let props = clean_row_props(status, priority, note, due_date, custom)?;
    let conn = lock(&state)?;
    db::set_row_props(&conn, &id, &props).map_err(db_err)
}

#[tauri::command]
fn set_db_columns(state: State<AppState>, db_id: String, columns: Vec<String>) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::set_db_columns(&conn, &db_id, &columns).map_err(db_err)
}

// ------------------------------------------------------------------ relations & visual mapping

#[tauri::command]
fn create_map_page(state: State<AppState>, parent_id: Option<String>) -> CmdResult<Page> {
    let conn = lock(&state)?;
    db::create_map_page(&conn, parent_id.as_deref()).map_err(db_err)
}

#[tauri::command]
fn get_graph_snapshot(state: State<AppState>, scope_id: String) -> CmdResult<GraphSnapshot> {
    let conn = lock(&state)?;
    db::get_graph_snapshot(&conn, &scope_id).map_err(db_err)
}

#[tauri::command]
fn list_page_relations(state: State<AppState>, page_id: String) -> CmdResult<PageRelations> {
    let conn = lock(&state)?;
    db::list_page_relations(&conn, &page_id).map_err(db_err)
}

#[tauri::command]
fn save_map_config(state: State<AppState>, config: MapConfig) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::save_map_config(&conn, &config).map_err(db_err)
}

#[tauri::command]
fn upsert_relation_type(
    state: State<AppState>,
    id: Option<String>,
    name: String,
    category: String,
    direction: String,
    line_style: String,
    color: String,
) -> CmdResult<RelationType> {
    let conn = lock(&state)?;
    db::upsert_relation_type(
        &conn,
        id.as_deref(),
        &name,
        &category,
        &direction,
        &line_style,
        &color,
    )
    .map_err(db_err)
}

#[tauri::command]
fn delete_relation_type(state: State<AppState>, id: String) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::delete_relation_type(&conn, &id).map_err(db_err)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn create_relation(
    state: State<AppState>,
    scope_id: String,
    source_id: String,
    source_kind: String,
    target_id: String,
    target_kind: String,
    type_id: String,
    label: String,
    direction: String,
) -> CmdResult<Option<Relation>> {
    let conn = lock(&state)?;
    db::create_relation(
        &conn,
        &scope_id,
        &source_id,
        &source_kind,
        &target_id,
        &target_kind,
        &type_id,
        &label,
        &direction,
    )
    .map_err(db_err)
}

#[tauri::command]
fn update_relation(
    state: State<AppState>,
    id: String,
    type_id: String,
    label: String,
    direction: String,
    flip: bool,
) -> CmdResult<Option<Relation>> {
    let conn = lock(&state)?;
    db::update_relation(&conn, &id, &type_id, &label, &direction, flip).map_err(db_err)
}

#[tauri::command]
fn delete_relation(state: State<AppState>, id: String) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::delete_relation(&conn, &id).map_err(db_err)
}

#[tauri::command]
fn save_map_placements(
    state: State<AppState>,
    scope_id: String,
    items: Vec<MapPlacement>,
) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::save_map_placements(&conn, &scope_id, &items).map_err(db_err)
}

#[tauri::command]
fn remove_map_placement(
    state: State<AppState>,
    scope_id: String,
    node_id: String,
) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::remove_map_placement(&conn, &scope_id, &node_id).map_err(db_err)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn create_map_card(
    state: State<AppState>,
    scope_id: String,
    title: String,
    icon: String,
    note: String,
    status: String,
    color: String,
    x: f64,
    y: f64,
) -> CmdResult<MapCard> {
    let conn = lock(&state)?;
    db::create_map_card(&conn, &scope_id, &title, &icon, &note, &status, &color, x, y)
        .map_err(db_err)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn update_map_card(
    state: State<AppState>,
    id: String,
    title: String,
    icon: String,
    note: String,
    status: String,
    color: String,
    x: f64,
    y: f64,
) -> CmdResult<Option<MapCard>> {
    let conn = lock(&state)?;
    db::update_map_card(&conn, &id, &title, &icon, &note, &status, &color, x, y).map_err(db_err)
}

#[tauri::command]
fn delete_map_card(state: State<AppState>, id: String) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::delete_map_card(&conn, &id).map_err(db_err)
}

#[tauri::command]
fn promote_map_card(
    state: State<AppState>,
    card_id: String,
    parent_id: Option<String>,
) -> CmdResult<Option<Page>> {
    let conn = lock(&state)?;
    db::promote_map_card(&conn, &card_id, parent_id.as_deref()).map_err(db_err)
}

// ------------------------------------------------------------------ sidebar sections

#[tauri::command]
fn list_comments(state: State<AppState>, page_id: String) -> CmdResult<Vec<PageComment>> {
    let conn = lock(&state)?;
    db::list_comments(&conn, &page_id).map_err(db_err)
}

#[tauri::command]
fn add_comment(
    state: State<AppState>,
    page_id: String,
    author: String,
    body: String,
) -> CmdResult<Option<PageComment>> {
    let conn = lock(&state)?;
    db::add_comment(&conn, &page_id, &author, &body).map_err(db_err)
}

#[tauri::command]
fn set_comment_resolved(
    state: State<AppState>,
    id: String,
    resolved: bool,
) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::set_comment_resolved(&conn, &id, resolved).map_err(db_err)
}

#[tauri::command]
fn delete_comment(state: State<AppState>, id: String) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::delete_comment(&conn, &id).map_err(db_err)
}

#[tauri::command]
fn list_sections(state: State<AppState>) -> CmdResult<Vec<SidebarSection>> {
    let conn = lock(&state)?;
    db::list_sections(&conn).map_err(db_err)
}

#[tauri::command]
fn create_section(state: State<AppState>, name: String) -> CmdResult<SidebarSection> {
    let conn = lock(&state)?;
    db::create_section(&conn, &name).map_err(db_err)
}

#[tauri::command]
fn rename_section(state: State<AppState>, id: String, name: String) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::rename_section(&conn, &id, &name).map_err(db_err)
}

#[tauri::command]
fn set_section_collapsed(state: State<AppState>, id: String, collapsed: bool) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::set_section_collapsed(&conn, &id, collapsed).map_err(db_err)
}

#[tauri::command]
fn delete_section(state: State<AppState>, id: String) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::delete_section(&conn, &id).map_err(db_err)
}

#[tauri::command]
fn set_page_section(state: State<AppState>, id: String, section_id: String) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::set_page_section(&conn, &id, &section_id).map_err(db_err)
}

// ------------------------------------------------------------------ blocks & versions

#[tauri::command]
fn save_blocks(state: State<AppState>, page_id: String, blocks: Vec<Block>) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::save_blocks(&conn, &page_id, &blocks).map_err(db_err)
}

#[tauri::command]
fn list_versions(state: State<AppState>, page_id: String) -> CmdResult<Vec<VersionMeta>> {
    let conn = lock(&state)?;
    db::list_versions(&conn, &page_id).map_err(db_err)
}

#[tauri::command]
fn snapshot_page(state: State<AppState>, page_id: String) -> CmdResult<bool> {
    let conn = lock(&state)?;
    db::snapshot_page(&conn, &page_id).map_err(db_err)
}

#[tauri::command]
fn restore_version(state: State<AppState>, version_id: String) -> CmdResult<Option<Page>> {
    let conn = lock(&state)?;
    db::restore_version(&conn, &version_id).map_err(db_err)
}

// ------------------------------------------------------------------ files & media

fn app_subdir(app: &AppHandle, sub: &str) -> CmdResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(sub);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn is_safe_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 220
        && !name.contains("..")
        && !name.contains('/')
        && !name.contains('\\')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ' '))
}

fn decode_base64(data: &str) -> CmdResult<Vec<u8>> {
    let payload = data.rsplit(',').next().unwrap_or("");
    STANDARD
        .decode(payload.trim())
        .map_err(|_| "data berkas tidak valid".to_string())
}

#[tauri::command]
fn save_image(app: AppHandle, data: String, ext: String) -> CmdResult<String> {
    let ext = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp") {
        return Err("format gambar tidak didukung".into());
    }
    let bytes = decode_base64(&data)?;
    if bytes.is_empty() {
        return Err("gambar kosong".into());
    }
    if bytes.len() > 15 * 1024 * 1024 {
        return Err("ukuran gambar terlalu besar (maks 15 MB)".into());
    }
    let name = format!("{}.{}", Uuid::new_v4(), ext);
    let dir = app_subdir(&app, "images")?;
    std::fs::write(dir.join(&name), &bytes).map_err(|e| e.to_string())?;
    Ok(name)
}

#[tauri::command]
fn import_image(app: AppHandle, src_path: String) -> CmdResult<String> {
    let src = Path::new(&src_path);
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp") {
        return Err("format gambar tidak didukung".into());
    }
    let meta = std::fs::metadata(src).map_err(|_| "berkas gambar tidak ditemukan".to_string())?;
    if meta.len() > 15 * 1024 * 1024 {
        return Err("ukuran gambar terlalu besar (maks 15 MB)".into());
    }
    let name = format!("{}.{}", Uuid::new_v4(), ext);
    let dir = app_subdir(&app, "images")?;
    std::fs::copy(src, dir.join(&name)).map_err(|e| e.to_string())?;
    Ok(name)
}

#[tauri::command]
fn image_abs_path(app: AppHandle, name: String) -> CmdResult<String> {
    if !is_safe_name(&name) {
        return Err("nama gambar tidak valid".into());
    }
    let dir = app_subdir(&app, "images")?;
    let path = dir.join(&name);
    if !path.exists() {
        return Err("gambar tidak ditemukan".into());
    }
    Ok(path.to_string_lossy().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SavedFile {
    stored: String,
    name: String,
    size: i64,
}

#[tauri::command]
fn save_attachment(app: AppHandle, data: String, filename: String) -> CmdResult<SavedFile> {
    let bytes = decode_base64(&data)?;
    if bytes.is_empty() {
        return Err("berkas kosong".into());
    }
    if bytes.len() > 50 * 1024 * 1024 {
        return Err("ukuran berkas terlalu besar (maks 50 MB)".into());
    }
    let base = filename
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("file")
        .trim();
    let mut clean: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ' ') {
                c
            } else {
                '_'
            }
        })
        .take(100)
        .collect();
    if clean.is_empty() || clean.chars().all(|c| c == '.') {
        clean = "file".into();
    }
    let stored = format!("{}__{}", Uuid::new_v4(), clean);
    let dir = app_subdir(&app, "files")?;
    std::fs::write(dir.join(&stored), &bytes).map_err(|e| e.to_string())?;
    Ok(SavedFile {
        stored,
        name: clean,
        size: bytes.len() as i64,
    })
}

#[tauri::command]
fn import_attachment(app: AppHandle, src_path: String) -> CmdResult<SavedFile> {
    let src = Path::new(&src_path);
    let meta = std::fs::metadata(src).map_err(|_| "berkas tidak ditemukan".to_string())?;
    if meta.len() > 50 * 1024 * 1024 {
        return Err("ukuran berkas terlalu besar (maks 50 MB)".into());
    }
    let bytes = std::fs::read(src).map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("berkas kosong".into());
    }
    let filename = src
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_string();
    let clean: String = filename
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ' ') {
                c
            } else {
                '_'
            }
        })
        .take(100)
        .collect();
    let clean = if clean.is_empty() || clean.chars().all(|c| c == '.') {
        "file".to_string()
    } else {
        clean
    };
    let stored = format!("{}__{}", Uuid::new_v4(), clean);
    let dir = app_subdir(&app, "files")?;
    std::fs::write(dir.join(&stored), &bytes).map_err(|e| e.to_string())?;
    Ok(SavedFile {
        stored,
        name: clean,
        size: bytes.len() as i64,
    })
}

#[tauri::command]
fn open_attachment(app: AppHandle, stored: String) -> CmdResult<()> {
    if !is_safe_name(&stored) {
        return Err("nama berkas tidak valid".into());
    }
    let dir = app_subdir(&app, "files")?;
    let path = dir.join(&stored);
    if !path.exists() {
        return Err("berkas lampiran tidak ditemukan".into());
    }
    app.opener()
        .open_path(path.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> CmdResult<()> {
    let target = Path::new(&path);
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    std::fs::write(target, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> CmdResult<String> {
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.len() > 5 * 1024 * 1024 {
        return Err("berkas terlalu besar (maks 5 MB)".into());
    }
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

// ------------------------------------------------------------------ backup & restore

fn backup_to(src: &Connection, dest: &Path) -> CmdResult<()> {
    if dest.exists() {
        std::fs::remove_file(dest).map_err(|e| e.to_string())?;
    }
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    let mut dst = Connection::open(dest).map_err(|e| e.to_string())?;
    let backup = Backup::new(src, &mut dst).map_err(|e| e.to_string())?;
    backup
        .run_to_completion(5, Duration::from_millis(20), None)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn backup_database(state: State<AppState>, dest_path: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    backup_to(&conn, Path::new(&dest_path))
}

#[tauri::command]
fn restore_database(app: AppHandle, state: State<AppState>, src_path: String) -> CmdResult<()> {
    let src_path = PathBuf::from(&src_path);
    if !src_path.exists() {
        return Err("berkas cadangan tidak ditemukan".into());
    }
    let src = Connection::open_with_flags(&src_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|_| "berkas cadangan tidak dapat dibuka".to_string())?;
    let count: i64 = src
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('pages', 'blocks')",
            [],
            |r| r.get(0),
        )
        .map_err(|_| "berkas bukan basis data SQLite yang valid".to_string())?;
    if count < 2 {
        return Err("berkas bukan cadangan Ennoia yang valid".into());
    }

    let mut conn = lock(&state)?;
    let app_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    // Keep a safety copy of the current data before overwriting it.
    backup_to(&conn, &app_dir.join("ennoia-sebelum-pulih.db"))?;

    let backup = Backup::new(&src, &mut *conn).map_err(|e| e.to_string())?;
    backup
        .run_to_completion(5, Duration::from_millis(20), None)
        .map_err(|e| e.to_string())?;
    drop(backup);
    db::init(&conn).map_err(db_err)?;
    Ok(())
}

#[tauri::command]
fn export_sync_bundle(state: State<'_, AppState>) -> Result<db::SyncBundle, String> {
    let conn = lock(&state)?;
    db::export_sync_bundle(&conn).map_err(db_err)
}

#[tauri::command]
fn import_sync_bundle(
    state: State<'_, AppState>,
    bundle: db::SyncBundle,
    force_overwrite: Option<bool>,
) -> Result<db::SyncImportStats, String> {
    let mut conn = lock(&state)?;
    db::import_sync_bundle(&mut conn, bundle, force_overwrite.unwrap_or(false)).map_err(db_err)
}

// ------------------------------------------------------------------ Rust Native Compute Engines (Markdown, Graph, Crypto)

#[tauri::command]
fn parse_markdown_blocks(markdown: String) -> Vec<Block> {
    markdown_engine::parse_markdown_to_blocks(&markdown)
}

#[tauri::command]
fn render_page_markdown(state: State<'_, AppState>, page_id: String) -> CmdResult<Option<String>> {
    let conn = lock(&state)?;
    markdown_engine::render_page_markdown(&conn, &page_id).map_err(db_err)
}

#[tauri::command]
fn render_page_standalone_html(
    state: State<'_, AppState>,
    page_id: String,
) -> CmdResult<Option<String>> {
    let conn = lock(&state)?;
    markdown_engine::render_page_standalone_html(&conn, &page_id).map_err(db_err)
}

#[tauri::command]
fn export_workspace_vault(
    state: State<'_, AppState>,
    dest_dir: String,
) -> CmdResult<markdown_engine::VaultExportStats> {
    let conn = lock(&state)?;
    markdown_engine::export_workspace_vault(&conn, Path::new(&dest_dir))
}

#[tauri::command]
fn compute_graph_force_layout(
    nodes: Vec<graph_engine::LayoutNodeInput>,
    edges: Vec<graph_engine::LayoutEdgeInput>,
    iterations: Option<usize>,
) -> graph_engine::GraphLayoutResult {
    graph_engine::compute_force_layout(&nodes, &edges, iterations.unwrap_or(140))
}

#[tauri::command]
fn compute_graph_flow_layout(
    keys: Vec<String>,
    edges: Vec<graph_engine::LayoutEdgeInput>,
    kind: String,
) -> graph_engine::GraphLayoutResult {
    graph_engine::compute_flow_layout(&keys, &edges, &kind)
}

#[tauri::command]
fn encrypt_e2ee_payload(plaintext: String, passphrase: String) -> CmdResult<String> {
    crypto::seal_compact(&plaintext, &passphrase)
}

#[tauri::command]
fn decrypt_e2ee_payload(token: String, passphrase: String) -> CmdResult<String> {
    crypto::open_compact(&token, &passphrase)
}

#[tauri::command]
fn export_encrypted_backup(
    state: State<'_, AppState>,
    dest_path: String,
    passphrase: String,
) -> CmdResult<()> {
    let conn = lock(&state)?;
    let bundle = db::export_sync_bundle(&conn).map_err(db_err)?;
    let json = serde_json::to_string(&bundle).map_err(|e| e.to_string())?;
    let sealed = crypto::seal_compact(&json, &passphrase)?;
    write_text_file(dest_path, sealed)
}

#[tauri::command]
fn import_encrypted_backup(
    state: State<'_, AppState>,
    src_path: String,
    passphrase: String,
) -> CmdResult<db::SyncImportStats> {
    let token = std::fs::read_to_string(&src_path).map_err(|e| e.to_string())?;
    let json = crypto::open_compact(&token, &passphrase)?;
    let bundle: db::SyncBundle =
        serde_json::from_str(&json).map_err(|_| "isi cadangan terenkripsi tidak valid".to_string())?;
    let mut conn = lock(&state)?;
    db::import_sync_bundle(&mut conn, bundle, true).map_err(db_err)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let conn = Connection::open(dir.join("ennoia.db"))?;
            db::init(&conn)?;
            app.manage(AppState { db: Mutex::new(conn) });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_pages,
            get_page,
            create_page,
            rename_page,
            set_page_icon,
            set_page_cover,
            set_page_favorite,
            set_page_locked,
            trash_page,
            restore_page,
            delete_page,
            move_page,
            search_pages,
            create_database_page,
            create_row,
            set_row_props,
            set_db_columns,
            create_map_page,
            get_graph_snapshot,
            list_page_relations,
            save_map_config,
            upsert_relation_type,
            delete_relation_type,
            create_relation,
            update_relation,
            delete_relation,
            save_map_placements,
            remove_map_placement,
            create_map_card,
            update_map_card,
            delete_map_card,
            promote_map_card,
            list_sections,
            create_section,
            rename_section,
            set_section_collapsed,
            delete_section,
            set_page_section,
            list_comments,
            add_comment,
            set_comment_resolved,
            delete_comment,
            save_blocks,
            list_versions,
            snapshot_page,
            restore_version,
            save_image,
            import_image,
            image_abs_path,
            save_attachment,
            import_attachment,
            open_attachment,
            write_text_file,
            read_text_file,
            backup_database,
            restore_database,
            export_sync_bundle,
            import_sync_bundle,
            parse_markdown_blocks,
            render_page_markdown,
            render_page_standalone_html,
            export_workspace_vault,
            compute_graph_force_layout,
            compute_graph_flow_layout,
            encrypt_e2ee_payload,
            decrypt_e2ee_payload,
            export_encrypted_backup,
            import_encrypted_backup
        ])
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Ennoia");
}
