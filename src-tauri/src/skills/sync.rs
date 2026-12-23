//! 把主副本同步到各工具目录：逐项决策、预览、执行。

use super::manager::{now, Manager};
use super::ownership::{detail, explain, Library};
use super::plan::{decide, Action, Input, Observed};
use super::{files::*, link, model::*};
use crate::error::AppResult;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;

/// 对一个技能、一个目标的结论。
pub(super) struct Step {
    pub(super) action: Action,
    pub(super) observed: Observed,
}

impl Manager {
    /// 目标目录能不能用。每个目标单独判断，一个不通过不影响其他目标。
    pub(super) fn describe_root(&self, target: Target, library_root: &Path) -> SkillRoot {
        let path = self.target_root(target);
        // 对方的目录若本身是链接，对方自己会被停用、不会写进来，不影响这里。
        let shared = TARGETS
            .into_iter()
            .filter(|other| *other != target && check_ancestors(&self.target_root(*other)).is_ok())
            .find(|other| same_place(&path, &self.target_root(*other)).unwrap_or(false));
        let reason = check_ancestors(&path)
            .and_then(|_| distinct(library_root, &path))
            .err()
            .map(|error| error.to_string())
            .or_else(|| shared.map(|other| format!("与 {} 使用同一个技能目录", other.key())))
            .or_else(|| {
                (exists(&path) && !path.is_dir()).then(|| "技能目录的位置是一个文件".into())
            });
        let status = if reason.is_some() {
            RootStatus::Blocked
        } else if exists(&path) {
            RootStatus::Ready
        } else if self.installed(target) {
            RootStatus::Missing
        } else {
            RootStatus::NotInstalled
        };
        SkillRoot {
            target: target.key().into(),
            path: path.to_string_lossy().into_owned(),
            available: status != RootStatus::Blocked
                && (status != RootStatus::NotInstalled || !self.needs_detection(target)),
            status,
            reason,
            copy_only: target.copy_only(),
        }
    }

    pub(super) fn roots(&self, library_root: &Path) -> Vec<SkillRoot> {
        TARGETS
            .map(|target| self.describe_root(target, library_root))
            .into()
    }

    /// 工具的配置目录是否存在。
    fn installed(&self, target: Target) -> bool {
        let root = self.target_root(target);
        root.parent().is_some_and(Path::exists)
            || (target == Target::Antigravity
                && ["antigravity", "antigravity-cli"]
                    .iter()
                    .any(|name| self.home.join(".gemini").join(name).exists()))
    }

    /// Claude CLI 与 Codex 一直允许在安装前就启用，照旧；`~/.gemini` 是几个工具共用的目录，
    /// 没装 Antigravity 时不去凭空建它的配置目录。
    fn needs_detection(&self, target: Target) -> bool {
        target == Target::Antigravity
    }

    pub(super) fn step(
        &self,
        skill: &ManagedSkill,
        target: Target,
        library: &Library,
        options: &SyncOptions<'_>,
    ) -> Step {
        let observed = self.observe(skill, target, library);
        let mut action = decide(Input {
            desired: options
                .desired
                .get(target)
                .then(|| target.method(options.method)),
            observed: &observed,
            recorded: skill.deployments.get(target.key()).map(|item| item.method),
            source_ready: library.digests.is_ok(),
            adopt: options.adopt,
            upgrade: options.upgrade,
        });
        if action == Action::Create && self.needs_detection(target) && !self.installed(target) {
            action = Action::NotInstalled;
        }
        Step { action, observed }
    }

    pub(super) fn synchronize(
        &self,
        skill: &mut ManagedSkill,
        old_managed: &Path,
        managed: &Path,
        options: SyncOptions<'_>,
        transaction: &mut Transaction,
    ) -> AppResult<()> {
        let library = Library::new(old_managed, managed);
        for target in TARGETS {
            if options
                .only_target
                .is_some_and(|selected| selected != target)
            {
                continue;
            }
            let step = self.step(skill, target, &library, &options);
            self.apply(skill, target, &library, step, options.method, transaction)?;
            skill.targets.set(target, options.desired.get(target));
        }
        skill.updated_at = now();
        Ok(())
    }

    fn apply(
        &self,
        skill: &mut ManagedSkill,
        target: Target,
        library: &Library,
        step: Step,
        method: SyncMethod,
        transaction: &mut Transaction,
    ) -> AppResult<()> {
        let root = self.target_root(target);
        let destination = root.join(&skill.directory);
        let was_enabled = skill.targets.get(target);
        let key = target.key();
        if step.action.writes() {
            let library_root = library.next.parent().unwrap_or(&library.next);
            let state = self.describe_root(target, library_root);
            if let Some(reason) = state.reason {
                return Err(invalid(format!("{key}: {reason}")));
            }
        }
        match step.action {
            Action::Ok => {}
            // 已经启用过的目标，工具后来被卸载：跳过，设置保留。
            Action::NotInstalled if was_enabled => {}
            Action::Ignore => {
                let present = step.observed != Observed::Absent;
                if was_enabled && present {
                    return Err(invalid(format!(
                        "{key}: 原目录不由 SynaRoute 管理，请先接管或移走原目录再停用"
                    )));
                }
                skill.external_targets.set(target, present);
            }
            Action::Preserve => {
                skill.deployments.remove(key);
                skill.external_targets.set(target, true);
            }
            Action::Forget => {
                skill.deployments.remove(key);
                skill.external_targets.set(target, false);
            }
            Action::Remove => {
                transaction.replace(&destination, None, SyncMethod::Copy)?;
                skill.deployments.remove(key);
                skill.external_targets.set(target, false);
            }
            Action::Record | Action::Create | Action::Update | Action::Adopt => {
                let content = library
                    .digests
                    .as_ref()
                    .map_err(|reason| invalid(reason.clone()))?;
                let used = if step.action == Action::Record {
                    SyncMethod::Symlink
                } else {
                    ensure_root(&root)?;
                    if step.action == Action::Adopt {
                        self.backup(skill, &destination, "adopt")?;
                    }
                    let used = transaction.replace(
                        &destination,
                        Some(&library.next),
                        target.method(method),
                    )?;
                    if used == SyncMethod::Copy && secure_hash(&destination)? != content.secure {
                        return Err(invalid("同步期间主副本发生变化，请重试"));
                    }
                    used
                };
                skill.deployments.insert(
                    key.into(),
                    Deployment {
                        root: Some(root),
                        method: used,
                        hash: content.plain.clone(),
                        secure_hash: Some(content.secure.clone()),
                    },
                );
                skill.external_targets.set(target, false);
            }
            Action::SourceInvalid => {
                let reason = library.digests.as_ref().err().cloned().unwrap_or_default();
                return Err(invalid(format!("主副本缺失或无效：{reason}")));
            }
            conflict => return Err(invalid(explain(target, conflict, &step.observed))),
        }
        Ok(())
    }

    /// 只读：列出同步会做的改动。`settings` 可以是尚未保存的新设置。
    pub fn preview(&self, settings: &StorageSettings) -> AppResult<SyncPreview> {
        let manifest = self.load()?;
        let old_root = self.root(&manifest.settings);
        let new_root = self.root(settings);
        let roots = self.roots(&new_root);
        let mut items = Vec::new();
        let mut skipped: Vec<SkillRoot> = Vec::new();
        for skill in &manifest.skills {
            let library = Library::new(
                &old_root.join(&skill.directory),
                &new_root.join(&skill.directory),
            );
            for (target, root) in TARGETS.into_iter().zip(&roots) {
                let step = self.step(
                    skill,
                    target,
                    &library,
                    &SyncOptions {
                        desired: &skill.targets,
                        method: settings.sync_method,
                        only_target: None,
                        adopt: false,
                        upgrade: true,
                    },
                );
                let unusable = root.status == RootStatus::Blocked
                    && (skill.targets.get(target) || skill.deployments.contains_key(target.key()));
                if unusable || step.action == Action::NotInstalled {
                    if !skipped.iter().any(|item| item.target == root.target) {
                        skipped.push(root.clone());
                    }
                    continue;
                }
                if matches!(step.action, Action::Ok | Action::Ignore | Action::Preserve) {
                    continue;
                }
                items.push(SyncItem {
                    id: Some(skill.id.clone()),
                    directory: skill.directory.clone(),
                    target: target.key().into(),
                    action: step.action,
                    detail: match step.action {
                        Action::SourceInvalid => library.digests.as_ref().err().cloned(),
                        _ => detail(&step.observed),
                    },
                });
            }
        }
        // 换设置时不顺手清理无主链接，那一步只在同步里做。
        let cleaning = *settings == manifest.settings;
        for (target, root) in TARGETS.into_iter().zip(&roots) {
            if cleaning && root.status == RootStatus::Ready {
                items.extend(self.orphan_links(&manifest, target)?.into_iter().map(
                    |(directory, to)| SyncItem {
                        id: None,
                        directory,
                        target: target.key().into(),
                        action: Action::Remove,
                        detail: Some(to),
                    },
                ));
            }
        }
        let token = format!(
            "{:x}",
            Sha256::digest(serde_json::to_vec(&(settings, &items, &skipped))?)
        );
        Ok(SyncPreview {
            items,
            skipped_targets: skipped,
            moves_library: old_root != new_root && !manifest.skills.is_empty(),
            token,
        })
    }

    /// 目标目录里指向主副本库内部、但清单里没有对应技能的链接。
    fn orphan_links(
        &self,
        manifest: &Manifest,
        target: Target,
    ) -> AppResult<Vec<(String, String)>> {
        let mut found = Vec::new();
        for entry in fs::read_dir(self.target_root(target))?.take(MAX_UNMANAGED_ENTRIES) {
            let entry = entry?;
            let directory = entry.file_name().to_string_lossy().to_string();
            if safe_name(&directory).is_err()
                || !is_link(&entry.path())
                || manifest
                    .skills
                    .iter()
                    .any(|skill| skill.directory.eq_ignore_ascii_case(&directory))
            {
                continue;
            }
            if let Ok(to) = link::target_of(&entry.path()) {
                if link::points_inside(&to, &self.private_root()) {
                    found.push((directory, to.to_string_lossy().into_owned()));
                }
            }
        }
        found.sort();
        Ok(found)
    }

    fn confirm(
        &self,
        settings: &StorageSettings,
        expected: Option<&str>,
    ) -> AppResult<SyncPreview> {
        let plan = self.preview(settings)?;
        if expected.is_some_and(|token| token != plan.token) {
            return Err(invalid(
                "预览之后技能目录发生了变化，未作任何改动，请重新预览",
            ));
        }
        Ok(plan)
    }

    /// 按当前设置同步。每一项单独提交，一项失败不影响其他项。
    pub fn resync(&self, expected: Option<&str>) -> AppResult<BatchResult> {
        let settings = self.load()?.settings;
        let plan = self.confirm(&settings, expected)?;
        let mut result = BatchResult::default();
        for root in plan.skipped_targets {
            match root.reason {
                Some(error) => result.failures.push(OperationFailure {
                    key: root.target,
                    error,
                }),
                None => result.skipped.push(root.target),
            }
        }
        for item in plan.items {
            let key = format!("{} · {}", item.directory, item.target);
            match self.resync_item(&item) {
                Ok(()) => result.completed.push(key),
                Err(error) => result.failures.push(OperationFailure {
                    key,
                    error: error.to_string(),
                }),
            }
        }
        Ok(result)
    }

    fn resync_item(&self, item: &SyncItem) -> AppResult<()> {
        let target =
            Target::parse(&item.target).ok_or_else(|| invalid("不支持的 Skill 目标工具"))?;
        let mut manifest = self.load()?;
        let Some(id) = &item.id else {
            // 预览之后可能又变了：动手前再确认一次它仍是指向主副本库的链接。
            if !self
                .orphan_links(&manifest, target)?
                .iter()
                .any(|(directory, _)| *directory == item.directory)
            {
                return Err(invalid("目标已变化，未作改动"));
            }
            return remove_entry(&self.target_root(target).join(&item.directory));
        };
        let root = self.root(&manifest.settings);
        let method = manifest.settings.sync_method;
        let skill = manifest
            .skills
            .iter_mut()
            .find(|skill| skill.id == *id)
            .ok_or_else(|| invalid("找不到 Skill"))?;
        let managed = root.join(&skill.directory);
        let desired = skill.targets.clone();
        let mut transaction = Transaction::default();
        let result = self.synchronize(
            skill,
            &managed,
            &managed,
            SyncOptions {
                desired: &desired,
                method,
                only_target: Some(target),
                adopt: false,
                upgrade: true,
            },
            &mut transaction,
        );
        self.finish(&manifest, transaction, result)
    }

    /// 更换存储位置或同步方式。全部成功才生效，任何一项失败都整体回滚。
    pub fn settings(&self, settings: StorageSettings, expected: Option<&str>) -> AppResult<()> {
        if expected.is_some() {
            self.confirm(&settings, expected)?;
        }
        let mut manifest = self.load()?;
        let old_root = self.root(&manifest.settings);
        let new_root = self.root(&settings);
        ensure_root(&old_root)?;
        ensure_root(&new_root)?;
        let moving = settings.location != manifest.settings.location;
        if moving {
            distinct(&old_root, &new_root)?;
        }
        for target in TARGETS {
            let in_use = manifest.skills.iter().any(|skill| {
                skill.targets.get(target) || skill.deployments.contains_key(target.key())
            });
            if in_use {
                distinct(&new_root, &self.target_root(target))?;
            }
        }
        let mut transaction = Transaction::default();
        let result = (|| {
            for skill in &mut manifest.skills {
                let old = old_root.join(&skill.directory);
                let new = new_root.join(&skill.directory);
                if moving {
                    if exists(&new) {
                        return Err(invalid(format!(
                            "迁移目录已存在同名内容：{}",
                            skill.directory
                        )));
                    }
                    transaction.relocate(&new, &old)?;
                    if digests(&old, Scope::All)? != digests(&new, Scope::All)? {
                        return Err(invalid("迁移期间源内容已变化"));
                    }
                }
                let desired = skill.targets.clone();
                self.synchronize(
                    skill,
                    &old,
                    &new,
                    SyncOptions {
                        desired: &desired,
                        method: settings.sync_method,
                        only_target: None,
                        adopt: false,
                        upgrade: true,
                    },
                    &mut transaction,
                )?;
                if moving {
                    transaction.replace(&old, None, SyncMethod::Copy)?;
                }
                skill.managed_path = new.to_string_lossy().into_owned();
            }
            manifest.settings = settings;
            Ok(())
        })();
        self.finish(&manifest, transaction, result)
    }
}
