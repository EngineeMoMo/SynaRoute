use super::{merge, profiles::Agent};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
};

const CONFIG_LIMIT: usize = 2 * 1024 * 1024;
const BACKUP_LIMIT: usize = CONFIG_LIMIT * 6 + 1024;
static WRITES: parking_lot::Mutex<()> = parking_lot::Mutex::new(());

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Action {
    Preview,
    Apply,
    Restore,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct View {
    pub(super) path: String,
    pub(super) config: Option<String>,
    pub(super) revision: String,
    pub(super) can_apply: bool,
    pub(super) can_restore: bool,
    pub(super) current: bool,
    pub(super) issue: Option<String>,
    pub(super) changes: Vec<merge::Change>,
}

#[derive(Serialize, Deserialize)]
struct Backup {
    version: u8,
    agent: Agent,
    original: Option<String>,
    previous: String,
    applied: String,
    #[serde(default)]
    applied_document: Option<Value>,
}

fn changed() -> AppError {
    AppError::ToolConfig("预览后配置已变动，请刷新；未覆盖外部修改 / Configuration changed; refresh before continuing".into())
}

fn hash(text: Option<&str>) -> String {
    text.map(|text| format!("{:x}", Sha256::digest(text.as_bytes())))
        .unwrap_or_else(|| "missing".into())
}

fn backup_path(path: &Path) -> PathBuf {
    adjacent(path, ".synaroute-agent-backup.json")
}

fn adjacent(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    name.into()
}

fn mcode_lock(path: &Path) -> AppResult<impl Drop> {
    fs::create_dir_all(path.parent().ok_or_else(changed)?)?;
    let lock = adjacent(path, ".lock");
    match fs::create_dir(&lock) {
        Ok(()) => Ok(scopeguard::guard(lock, |owned| { let _ = fs::remove_dir(owned); })),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Err(AppError::ToolConfig("MiniMax Code 正在更新配置，请稍后重试 / MiniMax Code config is locked; retry later".into())),
        Err(error) => Err(error.into()),
    }
}

pub(super) fn manual_view(
    agent: Agent,
    path: Option<&Path>,
    profile: &AppResult<Option<Value>>,
    error: AppError,
) -> AppResult<View> {
    Ok(View {
        path: path.map_or_else(String::new, |path| path.display().to_string()),
        config: profile
            .as_ref()
            .ok()
            .and_then(Option::as_ref)
            .map(|doc| merge::render(agent, doc))
            .transpose()?,
        revision: String::new(),
        can_apply: false,
        can_restore: false,
        current: false,
        issue: Some(error.to_string()),
        changes: Vec::new(),
    })
}

fn read(path: &Path, limit: usize) -> AppResult<Option<String>> {
    let meta = match fs::symlink_metadata(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        other => other?,
    };
    if !meta.is_file() || meta.len() > limit as u64 {
        return Err(AppError::ToolConfig(
            "配置必须是大小受限的普通文件 / Expected a regular, size-limited config file".into(),
        ));
    }
    let mut text = String::new();
    fs::File::open(path)?
        .take(limit as u64 + 1)
        .read_to_string(&mut text)?;
    if text.len() > limit {
        return Err(changed());
    }
    Ok(Some(text))
}

fn replace(path: &Path, before: Option<&str>, after: Option<&str>, limit: usize) -> AppResult<()> {
    if read(path, limit)?.as_deref() != before {
        return Err(changed());
    }
    if before == after {
        return Ok(());
    }
    if let Some(text) = after {
        if text.len() > limit {
            return Err(AppError::ToolConfig(
                "配置文件过大 / Config too large".into(),
            ));
        }
        let parent = path.parent().ok_or_else(changed)?;
        fs::create_dir_all(parent)?;
        let mut temp = tempfile::NamedTempFile::new_in(parent)?;
        temp.write_all(text.as_bytes())?;
        temp.as_file().sync_all()?;
        if read(path, limit)?.as_deref() != before {
            return Err(changed());
        }
        if before.is_none() {
            temp.persist_noclobber(path)
        } else {
            temp.persist(path)
        }
        .map_err(|error| error.error)?;
    } else {
        fs::remove_file(path)?;
    }
    #[cfg(unix)]
    fs::File::open(path.parent().ok_or_else(changed)?)?.sync_all()?;
    Ok(())
}

struct State {
    disk: Option<String>,
    raw_backup: Option<String>,
    backup: Option<Backup>,
}

impl State {
    fn load(path: &Path) -> AppResult<Self> {
        let raw_backup = read(&backup_path(path), BACKUP_LIMIT)?;
        let backup = raw_backup
            .as_deref()
            .map(serde_json::from_str)
            .transpose()
            .map_err(|_| {
                AppError::ToolConfig(
                    "无法读取接入前备份，未写入 / Invalid backup; no files were changed".into(),
                )
            })?;
        Ok(Self {
            disk: read(path, CONFIG_LIMIT)?,
            raw_backup,
            backup,
        })
    }

    fn original(&self) -> Option<&str> {
        self.backup
            .as_ref()
            .map_or_else(|| self.disk.as_deref(), |backup| backup.original.as_deref())
    }

    fn preview(
        &self,
        agent: Agent,
        path: &Path,
        profile: &AppResult<Option<Value>>,
    ) -> AppResult<(View, Option<String>, Option<Option<String>>)> {
        let disk = hash(self.disk.as_deref());
        let invalid_backup = self.backup.as_ref().is_some_and(|backup| {
            backup.version != 2 || backup.agent != agent || backup.applied_document.is_none()
        });
        let mut issue = profile.as_ref().err().map(ToString::to_string);
        let fragment = profile
            .as_ref()
            .ok()
            .and_then(Option::as_ref)
            .map(|value| merge::for_target(agent, self.original(), value));
        let document = fragment.as_deref();
        let config = document
            .map(|value| merge::render(agent, value))
            .transpose()?;
        let mut next = None;
        let mut changes = Vec::new();
        if invalid_backup {
            issue = Some("接入前备份版本过旧或损坏，请先手动还原并删除旁边的备份文件 / The managed backup is from an older or invalid version; restore it manually before retrying".into());
        } else if let Some(value) = document {
            // Once a file is managed, use the current document as the base for
            // later writes. This preserves providers/settings added after the
            // first apply while still replacing only SynaRoute's own entry.
            let base = if self.backup.is_some() { self.disk.as_deref() } else { self.original() };
            match if self.backup.is_some() {
                merge::merged_update(agent, base, value)
            } else {
                merge::merged(agent, base, value)
            } {
                Ok(text) if text.len() <= CONFIG_LIMIT => next = Some(text),
                Ok(_) => issue = Some("配置文件过大 / Config too large".into()),
                Err(error) => issue = Some(error.to_string()),
            }
        }
        if let Some(next_text) = next.as_deref() {
            let base = self.disk.as_deref().or(self.original());
            changes = merge::changes(agent, base, next_text)?;
        }
        let restore = if let (Some(backup), Some(current)) = (&self.backup, self.disk.as_deref()) {
            if backup.version == 2 && backup.agent == agent {
                match backup.applied_document.as_ref() {
                    Some(applied) => match merge::restore(agent, current, backup.original.as_deref(), applied) {
                        Ok(restored) => Some(restored),
                        Err(error) => {
                            if issue.is_none() { issue = Some(error.to_string()); }
                            None
                        }
                    },
                    None => None,
                }
            } else { None }
        } else { None };
        let revision = serde_json::to_string(&(
            agent,
            path.to_string_lossy(),
            disk,
            hash(self.raw_backup.as_deref()),
            hash(config.as_deref()),
        ))?;
        let current = next.is_some() && next == self.disk;
        Ok((
            View {
                path: path.display().to_string(),
                config,
                revision: hash(Some(&revision)),
                can_apply: next.is_some() && !current,
                can_restore: restore.is_some(),
                current,
                issue,
                changes,
            },
            next,
            restore,
        ))
    }
}

pub(super) fn managed_current(path: &Path, agent: Agent, document: impl FnOnce(Agent) -> AppResult<Value>) -> AppResult<Option<bool>> {
    if !backup_path(path).try_exists()? { return Ok(None); }
    let state = State::load(path)?;
    let Some(backup) = &state.backup else { return Ok(None); };
    if backup.version != 2 || backup.agent.category() != agent.category() { return Ok(None); }
    let (view, _, _) = state.preview(backup.agent, path, &document(backup.agent).map(Some))?;
    Ok(Some(view.current && view.issue.is_none()))
}

pub(super) fn run(
    agent: Agent,
    path: &Path,
    profile: AppResult<Option<Value>>,
    action: Action,
    revision: Option<&str>,
) -> AppResult<View> {
    let _lock = WRITES.lock();
    let state = match State::load(path) {
        Err(error) if action == Action::Preview => {
            return manual_view(agent, Some(path), &profile, error)
        }
        other => other?,
    };
    let (view, next, restore) = state.preview(agent, path, &profile)?;
    if action == Action::Preview {
        return Ok(view);
    }
    if revision != Some(&view.revision) {
        return Err(changed());
    }
    let _client_lock = (agent == Agent::Mcode)
        .then(|| mcode_lock(path))
        .transpose()?;
    if read(path, CONFIG_LIMIT)? != state.disk {
        return Err(changed());
    }
    let sidecar = backup_path(path);
    match action {
        Action::Apply if view.can_apply => {
            let next = next.as_deref().ok_or_else(changed)?;
            let backup = Backup {
                version: 2,
                agent,
                original: state.original().map(str::to_owned),
                previous: hash(state.disk.as_deref()),
                applied: hash(Some(next)),
                applied_document: Some(merge::parse(agent, next)?),
            };
            let saved = serde_json::to_string(&backup)?;
            replace(
                &sidecar,
                state.raw_backup.as_deref(),
                Some(&saved),
                BACKUP_LIMIT,
            )?;
            replace(path, state.disk.as_deref(), Some(next), CONFIG_LIMIT)?;
        }
        Action::Restore if view.can_restore => {
            let restored = restore.as_ref().and_then(|value| value.as_ref().map(String::as_str));
            replace(path, state.disk.as_deref(), restored, CONFIG_LIMIT)?;
            replace(&sidecar, state.raw_backup.as_deref(), None, BACKUP_LIMIT)?;
        }
        _ => return Err(changed()),
    }
    Ok(State::load(path)?.preview(agent, path, &profile)?.0)
}
