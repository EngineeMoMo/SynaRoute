//! 归属判断：目标位置的东西是不是 SynaRoute 放的。
//!
//! 只能改动或删除能证明属于自己的内容。链接看它指向哪里；目录看部署记录与内容哈希。

use super::link::{points_inside, points_to, target_of};
use super::plan::{decide, Action, Input, Observed};
use super::{files::*, manager::Manager, model::*};
use crate::error::AppResult;
use std::fs;
use std::path::{Path, PathBuf};

/// 一个技能的主副本。搬迁存储位置时 `current` 与 `next` 不同，其余时候相同。
pub(super) struct Library {
    pub(super) current: PathBuf,
    pub(super) next: PathBuf,
    pub(super) digests: Result<Digests, String>,
}

impl Library {
    pub(super) fn new(current: &Path, next: &Path) -> Self {
        let content = if exists(next) { next } else { current };
        Self {
            current: current.into(),
            next: next.into(),
            digests: digests(content, Scope::Content).map_err(|error| error.to_string()),
        }
    }
}

/// 部署记录是否描述了这份内容。旧记录没有 `secure_hash`，只有内容仍与主副本一致时才敢认。
fn describes(deployment: &Deployment, content: &Digests, same: bool) -> bool {
    deployment.hash == content.plain
        && match &deployment.secure_hash {
            Some(expected) => *expected == content.secure,
            None => same,
        }
}

impl Manager {
    /// SynaRoute 数据目录里的主副本库。只有我们会往里写，指向它内部的链接一定是我们的；
    /// 通用目录 `~/.agents/skills` 不同，别的工具也会建指向那里的链接，必须另有部署记录。
    pub(super) fn private_root(&self) -> PathBuf {
        self.data.join("skills")
    }

    pub(super) fn observe(
        &self,
        skill: &ManagedSkill,
        target: Target,
        library: &Library,
    ) -> Observed {
        let path = self.target_root(target).join(&skill.directory);
        let Ok(metadata) = fs::symlink_metadata(&path) else {
            return Observed::Absent;
        };
        let deployment = skill.deployments.get(target.key());
        if is_link(&path) {
            return self.observe_link(&path, deployment, library);
        }
        if !metadata.is_dir() {
            return Observed::File;
        }

        let content = match digests(&path, Scope::Content) {
            Ok(content) => content,
            Err(error) => return Observed::Unreadable(error.to_string()),
        };
        let same = library
            .digests
            .as_ref()
            .is_ok_and(|library| library.secure == content.secure);
        let record = deployment.filter(|deployment| deployment.method == SyncMethod::Copy);
        let current = record.is_some_and(|record| describes(record, &content, same));
        // 忽略规则上线前写出的副本，哈希里含 `.git` 等文件。
        let legacy = !current
            && record.is_some_and(|record| {
                has_ignored(&path)
                    && digests(&path, Scope::All).is_ok_and(|all| describes(record, &all, same))
            });
        // 哈希不看 `.git`，但它不是我们写的，删掉就丢了用户的版本历史。
        let repository = exists(&path.join(".git")) && !legacy;
        Observed::Dir {
            // 有记录且与主副本一致：上次更新到一半中断，记录还是旧的。
            owned: record.is_some() && (current || legacy || same) && !repository,
            same,
            repository,
        }
    }

    fn observe_link(
        &self,
        path: &Path,
        deployment: Option<&Deployment>,
        library: &Library,
    ) -> Observed {
        let Ok(to) = target_of(path) else {
            return Observed::LinkForeign {
                to: fs::read_link(path)
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned(),
                same: false,
            };
        };
        let ours = points_inside(&to, &self.private_root())
            || deployment.is_some_and(|deployment| {
                deployment.method == SyncMethod::Symlink
                    && (points_to(&to, &library.next) || points_to(&to, &library.current))
            });
        let current = points_to(&to, &library.next);
        match (ours, current) {
            (true, true) => Observed::LinkOwn,
            (true, false) => Observed::LinkStale,
            (false, same) => Observed::LinkForeign {
                to: to.to_string_lossy().into_owned(),
                same,
            },
        }
    }

    /// 确认能安全移除或替换：有部署记录时，内容必须能证明是我们放的，否则报错。
    /// 没有记录的内容不归我们管，原样返回现状，由调用方决定跳过。
    pub(super) fn verify(
        &self,
        skill: &ManagedSkill,
        target: Target,
        library: &Library,
    ) -> AppResult<Observed> {
        let observed = self.observe(skill, target, library);
        let action = decide(Input {
            desired: None,
            observed: &observed,
            recorded: skill.deployments.get(target.key()).map(|item| item.method),
            source_ready: true,
            adopt: false,
            upgrade: false,
        });
        if action.is_conflict() {
            return Err(invalid(explain(target, action, &observed)));
        }
        Ok(observed)
    }
}

/// 冲突的说明，附上能看到的线索。
pub(super) fn detail(observed: &Observed) -> Option<String> {
    match observed {
        Observed::LinkForeign { to, .. } => Some(to.clone()),
        Observed::Unreadable(reason) => Some(reason.clone()),
        _ => None,
    }
}

pub(super) fn explain(target: Target, action: Action, observed: &Observed) -> String {
    let reason = match action {
        Action::ExternalLink => "同名位置是指向其他目录的链接，不由 SynaRoute 管理",
        Action::UnmanagedDir => "已存在不同内容的目录，不能覆盖",
        Action::ModifiedCopy => "目标目录已被修改，已保留本地内容",
        Action::UnreadableDir => "目标目录无法安全读取，未作改动",
        Action::OccupiedByFile => "同名位置是一个文件，未作改动",
        Action::GitRepository => "目录里有 .git，接管会丢失版本历史；请先移走 .git，或保留原目录",
        Action::SourceInvalid => "主副本缺失或无效，未作改动",
        Action::NotInstalled => "没有检测到这个工具的配置目录",
        _ => "无法同步",
    };
    match detail(observed) {
        Some(detail) => format!("{}: {reason}（{detail}）", target.key()),
        None => format!("{}: {reason}", target.key()),
    }
}
