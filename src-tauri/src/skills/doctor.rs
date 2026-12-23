//! 体检：只读，列出各工具目录里有什么、哪里不对。
//!
//! 这里只给问题代码和现场线索，处理建议由界面按代码给出（要跟随界面语言）。

use super::ownership::Library;
use super::plan::Action;
use super::{files::*, manager::Manager, model::*};
use crate::error::AppResult;
use serde::Serialize;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum IssueCode {
    /// 主副本缺失或无效
    SourceInvalid,
    /// 文件夹名不符合规范，或与 `SKILL.md` 里的 `name` 不一致
    NameMismatch,
    /// 工具的技能目录不能用
    RootBlocked,
    BrokenLink,
    Conflict,
    /// 只认真实目录的工具里有链接
    LinkInCopyTarget,
    OutOfSync,
    /// Codex 还会读 `~/.agents/skills`，两边同名会重复出现
    Duplicate,
    /// 主副本就放在 `~/.agents/skills`，对 Codex 停用不生效
    SharedLibrary,
    /// 主副本库里有清单没有的目录
    Unlisted,
    /// 上次中断留下的临时目录
    Leftover,
    /// 清单里有不认识的工具的部署记录
    StaleRecord,
}

impl IssueCode {
    fn severity(self) -> &'static str {
        match self {
            Self::SourceInvalid | Self::RootBlocked | Self::BrokenLink | Self::Conflict => "error",
            _ => "warning",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub code: IssueCode,
    pub severity: &'static str,
    pub target: Option<String>,
    pub directory: Option<String>,
    pub action: Option<Action>,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum EntryKind {
    Directory,
    Link,
    BrokenLink,
    File,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub target: String,
    pub name: String,
    pub kind: EntryKind,
    pub managed: bool,
    pub link_to: Option<String>,
}

/// 多个工具里都有、但不由 SynaRoute 管理的同名技能。
#[derive(Debug, Clone, Serialize)]
pub struct SharedName {
    pub name: String,
    pub targets: Vec<String>,
    /// 内容是否相同；有一份读不出来时为空
    pub same: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DoctorReport {
    pub issues: Vec<Issue>,
    pub entries: Vec<Entry>,
    pub shared_names: Vec<SharedName>,
}

/// Agent Skills 规范的名称：小写字母、数字和单个连字符，1 到 64 个字符。
fn standard_name(name: &str) -> bool {
    (1..=64).contains(&name.len())
        && name.split('-').all(|part| {
            !part.is_empty()
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
        })
}

/// 目录里的名称；目录不存在时为空，读不了时报错。
fn names_in(root: &Path) -> AppResult<Vec<String>> {
    if !root.is_dir() {
        return Ok(Vec::new());
    }
    let mut names = Vec::new();
    for entry in fs::read_dir(root)?.take(MAX_UNMANAGED_ENTRIES) {
        names.push(entry?.file_name().to_string_lossy().into_owned());
    }
    names.sort();
    Ok(names)
}

fn issue(code: IssueCode) -> Issue {
    Issue {
        code,
        severity: code.severity(),
        target: None,
        directory: None,
        action: None,
        detail: None,
    }
}

impl Manager {
    pub fn diagnose(&self) -> AppResult<DoctorReport> {
        let manifest = self.load()?;
        let library_root = self.root(&manifest.settings);
        let roots = self.roots(&library_root);
        let mut issues = Vec::new();

        for skill in &manifest.skills {
            let managed = library_root.join(&skill.directory);
            let about = |code| Issue {
                directory: Some(skill.directory.clone()),
                ..issue(code)
            };
            if let Err(reason) = Library::new(&managed, &managed).digests {
                issues.push(Issue {
                    detail: Some(reason),
                    ..about(IssueCode::SourceInvalid)
                });
            } else {
                let (name, _) = metadata(&managed)?;
                if name != skill.directory || !standard_name(&name) {
                    issues.push(Issue {
                        detail: Some(name),
                        ..about(IssueCode::NameMismatch)
                    });
                }
            }
            for key in skill.deployments.keys() {
                if Target::parse(key).is_none() {
                    issues.push(Issue {
                        target: Some(key.clone()),
                        ..about(IssueCode::StaleRecord)
                    });
                }
            }
        }

        let listed = |name: &str| {
            manifest
                .skills
                .iter()
                .find(|skill| skill.directory.eq_ignore_ascii_case(name))
        };
        let mut entries = Vec::new();
        for (target, root) in TARGETS.into_iter().zip(&roots) {
            match root.status {
                RootStatus::Blocked => issues.push(Issue {
                    target: Some(root.target.clone()),
                    detail: root.reason.clone(),
                    ..issue(IssueCode::RootBlocked)
                }),
                RootStatus::Ready => {
                    let path = self.target_root(target);
                    for name in names_in(&path)? {
                        // 以点开头的是工具自带的，例如 Codex 的 `.system`
                        if !name.starts_with('.') {
                            let entry = self.scan_entry(
                                target,
                                name,
                                |name| listed(name).cloned(),
                                &library_root,
                            );
                            self.check_entry(target, &entry, &mut issues);
                            entries.push(entry);
                        }
                    }
                }
                RootStatus::Missing | RootStatus::NotInstalled => {}
            }
        }

        for item in self.preview(&manifest.settings)?.items {
            // 主副本的问题前面已经按技能报过一次
            if item.action != Action::SourceInvalid {
                issues.push(Issue {
                    target: Some(item.target),
                    directory: Some(item.directory),
                    action: Some(item.action),
                    detail: item.detail,
                    ..issue(if item.action.is_conflict() {
                        IssueCode::Conflict
                    } else {
                        IssueCode::OutOfSync
                    })
                });
            }
        }

        self.check_shared_directory(&manifest, &entries, &mut issues)?;
        if manifest.settings.location == StorageLocation::App {
            for name in names_in(&library_root)? {
                if !name.starts_with('.') && listed(&name).is_none() {
                    issues.push(Issue {
                        detail: Some(library_root.join(&name).to_string_lossy().into_owned()),
                        directory: Some(name),
                        ..issue(IssueCode::Unlisted)
                    });
                }
            }
        }
        for path in self.leftovers(&library_root)? {
            issues.push(Issue {
                detail: Some(path.to_string_lossy().into_owned()),
                ..issue(IssueCode::Leftover)
            });
        }
        issues.sort_by_key(|issue| issue.severity != "error");
        Ok(DoctorReport {
            shared_names: self.shared_names(&entries),
            issues,
            entries,
        })
    }

    fn scan_entry(
        &self,
        target: Target,
        name: String,
        listed: impl Fn(&str) -> Option<ManagedSkill>,
        library_root: &Path,
    ) -> Entry {
        let path = self.target_root(target).join(&name);
        let link = is_link(&path);
        let managed = listed(&name).is_some_and(|skill| {
            let main = library_root.join(&skill.directory);
            use super::plan::Observed;
            matches!(
                self.observe(&skill, target, &Library::new(&main, &main)),
                Observed::LinkOwn | Observed::LinkStale | Observed::Dir { owned: true, .. }
            )
        });
        Entry {
            target: target.key().into(),
            kind: match (link, path.is_dir()) {
                (true, true) => EntryKind::Link,
                (true, false) => EntryKind::BrokenLink,
                (false, true) => EntryKind::Directory,
                (false, false) => EntryKind::File,
            },
            managed,
            link_to: link.then(|| {
                super::link::target_of(&path)
                    .or_else(|_| fs::read_link(&path))
                    .map(|to| to.to_string_lossy().into_owned())
                    .unwrap_or_default()
            }),
            name,
        }
    }

    fn check_entry(&self, target: Target, entry: &Entry, issues: &mut Vec<Issue>) {
        let about = |code| Issue {
            target: Some(entry.target.clone()),
            directory: Some(entry.name.clone()),
            detail: entry.link_to.clone(),
            ..issue(code)
        };
        // 受管链接失效就是主副本丢了，已经报过。
        if entry.kind == EntryKind::BrokenLink && !entry.managed {
            issues.push(about(IssueCode::BrokenLink));
        } else if entry.link_to.is_some() && target.copy_only() {
            issues.push(about(IssueCode::LinkInCopyTarget));
        }
    }

    /// Codex 除了自己的目录还读 `~/.agents/skills`。
    fn check_shared_directory(
        &self,
        manifest: &Manifest,
        entries: &[Entry],
        issues: &mut Vec<Issue>,
    ) -> AppResult<()> {
        let codex = Some(Target::Codex.key().to_string());
        if manifest.settings.location == StorageLocation::Agents {
            if !manifest.skills.is_empty() {
                issues.push(Issue {
                    target: codex,
                    ..issue(IssueCode::SharedLibrary)
                });
            }
            return Ok(());
        }
        let shared = self.home.join(".agents").join("skills");
        for name in names_in(&shared)? {
            if entries.iter().any(|entry| {
                entry.target == Target::Codex.key() && entry.name.eq_ignore_ascii_case(&name)
            }) {
                issues.push(Issue {
                    target: codex.clone(),
                    detail: Some(shared.join(&name).to_string_lossy().into_owned()),
                    directory: Some(name),
                    ..issue(IssueCode::Duplicate)
                });
            }
        }
        Ok(())
    }

    /// 上次中断留下的临时目录。只报告不清理：里面可能有唯一一份原目录。
    fn leftovers(&self, library_root: &Path) -> AppResult<Vec<PathBuf>> {
        let mut places: Vec<PathBuf> = TARGETS
            .map(|target| self.target_root(target))
            .into_iter()
            .chain([library_root.to_path_buf()])
            .flat_map(|root| [root.parent().map(Path::to_path_buf), Some(root)])
            .flatten()
            .collect();
        places.sort();
        places.dedup();
        let mut found = Vec::new();
        for place in places {
            for name in names_in(&place)? {
                if name.starts_with(STAGING_PREFIX) {
                    found.push(place.join(name));
                }
            }
        }
        Ok(found)
    }

    fn shared_names(&self, entries: &[Entry]) -> Vec<SharedName> {
        let mut grouped: BTreeMap<String, Vec<&Entry>> = BTreeMap::new();
        for entry in entries.iter().filter(|entry| !entry.managed) {
            grouped
                .entry(entry.name.to_lowercase())
                .or_default()
                .push(entry);
        }
        grouped
            .into_values()
            .filter(|group| group.len() > 1)
            .map(|group| {
                let contents: Option<Vec<Digests>> = group
                    .iter()
                    .map(|entry| {
                        let root = self.target_root(Target::parse(&entry.target)?);
                        // 链接也按它指向的内容比较
                        let real = root.join(&entry.name).canonicalize().ok()?;
                        digests(&real, Scope::Content).ok()
                    })
                    .collect();
                SharedName {
                    name: group[0].name.clone(),
                    targets: group.iter().map(|entry| entry.target.clone()).collect(),
                    same: contents.map(|all| all.windows(2).all(|pair| pair[0] == pair[1])),
                }
            })
            .collect()
    }
}
