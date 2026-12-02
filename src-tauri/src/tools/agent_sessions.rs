use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{collections::HashSet, fs, io::{BufRead, BufReader, Read, Seek, SeekFrom}, path::{Path, PathBuf}};

#[path = "agent_session_delete.rs"]
mod deletion;
#[cfg(test)]
#[path = "agent_session_tests.rs"]
mod tests;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSession {
    pub key: String,
    pub client: String,
    pub surface: String,
    pub id: String,
    pub title: String,
    pub cwd: String,
    pub updated_at_ms: i64,
    pub archived: bool,
    pub path: String,
    pub resume_command: Option<String>,
}

#[derive(Default, Serialize)]
pub struct AgentSessionList {
    pub rows: Vec<AgentSession>,
    pub warnings: Vec<String>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind { Claude, Desktop, Grok }

#[derive(Clone)]
struct Entry {
    row: AgentSession,
    root: PathBuf,
    kind: Kind,
    cli_ids: Vec<String>,
    deleted: bool,
}

struct Roots {
    claude: PathBuf,
    grok: PathBuf,
    desktops: Vec<PathBuf>,
}

impl Roots {
    fn discover() -> Result<Self, String> {
        let home = dirs::home_dir().ok_or("无法定位用户目录 / User home is unavailable")?;
        let configured = |variable, fallback| std::env::var_os(variable)
            .filter(|value| !value.to_string_lossy().trim().is_empty()).map(PathBuf::from).unwrap_or(fallback);
        let mut bases = Vec::new();
        #[cfg(windows)]
        {
            bases.extend([dirs::data_local_dir(), dirs::config_dir()].into_iter().flatten());
            if let Some(local) = dirs::data_local_dir() {
                if let Ok(packages) = fs::read_dir(local.join("Packages")) {
                    for entry in packages.flatten() {
                        let name = entry.file_name().to_string_lossy().into_owned();
                        if name.starts_with("Claude_") || name.starts_with("AnthropicPBC.Claude_") {
                            bases.push(entry.path().join("LocalCache/Local"));
                            bases.push(entry.path().join("LocalCache/Roaming"));
                        }
                    }
                }
            }
        }
        #[cfg(target_os = "macos")]
        bases.push(home.join("Library/Application Support"));
        #[cfg(not(any(windows, target_os = "macos")))]
        bases.push(dirs::config_dir().unwrap_or_else(|| home.join(".config")));
        let mut desktops = Vec::new();
        for base in bases {
            for name in ["Claude", "Claude-3p"] {
                let directory = base.join(name).join("claude-code-sessions");
                if directory.is_dir() {
                    let directory = directory.canonicalize().map_err(|error| error.to_string())?;
                    if !desktops.contains(&directory) { desktops.push(directory); }
                }
            }
        }
        Ok(Self { claude: crate::client_dirs::claude(&home).map_err(|error| error.to_string())?,
            grok: configured("GROK_HOME", home.join(".grok")), desktops })
    }
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 128 && id.as_bytes()[0].is_ascii_alphanumeric()
        && id.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

pub(in crate::tools) fn checked_path(root: &Path, path: &Path) -> Result<PathBuf, String> {
    let root = root.canonicalize().map_err(|error| error.to_string())?;
    let canonical = path.canonicalize().map_err(|error| error.to_string())?;
    if canonical == root || !canonical.starts_with(&root) {
        return Err(format!("会话路径超出数据目录 / Session path escapes its root: {}", path.display()));
    }
    let mut parent = Some(path);
    while let Some(candidate) = parent {
        if candidate.canonicalize().ok().as_ref() == Some(&root) { break; }
        let metadata = fs::symlink_metadata(candidate).map_err(|error| error.to_string())?;
        #[cfg(windows)]
        let link = { use std::os::windows::fs::MetadataExt; metadata.file_attributes() & 0x400 != 0 };
        #[cfg(not(windows))]
        let link = metadata.file_type().is_symlink();
        if link { return Err(format!("不接受会话链接 / Linked session path is not allowed: {}", candidate.display())); }
        parent = candidate.parent();
    }
    Ok(canonical)
}

fn children(root: &Path, path: &Path, warnings: &mut Vec<String>) -> Vec<PathBuf> {
    match fs::read_dir(path) {
        Ok(entries) => entries.filter_map(|entry| match entry.map_err(|error| error.to_string())
            .and_then(|entry| checked_path(root, &entry.path())) {
                Ok(path) => Some(path),
                Err(error) => { warnings.push(error); None }
            }).collect(),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Vec::new(),
        Err(error) => { warnings.push(format!("{}: {error}", path.display())); Vec::new() }
    }
}

fn modified(path: &Path) -> i64 {
    fs::metadata(path).and_then(|metadata| metadata.modified()).ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis().min(i64::MAX as u128) as i64).unwrap_or_default()
}

fn timestamp(value: i64) -> i64 {
    match value.max(0) { micros if micros > 100_000_000_000_000 => micros / 1000,
        millis if millis > 100_000_000_000 => millis, seconds => seconds * 1000 }
}

fn compact(text: &str) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut short = text.chars().take(160).collect::<String>();
    if text.chars().count() > 160 { short.push('…'); }
    short
}

fn row(kind: Kind, root: &Path, path: &Path, id: &str, resume: Option<&str>) -> Entry {
    let client = if kind == Kind::Grok { "grok" } else { "claude" };
    let surface = if kind == Kind::Desktop { "desktop" } else { "cli" };
    let key = format!("{:x}", Sha256::digest(format!("{client}\0{surface}\0{}\0{id}", path.display()).as_bytes()));
    Entry { root: root.to_path_buf(), kind, cli_ids: Vec::new(), deleted: false, row: AgentSession {
        key, client: client.into(), surface: surface.into(), id: id.into(), title: id.into(), cwd: String::new(),
        updated_at_ms: modified(path), archived: false, path: path.display().to_string(),
        resume_command: resume.filter(|id| valid_id(id)).map(|id| format!("{client} --resume {id}")),
    } }
}

fn read_claude(root: &Path, path: &Path) -> Result<Option<Entry>, String> {
    let id = path.file_stem().and_then(|name| name.to_str()).unwrap_or_default();
    if !valid_id(id) || id.starts_with("agent-") { return Ok(None); }
    let mut file = fs::File::open(path).map_err(|error| error.to_string())?;
    let mut entry = row(Kind::Claude, root, path, id, Some(id));
    let mut prompt = String::new();
    let mut title = String::new();
    let mut sidechain = false;
    let mut parsed = false;
    let mut consume = |mut reader: BufReader<std::io::Take<&mut fs::File>>| -> Result<(), String> {
        let mut line = Vec::new();
        loop {
            line.clear();
            if reader.read_until(b'\n', &mut line).map_err(|error| error.to_string())? == 0 { break; }
            let Ok(value) = serde_json::from_slice::<Value>(&line) else { continue };
            parsed = true;
            sidechain |= value["isSidechain"].as_bool() == Some(true);
            if entry.row.cwd.is_empty() { entry.row.cwd = value["cwd"].as_str().unwrap_or_default().into(); }
            match value["type"].as_str() {
                Some("custom-title") => if let Some(text) = value["customTitle"].as_str().filter(|text| !text.trim().is_empty()) { title = text.into(); },
                Some("summary") if title.is_empty() => title = value["summary"].as_str().unwrap_or_default().into(),
                Some("user") if prompt.is_empty() => {
                    let content = &value["message"]["content"];
                    prompt = content.as_str().map(str::to_owned).unwrap_or_else(|| content.as_array()
                        .into_iter().flatten().filter(|block| block["type"] == "text")
                        .filter_map(|block| block["text"].as_str()).collect::<Vec<_>>().join(" "));
                    if prompt.trim_start().starts_with('<') { prompt.clear(); }
                },
                _ => {}
            }
        }
        Ok(())
    };
    consume(BufReader::new((&mut file).take(256 * 1024)))?;
    let size = file.metadata().map_err(|error| error.to_string())?.len();
    if size > 256 * 1024 {
        file.seek(SeekFrom::End(-65536)).map_err(|error| error.to_string())?;
        consume(BufReader::new((&mut file).take(65536)))?;
    }
    if !parsed { return Err(format!("无法识别会话格式 / Unrecognized session format: {}", path.display())); }
    if sidechain { return Ok(None); }
    let label = if title.is_empty() { prompt } else { title };
    if !label.trim().is_empty() { entry.row.title = compact(&label); }
    Ok(Some(entry))
}

fn read_desktop(root: &Path, path: &Path) -> Result<Option<Entry>, String> {
    let id = path.file_stem().and_then(|name| name.to_str()).unwrap_or_default();
    if !id.starts_with("local_") || id.len() <= 6 || !valid_id(id) { return Ok(None); }
    let deleted = path.with_file_name(format!("deleted_{}", &id[6..])).try_exists().map_err(|error| error.to_string())?;
    if fs::metadata(path).map_err(|error| error.to_string())?.len() > 10 * 1024 * 1024 {
        return Err(format!("Desktop 会话记录过大 / Desktop record is too large: {}", path.display()));
    }
    let value: Value = serde_json::from_slice(&fs::read(path).map_err(|error| error.to_string())?)
        .map_err(|error| format!("{}: {error}", path.display()))?;
    let cli_ids: Vec<String> = [value["cliSessionId"].as_str(), value["unarchivedCliSessionId"].as_str()]
        .into_iter().flatten().chain(value["priorCliSessionIds"].as_array().into_iter().flatten().filter_map(Value::as_str))
        .filter(|id| valid_id(id)).map(str::to_owned).collect();
    let mut entry = row(Kind::Desktop, root, path, id, cli_ids.first().map(String::as_str));
    entry.deleted = deleted;
    entry.row.title = compact(value["title"].as_str().filter(|text| !text.trim().is_empty()).unwrap_or(id));
    entry.row.cwd = value["cwd"].as_str().unwrap_or_default().into();
    entry.row.archived = value["isArchived"].as_bool() == Some(true);
    entry.row.updated_at_ms = ["lastActivityAt", "createdAt"].into_iter()
        .find_map(|key| value[key].as_i64().map(timestamp)).unwrap_or(entry.row.updated_at_ms);
    entry.cli_ids = cli_ids;
    Ok(Some(entry))
}

fn scan_claude(roots: &Roots, warnings: &mut Vec<String>) -> Vec<Entry> {
    let mut entries = Vec::new();
    for root in &roots.desktops {
        for account in children(root, root, warnings).into_iter().filter(|path| path.is_dir()) {
            for organization in children(root, &account, warnings).into_iter().filter(|path| path.is_dir()) {
                for path in children(root, &organization, warnings).into_iter().filter(|path| path.is_file() && path.extension().is_some_and(|extension| extension == "json")) {
                    match read_desktop(root, &path) { Ok(Some(entry)) => entries.push(entry), Ok(None) => {}, Err(error) => warnings.push(error) }
                }
            }
        }
    }
    let owned: HashSet<_> = entries.iter().flat_map(|entry| entry.cli_ids.iter().cloned()).collect();
    for project in children(&roots.claude, &roots.claude.join("projects"), warnings).into_iter().filter(|path| path.is_dir()) {
        for path in children(&roots.claude, &project, warnings).into_iter().filter(|path| path.is_file() && path.extension().is_some_and(|extension| extension == "jsonl")) {
            if path.file_stem().and_then(|name| name.to_str()).is_some_and(|id| owned.contains(id)) { continue; }
            match read_claude(&roots.claude, &path) { Ok(Some(entry)) => entries.push(entry), Ok(None) => {}, Err(error) => warnings.push(error) }
        }
    }
    entries.retain(|entry| !entry.deleted);
    entries
}

fn scan_grok(roots: &Roots) -> Result<Vec<Entry>, String> {
    let path = roots.grok.join("sessions/session_search.sqlite");
    if !path.try_exists().map_err(|error| error.to_string())? { return Ok(Vec::new()); }
    let path = checked_path(&roots.grok, &path)?;
    let connection = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|error| error.to_string())?;
    connection.busy_timeout(std::time::Duration::from_millis(1500)).map_err(|error| error.to_string())?;
    let mut query = connection.prepare("SELECT session_id, COALESCE(cwd, ''), COALESCE(updated_at, 0), COALESCE(title, '') FROM session_docs ORDER BY updated_at DESC")
        .map_err(|error| error.to_string())?;
    let entries = query.query_map([], |record| {
        let id: String = record.get(0)?;
        let mut entry = row(Kind::Grok, &roots.grok, &path, &id, Some(&id));
        entry.row.cwd = record.get(1)?;
        entry.row.updated_at_ms = timestamp(record.get(2)?);
        let title: String = record.get(3)?;
        if !title.trim().is_empty() { entry.row.title = compact(&title); }
        Ok(entry)
    }).map_err(|error| error.to_string())?;
    entries.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

fn scan(roots: &Roots, client: &str) -> Result<(Vec<Entry>, Vec<String>), String> {
    let mut warnings = Vec::new();
    let mut entries = match client {
        "claude" => scan_claude(roots, &mut warnings),
        "grok" => scan_grok(roots)?,
        _ => return Err("不支持的会话客户端 / Unsupported session client".into()),
    };
    entries.sort_by(|left, right| right.row.updated_at_ms.cmp(&left.row.updated_at_ms).then_with(|| left.row.key.cmp(&right.row.key)));
    Ok((entries, warnings))
}

#[tauri::command]
pub async fn list_agent_sessions(client: String) -> Result<AgentSessionList, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (entries, warnings) = scan(&Roots::discover()?, &client)?;
        Ok(AgentSessionList { rows: entries.into_iter().map(|entry| entry.row).collect(), warnings })
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn delete_agent_session(client: String, key: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        deletion::ensure_stopped(&client)?;
        let data = crate::store::data_dir::app_data_dir().map_err(|error| error.to_string())?;
        deletion::delete(&Roots::discover()?, &data, &client, &key)
    }).await.map_err(|error| error.to_string())?
}
