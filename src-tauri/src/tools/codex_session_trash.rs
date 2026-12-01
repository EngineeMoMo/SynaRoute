use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, path::{Path, PathBuf}};

#[path = "codex_session_trash_db.rs"] mod database;
#[path = "codex_session_trash_sidebar.rs"] mod sidebar;
#[cfg(test)]
#[path = "codex_session_trash_tests.rs"] mod tests;

#[derive(Serialize, Deserialize)]
struct Manifest { home: PathBuf, id: String, relative: String, native: bool, digest: String, index: Vec<String>, sidebar: sidebar::Sidebar, databases: Vec<database::Database> }

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Deleted { undo_token: String, backup_dir: String }

fn safe(root: &Path, path: &Path) -> Result<PathBuf, String> {
    if path.try_exists().map_err(|error| error.to_string())? {
        return crate::tools::agent_sessions::checked_path(root, path);
    }
    let parent = path.parent().ok_or("Missing session parent")?;
    if parent != root { crate::tools::agent_sessions::checked_path(root, parent)?; }
    Ok(path.to_path_buf())
}

fn original(path: &Path) -> Result<Option<Vec<u8>>, String> {
    match fs::read(path) { Ok(bytes) => Ok(Some(bytes)), Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None), Err(error) => Err(error.to_string()) }
}

fn write(path: &Path, bytes: &[u8]) -> Result<(), String> { crate::secret::atomic_write(path, bytes).map_err(|error| error.to_string()) }
fn digest(bytes: &[u8]) -> String { format!("{:x}", Sha256::digest(bytes)) }
fn line_id(line: &str) -> Option<String> {
    serde_json::from_str::<serde_json::Value>(line).ok()?.get("id")?.as_str().map(str::to_owned)
}

fn index_content(before: Option<&[u8]>, id: &str, restored: Option<&[String]>) -> Result<Vec<u8>, String> {
    let text = std::str::from_utf8(before.unwrap_or_default()).map_err(|error| error.to_string())?;
    let existing: Vec<_> = text.lines().filter(|line| line_id(line).as_deref() == Some(id)).map(str::to_owned).collect();
    if let Some(restored) = restored {
        if !existing.is_empty() && existing != restored { return Err("Session title index changed; nothing overwritten".into()); }
    }
    let mut lines: Vec<_> = text.lines().filter(|line| line_id(line).as_deref() != Some(id)).map(str::to_owned).collect();
    if let Some(restored) = restored { lines.extend_from_slice(restored); }
    let ending = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let mut result = lines.join(ending);
    if !result.is_empty() { result.push_str(ending); }
    Ok(result.into_bytes())
}

fn tombstones(before: Option<&[u8]>, id: &str, restore: bool) -> Result<Vec<u8>, String> {
    let mut ids: Vec<String> = before.map(serde_json::from_slice).transpose().map_err(|error| error.to_string())?.unwrap_or_default();
    ids.retain(|value| value != id);
    if !restore { ids.push(id.into()); }
    serde_json::to_vec_pretty(&ids).map_err(|error| error.to_string())
}

fn paths(home: &Path) -> Result<Vec<PathBuf>, String> {
    super::sqlite::session_db_paths_checked(home)?.iter().map(|path| {
        crate::tools::agent_sessions::checked_path(&super::sqlite::sqlite_root(home), path)
    }).collect()
}

fn rollback(files: &[(PathBuf, Option<Vec<u8>>)]) -> Vec<String> {
    let mut failures = Vec::new();
    for (path, bytes) in files.iter().rev() {
        let result = match bytes { Some(bytes) => write(path, bytes), None => match fs::remove_file(path) {
            Ok(()) => Ok(()), Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()), Err(error) => Err(error.to_string()),
        } };
        if let Err(error) = result { failures.push(format!("{}: {error}", path.display())); }
    }
    failures
}

fn change(home: &Path, directory: &Path, manifest: &Manifest, restore: bool) -> Result<(), String> {
    let databases = paths(home)?;
    if manifest.databases.iter().any(|database| !databases.contains(&database.path)) {
        return Err("会话数据库位置已变化，未操作 / Session database location changed".into());
    }
    if manifest.databases.len() != databases.len() { return Err("Session database set changed; refresh or recover from the backup manifest".into()); }
    let rollout = if manifest.native {
        if manifest.relative != format!("database:{}", manifest.id) { return Err("Invalid native session identity".into()); }
        None
    } else {
        let path = super::resolve_in_home(home, &manifest.relative).ok_or("Invalid rollout path")?;
        if !matches!(Path::new(&manifest.relative).components().next().map(|value| value.as_os_str().to_str()), Some(Some("sessions" | "archived_sessions"))) {
            return Err("Not a session history path".into());
        }
        if super::files::thread_id_from_filename(path.file_name().and_then(|value| value.to_str()).ok_or("Invalid filename")?).as_deref() != Some(&manifest.id) {
            return Err("Session backup identity does not match its path".into());
        }
        Some(safe(home, &path)?)
    };
    let index = safe(home, &home.join("session_index.jsonl"))?;
    let tombstone = safe(home, &home.join("tmp/provider-sync-tombstones.json"))?;
    let global = safe(home, &home.join(".codex-global-state.json"))?;
    let history = if manifest.native { Vec::new() } else { fs::read(safe(directory, &directory.join("rollout.jsonl"))?).map_err(|error| error.to_string())? };
    if digest(&history) != manifest.digest { return Err("会话备份校验失败 / Session backup checksum mismatch".into()); }
    let prior_history = rollout.as_ref().map(|path| original(path)).transpose()?.flatten();
    if prior_history.as_ref().is_some_and(|bytes| bytes != &history) || (!restore && rollout.is_some() && prior_history.is_none()) {
        return Err("会话文件已变化，未覆盖 / Session file changed; nothing overwritten".into());
    }
    let prior_index = original(&index)?;
    let prior_tombstone = original(&tombstone)?;
    let prior_global = original(&global)?;
    let next_index = index_content(prior_index.as_deref(), &manifest.id, restore.then_some(manifest.index.as_slice()))?;
    let next_tombstone = tombstones(prior_tombstone.as_deref(), &manifest.id, restore)?;
    let next_global = sidebar::update(prior_global.as_deref(), &manifest.id, &manifest.sidebar, restore)?;
    let batch = database::Batch::prepare(&manifest.databases, &manifest.id, restore)?;
    let mut files = vec![(index.clone(), prior_index), (tombstone.clone(), prior_tombstone), (global.clone(), prior_global)];
    if let Some(path) = &rollout { files.push((path.clone(), prior_history)); }
    let result = (|| {
        if restore { if let Some(path) = &rollout { write(path, &history)?; } }
        write(&index, &next_index)?;
        write(&tombstone, &next_tombstone)?;
        if let Some(bytes) = &next_global { write(&global, bytes)?; }
        if !restore { if let Some(path) = &rollout { fs::remove_file(path).map_err(|error| error.to_string())?; } }
        batch.commit()
    })();
    if let Err(error) = result {
        let failures = rollback(&files);
        return Err(format!("{error}; File rollback failures: {}; Backup: {}", failures.join("; "), directory.display()));
    }
    Ok(())
}

fn delete_at(home: &Path, data: &Path, relative: &str) -> Result<Deleted, String> {
    let home = home.canonicalize().map_err(|error| error.to_string())?;
    let list = super::ops::list_at(&home, &[]);
    if list.unreadable > 0 || list.path_rejected > 0 || list.stats.metadata_failures > 0 { return Err("会话扫描不完整，未删除 / Incomplete session scan; nothing deleted".into()); }
    let row = list.rows.iter().find(|row| row.rel_path == relative && !row.internal).ok_or("Session changed or cannot be deleted here; refresh")?;
    if list.rows.iter().filter(|other| other.thread_id == row.thread_id).count() != 1 { return Err("同一会话有多份历史，请先处理重复项 / Multiple histories share this session ID".into()); }
    let history = if row.database_only { Vec::new() } else {
        let path = safe(&home, &super::resolve_in_home(&home, relative).ok_or("Invalid session path")?)?;
        fs::read(&path).map_err(|error| error.to_string())?
    };
    let index = original(&safe(&home, &home.join("session_index.jsonl"))?)?;
    let index = std::str::from_utf8(index.as_deref().unwrap_or_default()).map_err(|error| error.to_string())?.lines()
        .filter(|line| line_id(line).as_deref() == Some(&row.thread_id)).map(str::to_owned).collect();
    let manifest = Manifest { home: home.clone(), id: row.thread_id.clone(), relative: relative.into(), native: row.database_only, digest: digest(&history), index,
        sidebar: sidebar::capture(original(&safe(&home, &home.join(".codex-global-state.json"))?)?.as_deref(), &row.thread_id)?,
        databases: database::capture(&paths(&home)?, &row.thread_id)? };
    let base = data.join("backups/codex-session-trash");
    fs::create_dir_all(&base).map_err(|error| error.to_string())?;
    crate::tools::agent_sessions::checked_path(data, &base)?;
    let token = uuid::Uuid::new_v4().to_string();
    let directory = base.join(&token);
    fs::create_dir(&directory).map_err(|error| error.to_string())?;
    if !row.database_only { write(&directory.join("rollout.jsonl"), &history)?; }
    write(&directory.join("manifest.json"), &serde_json::to_vec_pretty(&manifest).map_err(|error| error.to_string())?)?;
    change(&home, &directory, &manifest, false)?;
    Ok(Deleted { undo_token: token, backup_dir: directory.display().to_string() })
}

fn restore_at(home: &Path, data: &Path, token: &str) -> Result<(), String> {
    if uuid::Uuid::parse_str(token).is_err() || token.len() != 36 { return Err("Invalid undo token".into()); }
    let home = home.canonicalize().map_err(|error| error.to_string())?;
    let directory = crate::tools::agent_sessions::checked_path(data, &data.join("backups/codex-session-trash").join(token))?;
    let manifest_path = safe(&directory, &directory.join("manifest.json"))?;
    let manifest: Manifest = serde_json::from_slice(&fs::read(manifest_path).map_err(|error| error.to_string())?).map_err(|error| error.to_string())?;
    if manifest.home != home { return Err("CODEX_HOME 已变化，未恢复到其他目录 / CODEX_HOME changed".into()); }
    if manifest.index.iter().any(|line| line_id(line).as_deref() != Some(&manifest.id)) { return Err("Invalid session index backup".into()); }
    change(&home, &directory, &manifest, true)
}

#[tauri::command]
pub async fn delete_codex_session_with_undo(rel_path: String) -> Result<Deleted, String> {
    tauri::async_runtime::spawn_blocking(move || {
        super::guard::ensure_stopped()?;
        let home = super::super::codex_paths::codex_home().map_err(|error| error.to_string())?;
        let data = crate::store::data_dir::app_data_dir().map_err(|error| error.to_string())?;
        let _guard = super::guard::acquire(&home)?;
        delete_at(&home, &data, &rel_path)
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn undo_codex_session_delete(token: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        super::guard::ensure_stopped()?;
        let home = super::super::codex_paths::codex_home().map_err(|error| error.to_string())?;
        let data = crate::store::data_dir::app_data_dir().map_err(|error| error.to_string())?;
        let _guard = super::guard::acquire(&home)?;
        restore_at(&home, &data, &token)
    }).await.map_err(|error| error.to_string())?
}
