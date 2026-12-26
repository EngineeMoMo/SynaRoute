use super::{checked_path, children, scan, valid_id, Entry, Kind, Roots};
use rusqlite::{Connection, OpenFlags, TransactionBehavior};
use serde_json::{json, Value};
use std::{collections::HashSet, fs, path::{Path, PathBuf}};

struct Change { root: PathBuf, path: PathBuf, replacement: Option<Vec<u8>> }
struct Saved { path: PathBuf, existed: bool, directory: bool }

pub(super) fn ensure_stopped(client: &str) -> Result<(), String> {
    if !matches!(client, "claude" | "grok") { return Err("Unsupported session client".into()); }
    #[cfg(windows)]
    let output = crate::proc::hidden("tasklist").args(["/FO", "CSV", "/NH"]).as_std_mut().output();
    #[cfg(not(windows))]
    let output = crate::proc::environment::Environment::now().command("ps").args(["-A", "-o", "comm="]).as_std_mut().output();
    let output = output.map_err(|error| format!("无法检查客户端进程 / Cannot inspect client processes: {error}"))?;
    if !output.status.success() { return Err("进程检查失败，未删除 / Process inspection failed; nothing deleted".into()); }
    if String::from_utf8_lossy(&output.stdout).lines().any(|line| {
        let image = line.trim().trim_start_matches('"').split('"').next().unwrap_or_default();
        let name = image.rsplit(['/', '\\']).next().unwrap_or(image).to_ascii_lowercase();
        name == client || name == format!("{client}.exe") || name.starts_with(&format!("{client} "))
            || name.starts_with(&format!("{client}-"))
    }) {
        return Err(format!("请先完全退出 {client}（含桌面端和 CLI）/ Quit {client}, including Desktop and CLI, before deleting"));
    }
    Ok(())
}

fn resolved(root: &Path, path: &Path) -> Result<PathBuf, String> {
    match fs::symlink_metadata(path) {
        Ok(_) => checked_path(root, path),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            let parent = path.parent().ok_or("Missing parent")?;
            Ok(checked_path(root, parent)?.join(path.file_name().ok_or("Missing file name")?))
        }
        Err(error) => Err(error.to_string()),
    }
}

fn add(changes: &mut Vec<Change>, root: &Path, path: &Path, replacement: Option<Vec<u8>>) -> Result<(), String> {
    let path = resolved(root, path)?;
    if let Some(change) = changes.iter_mut().find(|change| change.path == path) {
        change.replacement = replacement;
    } else { changes.push(Change { root: root.to_path_buf(), path, replacement }); }
    Ok(())
}

fn update_index(changes: &mut Vec<Change>, root: &Path, path: &Path, id: &str, desktop: bool) -> Result<(), String> {
    if !path.try_exists().map_err(|error| error.to_string())? { return Ok(()); }
    let canonical = checked_path(root, path)?;
    let bytes = if let Some(change) = changes.iter().find(|change| change.path == canonical) {
        change.replacement.clone().ok_or("Index already scheduled for removal")?
    } else { fs::read(&canonical).map_err(|error| error.to_string())? };
    let mut value: Value = serde_json::from_slice(&bytes).map_err(|error| format!("{}: {error}", path.display()))?;
    let field = if desktop { "archived" } else { "entries" };
    let Some(entries) = value[field].as_array_mut() else { return Err(format!("无法识别索引，未删除 / Unrecognized index: {}", path.display())); };
    let before = entries.len();
    entries.retain(|entry| if desktop { entry.as_str() != Some(id) } else { entry["sessionId"].as_str() != Some(id) });
    if entries.len() != before {
        add(changes, root, path, Some(serde_json::to_vec(&value).map_err(|error| error.to_string())?))?;
    }
    Ok(())
}

fn transcript(changes: &mut Vec<Change>, root: &Path, path: &Path, id: &str) -> Result<(), String> {
    update_index(changes, root, &path.with_file_name("sessions-index.json"), id, false)?;
    add(changes, root, path, None)?;
    let companion = path.with_file_name(id);
    if companion.try_exists().map_err(|error| error.to_string())? { add(changes, root, &companion, None)?; }
    Ok(())
}

fn plan(roots: &Roots, entry: &Entry, entries: &[Entry]) -> Result<Vec<Change>, String> {
    if !valid_id(&entry.row.id) { return Err("Invalid session id".into()); }
    let mut changes = Vec::new();
    let path = Path::new(&entry.row.path);
    if entry.kind == Kind::Claude {
        transcript(&mut changes, &entry.root, path, &entry.row.id)?;
    } else if entry.kind == Kind::Desktop {
        let shared: HashSet<_> = entries.iter().filter(|other| other.row.key != entry.row.key)
            .flat_map(|other| other.cli_ids.iter()).collect();
        let tombstone = path.with_file_name(format!("deleted_{}", &entry.row.id[6..]));
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|error| error.to_string())?;
        add(&mut changes, &entry.root, &tombstone, Some(now.as_millis().to_string().into_bytes()))?;
        update_index(&mut changes, &entry.root, &path.with_file_name("archived-sessions.idx"), &entry.row.id, true)?;
        add(&mut changes, &entry.root, path, None)?;
        let mut warnings = Vec::new();
        let projects = children(&roots.claude, &roots.claude.join("projects"), &mut warnings);
        if !warnings.is_empty() { return Err(warnings.join("\n")); }
        for id in entry.cli_ids.iter().collect::<HashSet<_>>() {
            if shared.contains(id) { continue; }
            let candidates: Vec<_> = projects.iter().filter(|project| project.is_dir())
                .map(|project| project.join(format!("{id}.jsonl"))).filter(|path| path.exists()).collect();
            if candidates.len() > 1 { return Err(format!("同一会话有多个副本，未删除 / Multiple transcript copies: {id}")); }
            if let Some(path) = candidates.first() { transcript(&mut changes, &roots.claude, path, id)?; }
        }
    } else {
        let mut warnings = Vec::new();
        let folders = children(&roots.grok, &roots.grok.join("sessions"), &mut warnings);
        if !warnings.is_empty() { return Err(warnings.join("\n")); }
        let candidates: Vec<_> = folders.into_iter().filter(|path| path.is_dir())
            .map(|path| path.join(&entry.row.id)).filter(|path| path.exists()).collect();
        if candidates.len() > 1 { return Err("同一 Grok 会话有多个目录，未删除 / Multiple Grok session directories".into()); }
        if let Some(path) = candidates.first() { add(&mut changes, &roots.grok, path, None)?; }
    }
    Ok(changes)
}

fn copy_tree(root: &Path, source: &Path, destination: &Path) -> Result<(), String> {
    checked_path(root, source)?;
    if source.is_dir() {
        fs::create_dir(destination).map_err(|error| error.to_string())?;
        for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            copy_tree(root, &entry.path(), &destination.join(entry.file_name()))?;
        }
    } else {
        fs::copy(source, destination).map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn backup(changes: &[Change], directory: &Path, entry: &Entry) -> Result<Vec<Saved>, String> {
    let mut saved = Vec::new();
    let mut manifest = Vec::new();
    for (index, change) in changes.iter().enumerate() {
        let path = directory.join(format!("item-{index}"));
        let existed = change.path.try_exists().map_err(|error| error.to_string())?;
        let directory = change.path.is_dir();
        if existed { copy_tree(&change.root, &change.path, &path)?; }
        manifest.push(json!({"original": change.path, "backup": path, "existed": existed, "directory": directory}));
        saved.push(Saved { path, existed, directory });
    }
    let manifest = json!({"session": entry.row, "files": manifest, "databaseBackup": if entry.kind == Kind::Grok { Some("database.sqlite") } else { None }});
    fs::write(directory.join("manifest.json"), serde_json::to_vec_pretty(&manifest).map_err(|error| error.to_string())?)
        .map_err(|error| error.to_string())?;
    Ok(saved)
}

fn remove(root: &Path, path: &Path) -> Result<(), String> {
    let checked = checked_path(root, path)?;
    if checked.is_dir() { fs::remove_dir_all(&checked) } else { fs::remove_file(&checked) }.map_err(|error| error.to_string())
}

fn rollback(changes: &[Change], saved: &[Saved], count: usize, backup_root: &Path) -> Vec<String> {
    let mut errors = Vec::new();
    for (change, saved) in changes.iter().zip(saved).take(count).rev() {
        let result = (|| {
            if change.path.try_exists().map_err(|error| error.to_string())? { remove(&change.root, &change.path)?; }
            if saved.existed {
                if saved.directory { copy_tree(backup_root, &saved.path, &change.path)?; }
                else { crate::secret::atomic_write(&change.path, &fs::read(&saved.path).map_err(|error| error.to_string())?).map_err(|error| error.to_string())?; }
            }
            Ok::<_, String>(())
        })();
        if let Err(error) = result { errors.push(format!("{}: {error}", change.path.display())); }
    }
    errors
}

fn apply(changes: &[Change], saved: &[Saved], directory: &Path, finish: impl FnOnce() -> Result<(), String>) -> Result<(), String> {
    let mut touched = 0;
    let result = (|| {
        for change in changes {
            let path = resolved(&change.root, &change.path)?;
            touched += 1;
            if let Some(bytes) = &change.replacement {
                crate::secret::atomic_write(&path, bytes).map_err(|error| error.to_string())?;
            } else { remove(&change.root, &path)?; }
        }
        finish()
    })();
    if let Err(error) = result {
        let failures = rollback(changes, saved, touched, directory);
        return Err(format!("{error}; 回滚失败 / Rollback failures: {}; 备份 / Backup: {}", failures.len(), directory.display()));
    }
    Ok(())
}

pub(super) fn delete(roots: &Roots, data: &Path, client: &str, key: &str) -> Result<String, String> {
    let base = data.join("backups/client-sessions");
    fs::create_dir_all(&base).map_err(|error| error.to_string())?;
    checked_path(data, &base)?;
    let lock_path = base.join("maintenance.lock");
    if fs::symlink_metadata(&lock_path).is_ok() { checked_path(data, &lock_path)?; }
    let lock = fs::OpenOptions::new().create(true).truncate(false).read(true).write(true).open(lock_path).map_err(|error| error.to_string())?;
    lock.try_lock().map_err(|error| format!("会话维护正忙 / Session maintenance is busy: {error}"))?;
    let (entries, warnings) = scan(roots, client)?;
    if !warnings.is_empty() { return Err(format!("部分会话无法读取，未删除 / Incomplete session scan; nothing deleted: {}", warnings.join("\n"))); }
    let entry = entries.iter().find(|entry| entry.row.key == key).ok_or("会话已变化，请刷新 / Session changed; refresh the list")?;
    let changes = plan(roots, entry, &entries)?;
    let directory = base.join(uuid::Uuid::new_v4().to_string());
    fs::create_dir(&directory).map_err(|error| error.to_string())?;
    let saved = backup(&changes, &directory, entry)?;
    if entry.kind == Kind::Grok {
        let path = checked_path(&entry.root, Path::new(&entry.row.path))?;
        let mut connection = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_WRITE).map_err(|error| error.to_string())?;
        connection.busy_timeout(std::time::Duration::from_secs(3)).map_err(|error| error.to_string())?;
        let mut database_backup = Connection::open(directory.join("database.sqlite")).map_err(|error| error.to_string())?;
        rusqlite::backup::Backup::new(&connection, &mut database_backup).map_err(|error| error.to_string())?
            .run_to_completion(128, std::time::Duration::from_millis(10), None).map_err(|error| error.to_string())?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|error| error.to_string())?;
        let removed = transaction.execute("DELETE FROM session_docs WHERE session_id = ?1", [&entry.row.id]).map_err(|error| error.to_string())?;
        if removed != 1 { return Err("会话索引已变化，未删除文件 / Session index changed; files retained".into()); }
        apply(&changes, &saved, &directory, || transaction.commit().map_err(|error| error.to_string()))?;
    } else { apply(&changes, &saved, &directory, || Ok(()))?; }
    Ok(directory.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_final_commit_restores_all_files_and_removes_new_tombstones() {
        let directory = tempfile::tempdir().unwrap();
        let root = directory.path().join("client");
        let backup_dir = directory.path().join("backup");
        fs::create_dir_all(root.join("project/companion")).unwrap();
        fs::create_dir(&backup_dir).unwrap();
        let original = root.join("project/session.jsonl");
        let companion = root.join("project/companion");
        let tombstone = root.join("project/deleted_session");
        fs::write(&original, "original history").unwrap();
        fs::write(companion.join("child.jsonl"), "child history").unwrap();
        let entry = super::super::row(Kind::Claude, &root, &original, "session", Some("session"));
        let mut changes = Vec::new();
        add(&mut changes, &root, &tombstone, Some(b"deleted".to_vec())).unwrap();
        add(&mut changes, &root, &original, None).unwrap();
        add(&mut changes, &root, &companion, None).unwrap();
        let saved = backup(&changes, &backup_dir, &entry).unwrap();
        assert!(apply(&changes, &saved, &backup_dir, || Err("injected commit failure".into())).is_err());
        assert_eq!(fs::read_to_string(original).unwrap(), "original history");
        assert_eq!(fs::read_to_string(companion.join("child.jsonl")).unwrap(), "child history");
        assert!(!tombstone.exists());
    }
}
