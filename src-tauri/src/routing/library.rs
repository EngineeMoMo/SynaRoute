use super::{config::{invalid, valid_text}, hash_bytes};
use crate::{error::AppResult, model::CategoryType, skills::files::check_ancestors};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, HashSet}, fs, io::{Read, Write}, path::{Path, PathBuf}};

const START: &str = "<!-- SynaRoute:start -->";
const END: &str = "<!-- SynaRoute:end -->";
const LIMIT: u64 = 2 * 1024 * 1024;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Kind { Instruction, Rule, Memory, Agent, Command, Hook }

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Entry {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires: Option<i64>,
    pub id: String,
    pub title: String,
    pub kind: Kind,
    pub markdown: String,
    pub project: Option<String>,
    pub clients: Vec<CategoryType>,
    pub archived: bool,
    pub pinned: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Server {
    #[serde(default)]
    pub limits: Limits,
    pub name: String,
    pub url: String,
    pub enabled: bool,
    pub clients: Vec<CategoryType>,
    pub tools: Vec<String>,
    pub project: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct Limits { pub seconds: u64, pub parallel: usize, pub confirm: bool }

impl Default for Limits {
    fn default() -> Self { Self { seconds: 60, parallel: 4, confirm: false } }
}

pub fn identifier(name: &str) -> bool {
    !name.is_empty() && name.len() <= 96 && name.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
}

impl Server {
    pub fn validate(&self) -> AppResult<()> {
        let transport = if self.url == "stdio" { self.clients.len() <= 1 } else {
            let url = url::Url::parse(&self.url).map_err(|_| invalid("MCP 地址格式不正确"))?;
            self.url.len() <= 512 && url.scheme() == "http" && url.host_str() == Some("127.0.0.1")
                && url.port().is_some_and(|port| port >= 1024) && url.password().is_none() && url.username().is_empty()
                && url.query().is_none() && url.fragment().is_none() && url.path().ends_with("/mcp")
        };
        if !identifier(&self.name) || !transport || !(1..=60).contains(&self.limits.seconds) || !(1..=8).contains(&self.limits.parallel)
            || self.tools.len() > 64 || self.tools.iter().any(|tool| !identifier(tool) || tool.starts_with("synaroute_"))
            || self.enabled && (self.tools.is_empty() || self.clients.is_empty()) {
            return Err(invalid("只允许本机 HTTP 或单客户端 stdio。启用前需选择客户端并填写允许的工具"));
        }
        Ok(())
    }
}

#[derive(Clone, Default, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Catalog {
    #[serde(default)]
    pub workspaces: Vec<Workspace>,
    pub revision: u64,
    pub active_project: Option<String>,
    pub entries: Vec<Entry>,
    pub servers: Vec<Server>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Workspace {
    pub path: String,
    pub scene: Option<String>,
    pub skills: Vec<String>,
    pub budget_cents: u64,
}

fn project_path(value: &str) -> AppResult<PathBuf> {
    let path = PathBuf::from(value);
    if !valid_text(value, 2048) || !path.is_absolute() || path.parent().is_none() || value.starts_with("\\\\")
        || path.components().any(|component| matches!(component, std::path::Component::ParentDir)) {
        return Err(invalid("请在本机选择有效的项目目录"));
    }
    #[cfg(windows)]
    if !matches!(path.components().next(), Some(std::path::Component::Prefix(prefix)) if matches!(prefix.kind(), std::path::Prefix::Disk(_))) {
        return Err(invalid("不支持网络或设备路径"));
    }
    Ok(path)
}

impl Catalog {
    pub(super) fn validate(&self) -> AppResult<()> {
        let mut paths = HashSet::new();
        if self.workspaces.len() > 64 { return Err(invalid("最多保存 64 个项目")); }
        for project in &self.workspaces {
            project_path(&project.path)?;
            if !paths.insert(&project.path) || project.skills.len() > 128 || project.skills.iter().any(|skill| !valid_text(skill, 256))
                || project.scene.as_ref().is_some_and(|id| !super::config::valid_id(id)) || project.budget_cents > 100_000_000 {
                return Err(invalid("工作空间配置无效"));
            }
        }
        if self.entries.len() > 256 || self.servers.len() > 24 { return Err(invalid("资源库数量超过限制")); }
        let mut ids = HashSet::new();
        for entry in &self.entries {
            if !identifier(&entry.id) || !ids.insert(&entry.id) || !valid_text(&entry.title, 128) || entry.expires.is_some_and(|time| !(0..=32_503_680_000_000).contains(&time))
                || entry.markdown.trim().is_empty() || entry.markdown.len() > 32_768 || entry.markdown.contains('\0')
                || [START, END].iter().any(|marker| entry.markdown.contains(marker) || entry.title.contains(marker))
                || entry.clients.is_empty() || entry.clients.iter().any(|item| !matches!(item, CategoryType::ClaudeCli | CategoryType::Codex)) {
                return Err(invalid("资源标题、内容、客户端或编号无效"));
            }
        }
        let mut names = HashSet::new();
        for server in &self.servers {
            server.validate()?;
            if !names.insert(&server.name) { return Err(invalid("MCP 服务名称重复")); }
        }
        for path in self.active_project.iter().chain(self.entries.iter().filter_map(|item| item.project.as_ref())).chain(self.servers.iter().filter_map(|item| item.project.as_ref())) {
            project_path(path)?;
        }
        Ok(())
    }

    fn block(&self, category: CategoryType, project: &str) -> String {
        let mut entries: Vec<_> = self.entries.iter().filter(|item| !item.archived && item.clients.contains(&category)
            && item.project.as_deref().is_none_or(|scope| scope == project) && item.kind != Kind::Hook).collect();
        if entries.is_empty() { return String::new(); }
        entries.sort_by_key(|item| !item.pinned);
        let mut text = format!("\n\n{START}\n");
        for item in entries {
            text.push_str(&format!("\n## {:?}: {}\n\n{}\n", item.kind, item.title, item.markdown.trim()));
        }
        text.push_str(&format!("\n{END}\n"));
        text
    }
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Data {
    catalog: Catalog,
    owned: BTreeMap<String, String>,
    pending: Option<Pending>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Pending { path: String, before: String, after: String, owner: Option<String> }

#[derive(Default)]
pub struct Library {
    path: Option<PathBuf>,
    data: Mutex<Data>,
    pub processes: crate::mcp::managed::Pool,
}

fn read(path: &Path) -> AppResult<String> {
    check_ancestors(path)?;
    if !path.try_exists()? { return Ok(String::new()); }
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_file() || metadata.len() > LIMIT { return Err(invalid("资源文件不是普通文件或超过 2 MiB")); }
    let mut content = String::new();
    fs::File::open(path)?.take(LIMIT + 1).read_to_string(&mut content)?;
    if content.len() > LIMIT as usize || content.contains('\0') { return Err(invalid("资源文件过大或不是文本")); }
    Ok(content)
}

fn replace_project_file(path: &Path, existed: bool, before: &str, after: &str) -> AppResult<()> {
    let parent = path.parent().ok_or_else(|| invalid("项目目录不可用"))?;
    check_ancestors(path)?;
    let mut temp = tempfile::NamedTempFile::new_in(parent)?;
    temp.write_all(after.as_bytes())?;
    if existed {
        let permissions = fs::symlink_metadata(path)?.permissions();
        if permissions.readonly() { return Err(invalid("项目指令文件只读，未修改")); }
        temp.as_file().set_permissions(permissions)?;
    }
    temp.as_file().sync_all()?;
    if path.try_exists()? != existed || read(path)? != before { return Err(invalid("目标已变化，写入已取消")); }
    if existed { temp.persist(path) } else { temp.persist_noclobber(path) }.map_err(|error| error.error)?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    path: String,
    before: String,
    after: String,
    token: String,
}

impl Library {
    pub fn project_tag(&self) -> Option<String> {
        self.data.lock().catalog.active_project.as_ref().map(|path| hash_bytes(path.as_bytes())[..16].to_owned())
    }

    pub fn server(&self, name: &str, revision: u64) -> AppResult<Server> {
        let data = self.data.lock();
        if self.path.is_none() || data.catalog.revision != revision {
            return Err(invalid("资源库已变化，请重新加载"));
        }
        data.catalog.servers.iter().find(|server| server.name == name &&
            (server.project.is_none() || server.project == data.catalog.active_project))
            .cloned().ok_or_else(|| invalid("请先选择服务所属项目并保存"))
    }

    pub fn install_process(&self, revision: u64, install: impl FnOnce()) -> AppResult<()> {
        let current = self.data.lock();
        if current.catalog.revision != revision { return Err(invalid("MCP 设置已变更，请重新选择程序")); }
        install();
        Ok(())
    }
    pub fn open(config: &Path) -> Self {
        let path = config.with_file_name("agent-library.json");
        let data = match read(&path) {
            Ok(raw) if raw.is_empty() && !path.exists() => Data::default(),
            Ok(raw) => {
                let Ok(data) = serde_json::from_str::<Data>(&raw) else { return Self::default(); };
                if data.catalog.validate().is_err() { return Self::default(); }
                data
            }
            Err(_) => return Self::default(),
        };
        Self { path: Some(path), data: Mutex::new(data), processes: Default::default() }
    }

    fn write(&self, data: &Data) -> AppResult<()> {
        let path = self.path.as_ref().ok_or_else(|| invalid("资源库读取失败，已保护原文件"))?;
        let encoded = serde_json::to_vec(data)?;
        if encoded.len() > LIMIT as usize { return Err(invalid("资源库总大小超过 2 MiB")); }
        check_ancestors(path)?;
        crate::secret::atomic_write(path, &encoded)
    }

    pub fn catalog(&self) -> AppResult<Catalog> {
        if self.path.is_none() { return Err(invalid("资源库读取失败，已保护原文件")); }
        Ok(self.data.lock().catalog.clone())
    }

    pub fn allowed(&self, category: CategoryType) -> Vec<Server> {
        let data = self.data.lock();
        data.catalog.servers.iter().filter(|server| server.enabled && server.clients.contains(&category)
            && (server.project.is_none() || server.project == data.catalog.active_project)).cloned().collect()
    }

    pub(crate) fn save(&self, catalog: Catalog) -> AppResult<Catalog> {
        self.save_with(catalog, || Ok(()))
    }

    pub(super) fn save_with(&self, mut catalog: Catalog, commit: impl FnOnce() -> AppResult<()>) -> AppResult<Catalog> {
        catalog.validate()?;
        let mut current = self.data.lock();
        if current.catalog.revision != catalog.revision { return Err(invalid("资源库已变化，请重新加载")); }
        catalog.revision = catalog.revision.checked_add(1).ok_or_else(|| invalid("资源库版本号无效"))?;
        let next = Data { catalog: catalog.clone(), ..current.clone() };
        self.write(&next)?;
        if let Err(error) = commit() {
            self.write(&current).map_err(|_| invalid("场景切换与项目回滚失败，请检查磁盘和当前项目"))?;
            return Err(error);
        }
        if current.catalog.active_project != catalog.active_project || current.catalog.servers != catalog.servers {
            self.processes.stop_all();
        }
        *current = next;
        Ok(catalog)
    }

    fn sync(&self, category: CategoryType, remove: bool, expected: Option<&str>) -> AppResult<Change> {
        let mut data = self.data.lock();
        let project = data.catalog.active_project.as_ref().ok_or_else(|| invalid("请先选择项目并保存"))?.clone();
        let root = project_path(&project)?;
        check_ancestors(&root)?;
        if !root.is_dir() { return Err(invalid("项目目录不可用")); }
        let file = match category {
            CategoryType::ClaudeCli => "CLAUDE.md", CategoryType::Codex => "AGENTS.md",
            _ => return Err(invalid("仅支持 Claude Code 和 Codex 项目指令")),
        };
        let target = root.join(file);
        let path = target.to_string_lossy().into_owned();
        let original = read(&target)?;
        let existed = target.try_exists()?;
        let digest = hash_bytes(original.as_bytes());
        if let Some(pending) = &data.pending {
            if pending.path != path { return Err(invalid(&format!("请先重新预览上次未完成的同步：{}", pending.path))); }
            let mut recovered = data.clone();
            if digest == pending.after { recovered.set_owner(&path, pending.owner.clone()); }
            else if digest != pending.before { return Err(invalid("同步中断后文件发生变化，请先检查项目指令")); }
            recovered.pending = None;
            self.write(&recovered)?;
            *data = recovered;
        }
        let (before, prefix, suffix) = if let Some(owned) = data.owned.get(&path) {
            let newline = if original.contains(&format!("\r\n\r\n{START}\r\n")) { "\r\n" } else { "\n" };
            let start = original.find(&format!("{newline}{newline}{START}{newline}"));
            let marker = format!("{newline}{END}{newline}");
            let end = original.find(&marker).map(|offset| offset + marker.len());
            let (Some(start), Some(end)) = (start, end) else { return Err(invalid("找不到原受管区域，未覆盖用户文件")); };
            if start >= end || original.matches(START).count() != 1 || original.matches(END).count() != 1 || hash_bytes(&original.as_bytes()[start..end]) != *owned {
                return Err(invalid("受管内容已手动修改，未覆盖用户文件"));
            }
            (&original[start..end], &original[..start], &original[end..])
        } else {
            if original.contains(START) || original.contains(END) { return Err(invalid("发现不属于本机的受管标记，已停止同步")); }
            ("", original.as_str(), "")
        };
        let mut after = if remove { String::new() } else { data.catalog.block(category, &project) };
        if original.contains("\r\n") { after = after.replace("\r\n", "\n").replace('\n', "\r\n"); }
        let updated = format!("{prefix}{after}{suffix}");
        if updated.len() > LIMIT as usize { return Err(invalid("项目指令文件过大")); }
        let next_digest = hash_bytes(updated.as_bytes());
        let token = hash_bytes(&serde_json::to_vec(&(&path, existed, &digest, &next_digest, data.catalog.revision, remove))?);
        if let Some(expected) = expected {
            if expected != token || read(&target)? != original { return Err(invalid("预览后资源或文件发生变化，请重新预览")); }
            if original != updated {
                let owner = (!after.is_empty()).then(|| hash_bytes(after.as_bytes()));
                let pending = Pending { path: path.clone(), before: digest, after: next_digest, owner: owner.clone() };
                let staged = Data { pending: Some(pending), ..data.clone() };
                self.write(&staged)?;
                if let Err(error) = replace_project_file(&target, existed, &original, &updated) {
                    if self.write(&data).is_err() { *data = staged; }
                    return Err(error);
                }
                *data = staged;
                let mut final_data = data.clone();
                final_data.set_owner(&path, owner);
                final_data.pending = None;
                self.write(&final_data)?;
                *data = final_data;
            }
        }
        Ok(Change { path, before: before.into(), after, token })
    }
}

impl Data {
    fn set_owner(&mut self, path: &str, owner: Option<String>) {
        if let Some(value) = owner { self.owned.insert(path.into(), value); }
        else { self.owned.remove(path); }
    }
}

#[tauri::command]
pub async fn agent_library(state: tauri::State<'_, crate::AppState>, catalog: Option<Catalog>) -> AppResult<Catalog> {
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let library = &store.routing_runtime.library;
        let _edit = store.routing_runtime.edit.lock();
        match catalog {
            Some(next) => {
                let before = library.catalog()?;
                next.validate()?;
                if before.revision != next.revision { return Err(invalid("资源库已变化，请重新加载")); }
                if before.entries != next.entries || before.workspaces != next.workspaces { super::history::automatic(&store, "library"); }
                library.save(next)
            }
            None => library.catalog(),
        }
    }).await.map_err(|_| invalid("资源库任务中断"))?
}

#[tauri::command]
pub async fn sync_agent_library(state: tauri::State<'_, crate::AppState>, category: CategoryType, remove: bool, token: Option<String>) -> AppResult<Change> {
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || store.routing_runtime.library.sync(category, remove, token.as_deref())).await
        .map_err(|_| invalid("资源同步任务中断"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ownership_survives_restart_and_never_replaces_manual_changes() {
        let root = tempfile::tempdir().unwrap();
        let config = root.path().join("config.json");
        let project = root.path().join("test-project");
        fs::create_dir_all(&project).unwrap();
        let target = project.join("AGENTS.md");
        fs::write(&target, "Manual\r\n").unwrap();
        let state = Library::open(&config);
        let client = CategoryType::Codex;
        let entry = Entry { id: "test".into(), title: "Notes".into(), kind: Kind::Memory, markdown: "Remember".into(), clients: vec![client], project: None, archived: false, pinned: true, expires: None };
        let mut catalog = Catalog { active_project: Some(project.to_string_lossy().into_owned()), entries: vec![entry.clone()], ..Default::default() };
        catalog.entries.push(Entry { id: "archived".into(), archived: true, markdown: "Hidden".into(), ..entry.clone() });
        catalog.entries.push(Entry { id: "other".into(), project: Some(root.path().to_string_lossy().into_owned()), markdown: "Hidden".into(), ..entry });
        state.save(catalog.clone()).unwrap();
        assert!(state.save(catalog).is_err());
        let preview = state.sync(client, false, None).unwrap();
        assert!(!preview.after.contains("Hidden"));
        assert!(preview.after.contains("Remember"));
        assert_eq!(read(&target).unwrap(), "Manual\r\n");
        fs::write(&target, "Updated").unwrap();
        assert!(state.sync(client, false, Some(&preview.token)).is_err());
        let token = state.sync(client, false, None).unwrap().token;
        state.sync(client, false, Some(&token)).unwrap();
        let saved = read(&target).unwrap();
        assert!(saved.starts_with("Updated\n\n"));
        let reopened = Library::open(&config);
        fs::write(&target, saved.replace("Remember", "Edited")).unwrap();
        assert!(reopened.sync(client, true, None).is_err());
        assert!(read(&target).unwrap().contains("Edited"));
        fs::write(&target, format!("{saved}Tail")).unwrap();
        let token = reopened.sync(client, true, None).unwrap().token;
        reopened.sync(client, true, Some(&token)).unwrap();
        assert_eq!(read(&target).unwrap(), "UpdatedTail");
        assert!(!project.join("CLAUDE.md").exists());
    }

    #[test]
    fn preserves_crlf_and_detects_empty_file_created_after_preview() {
        let root = tempfile::tempdir().unwrap();
        let config = root.path().join("config.json");
        let target = root.path().join("CLAUDE.md");
        let client = CategoryType::ClaudeCli;
        let entry = Entry { id: "item".into(), kind: Kind::Rule, title: "Check".into(), markdown: "One\r\nTwo".into(),
            project: None, clients: vec![client], archived: false, pinned: false, expires: None };
        let library = Library::open(&config);
        library.save(Catalog { active_project: Some(root.path().to_string_lossy().into_owned()), entries: vec![entry], ..Default::default() }).unwrap();
        let token = library.sync(client, false, None).unwrap().token;
        fs::write(&target, "").unwrap();
        assert!(library.sync(client, false, Some(&token)).is_err());
        let manual = "Manual\r\n";
        fs::write(&target, manual).unwrap();
        let token = library.sync(client, false, None).unwrap().token;
        library.sync(client, false, Some(&token)).unwrap();
        let saved = read(&target).unwrap();
        assert!(saved.contains("One\r\nTwo"));
        assert!(!saved.replace("\r\n", "").contains(['\r', '\n']));
        let reopened = Library::open(&config);
        let preview = reopened.sync(client, false, None).unwrap();
        assert_eq!(preview.before, preview.after);
        let token = reopened.sync(client, true, None).unwrap().token;
        reopened.sync(client, true, Some(&token)).unwrap();
        assert_eq!(read(&target).unwrap(), manual);
    }

    #[test]
    fn only_local_servers_with_explicit_permissions_are_allowed() {
        let mut server = Server { name: "fixture".into(), url: "http://127.0.0.1:4321/mcp".into(), enabled: true,
            clients: vec![CategoryType::Codex], tools: vec!["read_notes".into()], project: None, limits: Default::default() };
        assert!(server.validate().is_ok());
        for url in ["https://example.org/mcp", "http://127.0.0.1:4321/mcp?token=a", "http://user@127.0.0.1:4321/mcp", "http://127.0.0.1/mcp"] {
            assert!(Server { url: url.into(), ..server.clone() }.validate().is_err());
        }
        server.tools.clear();
        assert!(server.validate().is_err());
    }

    #[test]
    fn probing_and_starting_require_current_revision_and_project() {
        let root = tempfile::tempdir().unwrap();
        let library = Library::open(&root.path().join("config.json"));
        let project = Some(root.path().to_string_lossy().into_owned());
        let server = Server { name: "local".into(), url: "stdio".into(), enabled: false,
            clients: vec![CategoryType::Codex], tools: Vec::new(), project: project.clone(), limits: Default::default() };
        assert!(Server { clients: vec![CategoryType::Codex, CategoryType::ClaudeCli], ..server.clone() }.validate().is_err());
        let first = library.save(Catalog { servers: vec![server.clone()], ..Default::default() }).unwrap();
        assert!(library.server("local", first.revision).is_err());
        let previous = first.revision;
        let next = library.save(Catalog { active_project: project, ..first }).unwrap();
        assert!(library.server("local", previous).is_err());
        assert!(library.install_process(previous, || panic!("stale process installed")).is_err());
        assert_eq!(library.server("local", next.revision).unwrap(), server);
        assert!(library.allowed(CategoryType::Codex).is_empty());
    }
}
