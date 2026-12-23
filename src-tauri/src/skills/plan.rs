//! 同步决策：给定「想要什么」和「目标位置现在是什么」，决定做什么。
//!
//! 只有一个纯函数，不碰文件系统。预览、执行、体检和列表里的状态都从这里取结论 ——
//! 各写一份的后果是预览说会写、执行时却被拒绝。

use super::model::SyncMethod;
use serde::Serialize;

/// 目标位置的现状。由 `Manager::observe` 填写。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Observed {
    Absent,
    /// 指向这个技能主副本的受管链接（含主副本已丢失的失效链接）
    LinkOwn,
    /// 指向主副本库里的其他位置，或搬家前的旧位置
    LinkStale,
    /// 别的工具建的链接。`same` 表示它恰好指向我们的主副本（主副本放在通用目录时会出现）
    LinkForeign {
        to: String,
        same: bool,
    },
    Dir {
        /// 有部署记录，且内容能证明是我们写的
        owned: bool,
        /// 内容与主副本一致
        same: bool,
        /// 含有不是我们写入的 `.git`
        repository: bool,
    },
    /// 内部含链接或读不了，算不出内容哈希
    Unreadable(String),
    File,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Action {
    /// 已经是想要的样子
    Ok,
    /// 不需要，也不是我们的，不动
    Ignore,
    /// 目标不存在，放入链接或副本
    Create,
    /// 换掉我们自己的旧链接或旧副本
    Update,
    /// 先备份原目录，再换成受管的链接或副本
    Adopt,
    /// 保留内容一致的原目录，不接管
    Preserve,
    /// 只补部署记录，不动文件
    Record,
    /// 只删部署记录，不动文件
    Forget,
    /// 移除我们的链接或副本
    Remove,

    // 以下都不动目标
    ExternalLink,
    UnmanagedDir,
    ModifiedCopy,
    UnreadableDir,
    OccupiedByFile,
    /// 接管会丢掉目录里的版本历史
    GitRepository,
    SourceInvalid,
    NotInstalled,
}

impl Action {
    /// 需要用户处理，执行会报错。
    pub fn is_conflict(self) -> bool {
        matches!(
            self,
            Self::ExternalLink
                | Self::UnmanagedDir
                | Self::ModifiedCopy
                | Self::UnreadableDir
                | Self::OccupiedByFile
                | Self::GitRepository
                | Self::SourceInvalid
        )
    }

    /// 会改动目标目录。
    pub fn writes(self) -> bool {
        matches!(
            self,
            Self::Create | Self::Update | Self::Adopt | Self::Remove
        )
    }
}

pub struct Input<'a> {
    /// 该工具应采用的方式；`None` 表示不需要这个技能
    pub desired: Option<SyncMethod>,
    pub observed: &'a Observed,
    /// 部署记录里的方式
    pub recorded: Option<SyncMethod>,
    /// 主副本存在且有效
    pub source_ready: bool,
    pub adopt: bool,
    pub upgrade: bool,
}

pub fn decide(input: Input<'_>) -> Action {
    let Input {
        desired,
        observed,
        recorded,
        source_ready,
        adopt,
        upgrade,
    } = input;
    let had_record = recorded.is_some();

    let Some(method) = desired else {
        // 停用只看目标是不是我们的，主副本坏了也要能停用。
        return match observed {
            Observed::Absent if had_record => Action::Forget,
            Observed::Absent => Action::Ignore,
            Observed::LinkOwn | Observed::LinkStale | Observed::Dir { owned: true, .. } => {
                Action::Remove
            }
            Observed::LinkForeign { .. } if had_record => Action::ExternalLink,
            Observed::Dir { .. } if had_record => Action::ModifiedCopy,
            Observed::Unreadable(_) if had_record => Action::UnreadableDir,
            Observed::File if had_record => Action::OccupiedByFile,
            _ => Action::Ignore,
        };
    };
    if !source_ready {
        return Action::SourceInvalid;
    }

    match observed {
        Observed::Absent => Action::Create,
        Observed::LinkOwn if method == SyncMethod::Copy => Action::Update,
        // 上次执行到一半中断：链接已经放好，只差记录。
        Observed::LinkOwn if recorded != Some(SyncMethod::Symlink) => Action::Record,
        Observed::LinkOwn => Action::Ok,
        Observed::LinkStale => Action::Update,
        // 它本来就指向我们的主副本，接管时认下这条链接即可，没有内容需要备份。
        Observed::LinkForeign { same: true, .. } => match (adopt, method) {
            (false, _) => Action::Preserve,
            (true, SyncMethod::Copy) => Action::Update,
            (true, _) => Action::Record,
        },
        Observed::LinkForeign { .. } => Action::ExternalLink,
        Observed::Dir {
            owned: true, same, ..
        } => {
            let to_link = method == SyncMethod::Symlink || (method == SyncMethod::Auto && upgrade);
            if *same && !to_link {
                Action::Ok
            } else {
                Action::Update
            }
        }
        Observed::Dir {
            same: true,
            repository,
            ..
        } => match (adopt, repository) {
            (false, _) => Action::Preserve,
            (true, false) => Action::Adopt,
            (true, true) => Action::GitRepository,
        },
        Observed::Dir { .. } if had_record => Action::ModifiedCopy,
        Observed::Dir { .. } => Action::UnmanagedDir,
        Observed::Unreadable(_) => Action::UnreadableDir,
        Observed::File => Action::OccupiedByFile,
    }
}

#[cfg(test)]
mod tests {
    use super::Action::*;
    use super::*;
    use SyncMethod::{Auto, Copy, Symlink};

    fn dir(owned: bool, same: bool) -> Observed {
        Observed::Dir {
            owned,
            same,
            repository: false,
        }
    }

    fn foreign(same: bool) -> Observed {
        Observed::LinkForeign {
            to: "/elsewhere".into(),
            same,
        }
    }

    fn run(
        desired: Option<SyncMethod>,
        observed: &Observed,
        recorded: Option<SyncMethod>,
    ) -> Action {
        decide(Input {
            desired,
            observed,
            recorded,
            source_ready: true,
            adopt: false,
            upgrade: false,
        })
    }

    /// 决策表逐格核对。列：想要链接 / 自动 / 复制 / 不需要。
    #[test]
    fn every_cell_of_the_decision_table() {
        let unreadable = Observed::Unreadable("内部包含链接".into());
        let table: Vec<(&str, Observed, Option<SyncMethod>, [Action; 4])> = vec![
            (
                "不存在",
                Observed::Absent,
                None,
                [Create, Create, Create, Ignore],
            ),
            (
                "不存在，有记录",
                Observed::Absent,
                Some(Copy),
                [Create, Create, Create, Forget],
            ),
            (
                "受管链接",
                Observed::LinkOwn,
                Some(Symlink),
                [Ok, Ok, Update, Remove],
            ),
            (
                "受管链接，缺记录",
                Observed::LinkOwn,
                None,
                [Record, Record, Update, Remove],
            ),
            (
                "受管链接，记录写着复制",
                Observed::LinkOwn,
                Some(Copy),
                [Record, Record, Update, Remove],
            ),
            (
                "过期链接",
                Observed::LinkStale,
                None,
                [Update, Update, Update, Remove],
            ),
            (
                "外部链接",
                foreign(false),
                None,
                [ExternalLink, ExternalLink, ExternalLink, Ignore],
            ),
            (
                "外部链接，有记录",
                foreign(false),
                Some(Symlink),
                [ExternalLink, ExternalLink, ExternalLink, ExternalLink],
            ),
            (
                "外部链接指向主副本",
                foreign(true),
                None,
                [Preserve, Preserve, Preserve, Ignore],
            ),
            (
                "受管副本，一致",
                dir(true, true),
                Some(Copy),
                [Update, Ok, Ok, Remove],
            ),
            (
                "受管副本，过期",
                dir(true, false),
                Some(Copy),
                [Update, Update, Update, Remove],
            ),
            (
                "原目录，一致",
                dir(false, true),
                None,
                [Preserve, Preserve, Preserve, Ignore],
            ),
            (
                "原目录，不同",
                dir(false, false),
                None,
                [UnmanagedDir, UnmanagedDir, UnmanagedDir, Ignore],
            ),
            (
                "副本被改过",
                dir(false, false),
                Some(Copy),
                [ModifiedCopy, ModifiedCopy, ModifiedCopy, ModifiedCopy],
            ),
            (
                "读不了",
                unreadable.clone(),
                None,
                [UnreadableDir, UnreadableDir, UnreadableDir, Ignore],
            ),
            (
                "读不了，有记录",
                unreadable,
                Some(Copy),
                [UnreadableDir, UnreadableDir, UnreadableDir, UnreadableDir],
            ),
            (
                "普通文件",
                Observed::File,
                None,
                [OccupiedByFile, OccupiedByFile, OccupiedByFile, Ignore],
            ),
        ];
        for (name, observed, recorded, expected) in table {
            let actual = [Some(Symlink), Some(Auto), Some(Copy), None]
                .map(|desired| run(desired, &observed, recorded));
            assert_eq!(actual, expected, "{name}");
        }
    }

    #[test]
    fn a_broken_source_blocks_every_write_but_not_disabling() {
        for observed in [
            Observed::Absent,
            Observed::LinkOwn,
            dir(true, true),
            foreign(false),
        ] {
            let action = |desired| {
                decide(Input {
                    desired,
                    observed: &observed,
                    recorded: Some(Copy),
                    source_ready: false,
                    adopt: true,
                    upgrade: true,
                })
            };
            assert_eq!(action(Some(Auto)), SourceInvalid);
            assert_ne!(action(None), SourceInvalid);
        }
    }

    #[test]
    fn adoption_requires_identical_content_and_spares_git_repositories() {
        let adopt = |observed: &Observed| {
            decide(Input {
                desired: Some(Auto),
                observed,
                recorded: None,
                source_ready: true,
                adopt: true,
                upgrade: false,
            })
        };
        assert_eq!(adopt(&dir(false, true)), Adopt);
        assert_eq!(adopt(&dir(false, false)), UnmanagedDir);
        assert_eq!(adopt(&foreign(false)), ExternalLink);
        assert_eq!(adopt(&foreign(true)), Record);
        assert_eq!(
            adopt(&Observed::Dir {
                owned: false,
                same: true,
                repository: true
            }),
            GitRepository
        );
    }

    #[test]
    fn copies_become_links_only_when_an_upgrade_was_asked_for() {
        let upgrade = |method| {
            decide(Input {
                desired: Some(method),
                observed: &dir(true, true),
                recorded: Some(Copy),
                source_ready: true,
                adopt: false,
                upgrade: true,
            })
        };
        assert_eq!(upgrade(Auto), Update);
        assert_eq!(upgrade(Copy), Ok);
    }
}
