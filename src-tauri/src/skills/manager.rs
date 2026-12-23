use super::files::*;
use super::model::*;
use super::ownership::{explain, Library};
use super::plan::{Action, Observed};
use crate::error::AppResult;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

const MAX_BACKUPS: usize = 100;
const MAX_BACKUP_TOTAL: u64 = 2 * 1024 * 1024 * 1024;
const MAX_BACKUP_SCAN_ENTRIES: usize = 100_000;
const MAX_MANIFEST_BYTES: u64 = 16 * 1024 * 1024;

fn directory_size(
    path: &Path,
    total: &mut u64,
    scanned: &mut usize,
    depth: usize,
) -> AppResult<()> {
    if depth > 40 {
        return Err(invalid("备份目录层级超过限制"));
    }
    if is_link(path) {
        return Err(invalid("备份目录不允许符号链接或重解析点"));
    }
    for entry in fs::read_dir(path)? {
        *scanned = scanned.saturating_add(1);
        if *scanned > MAX_BACKUP_SCAN_ENTRIES {
            return Err(invalid("备份目录条目超过扫描限制"));
        }
        let entry = entry?;
        let metadata = fs::symlink_metadata(entry.path())?;
        if is_link(&entry.path()) {
            return Err(invalid("备份目录不允许符号链接或重解析点"));
        }
        if metadata.is_dir() {
            directory_size(&entry.path(), total, scanned, depth + 1)?;
        } else if metadata.is_file() {
            *total = total
                .checked_add(metadata.len())
                .ok_or_else(|| invalid("备份总大小超出限制"))?;
        }
    }
    Ok(())
}

fn backup_usage(root: &Path) -> AppResult<(usize, u64)> {
    if !exists(root) {
        return Ok((0, 0));
    }
    let mut count = 0;
    let mut total = 0;
    let mut scanned = 0;
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            directory_size(&entry.path(), &mut total, &mut scanned, 0)?;
            continue;
        }
        count += 1;
        if count >= MAX_BACKUPS {
            return Ok((count, total));
        }
        directory_size(&entry.path(), &mut total, &mut scanned, 0)?;
    }
    Ok((count, total))
}

/// 技能从哪里来。
#[derive(Default)]
struct Origin {
    source: Option<SkillSource>,
    readme_url: Option<String>,
    /// 恢复备份时沿用的内容基准，用来继续识别本地修改
    baseline: Option<String>,
}

pub struct Manager {
    pub data: PathBuf,
    pub home: PathBuf,
    claude: PathBuf,
    codex: PathBuf,
    antigravity: PathBuf,
}

impl Manager {
    pub fn new() -> AppResult<Self> {
        let sandbox_home = std::env::var_os("SYNAROUTE_SKILLS_HOME")
            .filter(|value| !value.is_empty())
            .map(PathBuf::from);
        let home = sandbox_home
            .clone()
            .or_else(dirs::home_dir)
            .ok_or_else(|| invalid("无法定位用户主目录"))?;
        let data = crate::store::data_dir::app_data_dir()?;
        let overrides = |variable| {
            sandbox_home
                .is_none()
                .then(|| std::env::var_os(variable))
                .flatten()
        };
        Self::with_roots(
            data,
            home,
            overrides("CLAUDE_CONFIG_DIR"),
            overrides("CODEX_HOME"),
        )
    }

    pub(super) fn with_roots(
        data: PathBuf,
        home: PathBuf,
        claude: Option<std::ffi::OsString>,
        codex: Option<std::ffi::OsString>,
    ) -> AppResult<Self> {
        let claude =
            crate::client_dirs::resolve("CLAUDE_CONFIG_DIR", claude, || Ok(home.join(".claude")))?;
        let codex = crate::client_dirs::resolve("CODEX_HOME", codex, || Ok(home.join(".codex")))?;
        if claude == codex
            || (claude.exists()
                && codex.exists()
                && claude.canonicalize()? == codex.canonicalize()?)
        {
            return Err(invalid("两个客户端不能共用同一个 Skill 目标目录"));
        }
        // Antigravity 没有改配置目录的环境变量。CLI 与编辑器共用这个位置，三个平台相同。
        let antigravity = home.join(".gemini").join("config");
        Ok(Self {
            data,
            home,
            claude,
            codex,
            antigravity,
        })
    }

    pub fn target_root(&self, target: Target) -> PathBuf {
        match target {
            Target::ClaudeCli => &self.claude,
            Target::Codex => &self.codex,
            Target::Antigravity => &self.antigravity,
        }
        .join("skills")
    }

    /// 没有环境变量覆盖时的位置。早期部署记录不带目录，按它理解。
    fn default_target_root(&self, target: Target) -> PathBuf {
        match target {
            Target::ClaudeCli => self.home.join(".claude"),
            Target::Codex => self.home.join(".codex"),
            Target::Antigravity => self.antigravity.clone(),
        }
        .join("skills")
    }

    pub fn root(&self, settings: &StorageSettings) -> PathBuf {
        match settings.location {
            StorageLocation::App => self.data.join("skills"),
            StorageLocation::Agents => self.home.join(".agents").join("skills"),
        }
    }

    pub fn load(&self) -> AppResult<Manifest> {
        check_ancestors(&self.data.join("skills.json"))?;
        let path = self.data.join("skills.json");
        if !exists(&path) {
            return Ok(Manifest::default());
        }
        if fs::metadata(&path)?.len() > MAX_MANIFEST_BYTES {
            return Err(invalid("Skills 清单过大"));
        }
        let mut bytes = Vec::new();
        fs::File::open(&path)?
            .take(MAX_MANIFEST_BYTES + 1)
            .read_to_end(&mut bytes)?;
        if bytes.len() as u64 > MAX_MANIFEST_BYTES {
            return Err(invalid("Skills 清单过大"));
        }
        let mut manifest: Manifest = serde_json::from_slice(&bytes)?;
        if manifest.version > 2 {
            return Err(invalid("Skills 清单版本过新"));
        }
        let mut names = BTreeSet::new();
        let mut ids = BTreeSet::new();
        for skill in &mut manifest.skills {
            safe_name(&skill.directory)?;
            if !names.insert(skill.directory.to_lowercase()) || !ids.insert(skill.id.clone()) {
                return Err(invalid("Skills 清单存在重复项"));
            }
            if manifest.version == 1 {
                for target in TARGETS {
                    if skill.targets.get(target) && !skill.external_targets.get(target) {
                        skill.deployments.insert(
                            target.key().into(),
                            Deployment {
                                root: None,
                                method: SyncMethod::Copy,
                                hash: skill.content_hash.clone(),
                                secure_hash: None,
                            },
                        );
                    }
                }
                skill.installed_at = skill.updated_at;
            }
            for target in TARGETS {
                let default = self.default_target_root(target);
                let root = self.target_root(target);
                if skill
                    .deployments
                    .get(target.key())
                    .is_some_and(|deployment| deployment.root.as_ref().unwrap_or(&default) != &root)
                {
                    skill.deployments.remove(target.key());
                    skill
                        .external_targets
                        .set(target, exists(&root.join(&skill.directory)));
                }
            }
            skill.managed_path = self
                .root(&manifest.settings)
                .join(&skill.directory)
                .to_string_lossy()
                .into_owned();
        }
        manifest.version = 2;
        Ok(manifest)
    }

    pub fn save(&self, manifest: &Manifest) -> AppResult<()> {
        ensure_root(&self.data)?;
        check_ancestors(&self.data.join("skills.json"))?;
        let bytes = serde_json::to_vec_pretty(manifest)?;
        if bytes.len() as u64 > MAX_MANIFEST_BYTES {
            return Err(invalid("Skills 清单超过 16 MiB 限制"));
        }
        crate::secret::atomic_write(&self.data.join("skills.json"), &bytes)
    }

    pub fn catalog(&self) -> AppResult<SkillCatalog> {
        let mut manifest = self.load()?;
        let root = self.root(&manifest.settings);
        let roots = self.roots(&root);
        let mut warnings = Vec::new();
        for skill in &mut manifest.skills {
            let managed = root.join(&skill.directory);
            skill.sync_errors.clear();
            let library = Library::new(&managed, &managed);
            match &library.digests {
                Ok(content) => {
                    skill.local_modified = content.plain != skill.content_hash
                        && !content_matches(&managed, &skill.content_hash).unwrap_or(false);
                }
                Err(error) => {
                    skill.local_modified = true;
                    skill.sync_errors.insert("source".into(), error.clone());
                }
            }
            for (target, state) in TARGETS.into_iter().zip(&roots) {
                if !skill.targets.get(target) {
                    continue;
                }
                let step = self.step(
                    skill,
                    target,
                    &library,
                    &SyncOptions {
                        desired: &skill.targets,
                        method: manifest.settings.sync_method,
                        only_target: None,
                        adopt: false,
                        upgrade: false,
                    },
                );
                let problem = match step.action {
                    _ if state.reason.is_some() => state.reason.clone(),
                    Action::Create => Some("目标副本缺失，请重新同步".into()),
                    Action::UnmanagedDir if skill.external_targets.get(target) => {
                        Some("原目录内容与主副本不同".into())
                    }
                    // 主副本的问题上面已经报过一次
                    Action::SourceInvalid => None,
                    action if action.is_conflict() || action == Action::NotInstalled => {
                        Some(explain(target, action, &step.observed))
                    }
                    _ => None,
                };
                if let Some(problem) = problem {
                    skill.sync_errors.insert(target.key().into(), problem);
                }
            }
        }
        let mut unmanaged = Vec::new();
        for target in TARGETS {
            let target_root = self.target_root(target);
            if !exists(&target_root) {
                continue;
            }
            let scan = (|| -> AppResult<()> {
                check_ancestors(&target_root)?;
                let mut entry_count = 0;
                for entry in fs::read_dir(&target_root)? {
                    entry_count += 1;
                    if entry_count > MAX_UNMANAGED_ENTRIES {
                        warnings.push(format!(
                            "{}: 目标目录条目超过 {}，已停止扫描",
                            target.key(),
                            MAX_UNMANAGED_ENTRIES
                        ));
                        break;
                    }
                    let entry = entry?;
                    let directory = entry.file_name().to_string_lossy().to_string();
                    if safe_name(&directory).is_err()
                        || !entry.file_type()?.is_dir()
                        || is_link(&entry.path())
                        || manifest
                            .skills
                            .iter()
                            .any(|skill| skill.directory.eq_ignore_ascii_case(&directory))
                    {
                        continue;
                    }
                    if let Ok((name, description)) = metadata(&entry.path()) {
                        unmanaged.push(UnmanagedSkill {
                            directory,
                            name,
                            description,
                            found_in: vec![target.key().into()],
                            path: entry.path().to_string_lossy().into_owned(),
                        });
                    }
                }
                Ok(())
            })();
            if let Err(error) = scan {
                warnings.push(format!("{}: {error}", target.key()));
            }
        }
        unmanaged.sort_by(|left, right| left.path.cmp(&right.path));
        Ok(SkillCatalog {
            skills: manifest.skills,
            unmanaged,
            roots,
            settings: manifest.settings,
            storage_path: root.to_string_lossy().into_owned(),
            warnings,
        })
    }

    pub(super) fn finish(
        &self,
        manifest: &Manifest,
        transaction: Transaction,
        result: AppResult<()>,
    ) -> AppResult<()> {
        match result.and_then(|_| self.save(manifest)) {
            Ok(()) => {
                transaction.commit();
                Ok(())
            }
            Err(error) => Err(transaction.fail(error)),
        }
    }

    pub fn install(
        &self,
        source_path: &Path,
        directory: &str,
        targets: SkillTargets,
        source: Option<SkillSource>,
        readme_url: Option<String>,
    ) -> AppResult<ManagedSkill> {
        let origin = Origin {
            source,
            readme_url,
            baseline: None,
        };
        self.install_from(source_path, directory, targets, origin, false)
    }

    /// 导入目录。`adopt` 为真时，启用的工具里内容一致的原目录先备份再换成受管的链接或副本；
    /// 要导入的目录本身就在某个工具里时，同时启用那个工具。
    pub fn import(
        &self,
        source_path: &Path,
        mut targets: SkillTargets,
        adopt: bool,
    ) -> AppResult<ManagedSkill> {
        check_ancestors(source_path)?;
        let directory = source_path
            .file_name()
            .ok_or_else(|| invalid("Skill 目录名不能为空"))?
            .to_string_lossy()
            .to_string();
        let mut home = None;
        if adopt {
            for target in TARGETS {
                if same_place(source_path, &self.target_root(target).join(&directory))? {
                    targets.set(target, true);
                    home = Some(target);
                }
            }
        }
        // 多个工具里有同一个技能：第一份已经导入，后面内容相同的只需接管。
        if let (Some(target), Some((skill, true))) = (home, self.imported(source_path, &directory)?)
        {
            self.adopt(&skill.id, target.key())?;
            return Ok(skill);
        }
        self.install_from(source_path, &directory, targets, Origin::default(), adopt)
    }

    /// 清单里的同名技能，以及它的主副本与 `source_path` 内容是否相同。
    fn imported(
        &self,
        source_path: &Path,
        directory: &str,
    ) -> AppResult<Option<(ManagedSkill, bool)>> {
        let found = self
            .load()?
            .skills
            .into_iter()
            .find(|skill| skill.directory.eq_ignore_ascii_case(directory));
        Ok(match found {
            Some(skill) => {
                // 两边都读不了时不能算相同
                let same = secure_hash(Path::new(&skill.managed_path))
                    .is_ok_and(|ours| secure_hash(source_path).is_ok_and(|theirs| ours == theirs));
                Some((skill, same))
            }
            None => None,
        })
    }

    /// 逐个导入，一个失败不影响其他。已经导入过且内容相同的跳过。
    pub fn import_all(
        &self,
        paths: &[PathBuf],
        targets: &SkillTargets,
        adopt: bool,
    ) -> BatchResult {
        let mut result = BatchResult::default();
        for path in paths {
            let key = path.to_string_lossy().into_owned();
            let name = path.file_name().unwrap_or_default().to_string_lossy();
            let outcome = self
                .imported(path, &name)
                .and_then(|existing| match existing {
                    Some((_, true)) if !adopt => Ok(false),
                    Some((skill, false)) => Err(invalid(format!(
                        "已有同名但内容不同的 Skill：{}",
                        skill.managed_path
                    ))),
                    _ => self.import(path, targets.clone(), adopt).map(|_| true),
                });
            match outcome {
                Ok(true) => result.completed.push(key),
                Ok(false) => result.skipped.push(key),
                Err(error) => result.failures.push(OperationFailure {
                    key,
                    error: error.to_string(),
                }),
            }
        }
        result
    }

    fn install_from(
        &self,
        source_path: &Path,
        directory: &str,
        targets: SkillTargets,
        origin: Origin,
        adopt: bool,
    ) -> AppResult<ManagedSkill> {
        safe_name(directory)?;
        validate_skill(source_path)?;
        let mut manifest = self.load()?;
        let root = self.root(&manifest.settings);
        ensure_root(&root)?;
        let destination = root.join(directory);
        if exists(&destination)
            || manifest
                .skills
                .iter()
                .any(|skill| skill.directory.eq_ignore_ascii_case(directory))
        {
            return Err(invalid(format!("已存在同名 Skill：{directory}")));
        }
        let (name, description) = metadata(source_path)?;
        let source_hash = hash(source_path)?;
        let mut skill = ManagedSkill {
            id: uuid::Uuid::new_v4().to_string(),
            name,
            description,
            directory: directory.into(),
            managed_path: destination.to_string_lossy().into_owned(),
            targets: SkillTargets::default(),
            external_targets: SkillTargets::default(),
            content_hash: origin.baseline.unwrap_or_else(|| source_hash.clone()),
            updated_at: now(),
            installed_at: now(),
            source: origin.source,
            readme_url: origin.readme_url,
            deployments: BTreeMap::new(),
            local_modified: false,
            sync_errors: BTreeMap::new(),
        };
        let mut transaction = Transaction::default();
        let result = (|| {
            transaction.replace(&destination, Some(source_path), SyncMethod::Copy)?;
            if hash(&destination)? != source_hash {
                return Err(invalid("导入期间源文件发生变化，请重试"));
            }
            self.synchronize(
                &mut skill,
                &destination,
                &destination,
                SyncOptions {
                    desired: &targets,
                    method: manifest.settings.sync_method,
                    only_target: None,
                    adopt,
                    upgrade: false,
                },
                &mut transaction,
            )?;
            manifest.skills.push(skill.clone());
            Ok(())
        })();
        self.finish(&manifest, transaction, result)?;
        Ok(skill)
    }

    pub fn set_target(&self, id: &str, target: &str, enabled: bool) -> AppResult<()> {
        self.change_target(id, target, enabled, false)
    }

    /// 接管某个工具里内容一致的原目录：先备份，再换成受管的链接或副本。
    pub fn adopt(&self, id: &str, target: &str) -> AppResult<()> {
        self.change_target(id, target, true, true)
    }

    fn change_target(&self, id: &str, target: &str, enabled: bool, adopt: bool) -> AppResult<()> {
        let target = Target::parse(target).ok_or_else(|| invalid("不支持的 Skill 目标工具"))?;
        let mut manifest = self.load()?;
        let root = self.root(&manifest.settings);
        let skill = manifest
            .skills
            .iter_mut()
            .find(|skill| skill.id == id)
            .ok_or_else(|| invalid("找不到 Skill"))?;
        let managed = root.join(&skill.directory);
        let mut desired = skill.targets.clone();
        desired.set(target, enabled);
        let mut transaction = Transaction::default();
        let result = self.synchronize(
            skill,
            &managed,
            &managed,
            SyncOptions {
                desired: &desired,
                method: manifest.settings.sync_method,
                only_target: Some(target),
                adopt,
                upgrade: false,
            },
            &mut transaction,
        );
        self.finish(&manifest, transaction, result)
    }

    pub fn backup(
        &self,
        skill: &ManagedSkill,
        managed: &Path,
        reason: &str,
    ) -> AppResult<BackupEntry> {
        let root = self.data.join("skill-backups");
        ensure_root(&root)?;
        let (backup_count, backup_total) = backup_usage(&root)?;
        if backup_count >= MAX_BACKUPS {
            return Err(invalid(format!("备份数量已达到上限（{} 个）", MAX_BACKUPS)));
        }
        let mut source_size = 0u64;
        for file in files_within(managed, Scope::All)? {
            source_size = source_size
                .checked_add(fs::metadata(file)?.len())
                .ok_or_else(|| invalid("Skill 备份大小超出限制"))?;
        }
        if backup_total.saturating_add(source_size) > MAX_BACKUP_TOTAL {
            return Err(invalid("备份总容量已达到 2 GiB 上限，请先删除旧备份"));
        }
        let backup_id = format!("{}-{}", now(), uuid::Uuid::new_v4());
        let staging = tempfile::Builder::new()
            .prefix(".backup-")
            .tempdir_in(&root)?;
        copy_skill(managed, &staging.path().join("skill"), Scope::All)?;
        let mut skill_total = 0;
        directory_size(&staging.path().join("skill"), &mut skill_total, &mut 0, 0)?;
        if backup_total.saturating_add(skill_total) > MAX_BACKUP_TOTAL {
            return Err(invalid("备份总容量已达到 2 GiB 上限，请先删除旧备份"));
        }
        let entry = BackupEntry {
            backup_id,
            created_at: now(),
            reason: reason.into(),
            skill: skill.clone(),
            hash: digests(&staging.path().join("skill"), Scope::All)?.secure,
        };
        fs::write(
            staging.path().join("meta.json"),
            serde_json::to_vec_pretty(&entry)?,
        )?;
        fs::rename(staging.path(), root.join(&entry.backup_id))?;
        Ok(entry)
    }

    pub fn uninstall(&self, id: &str) -> AppResult<UninstallResult> {
        let mut manifest = self.load()?;
        let index = manifest
            .skills
            .iter()
            .position(|skill| skill.id == id)
            .ok_or_else(|| invalid("找不到 Skill"))?;
        let skill = manifest.skills[index].clone();
        let managed = self.root(&manifest.settings).join(&skill.directory);
        let library = Library::new(&managed, &managed);
        let mut present = Vec::new();
        let mut deployed_copy = None;
        for target in TARGETS {
            let observed = self.verify(&skill, target, &library)?;
            if matches!(observed, Observed::Dir { owned: true, .. }) {
                deployed_copy = Some(self.target_root(target).join(&skill.directory));
            }
            present.push((target, observed));
        }
        // 主副本被删掉的技能也要能卸载：有受管副本就备份副本，都没有就没有可备份的内容。
        let content = if exists(&managed) {
            Some(managed.clone())
        } else {
            deployed_copy
        };
        let backup = content
            .map(|content| self.backup(&skill, &content, "uninstall"))
            .transpose()?;
        let mut transaction = Transaction::default();
        let mut preserved = Vec::new();
        let result = (|| {
            for (target, observed) in present {
                match observed {
                    Observed::Absent => {}
                    Observed::LinkOwn | Observed::LinkStale | Observed::Dir { owned: true, .. } => {
                        let destination = self.target_root(target).join(&skill.directory);
                        transaction.replace(&destination, None, SyncMethod::Copy)?;
                    }
                    _ => preserved.push(target.key().into()),
                }
            }
            if exists(&managed) {
                transaction.replace(&managed, None, SyncMethod::Copy)?;
            }
            manifest.skills.remove(index);
            Ok(())
        })();
        self.finish(&manifest, transaction, result)?;
        Ok(UninstallResult {
            backup_path: backup.map(|backup| {
                self.data
                    .join("skill-backups")
                    .join(backup.backup_id)
                    .to_string_lossy()
                    .into_owned()
            }),
            preserved_targets: preserved,
        })
    }

    pub fn update(&self, expected: &ManagedSkill, source_path: &Path) -> AppResult<()> {
        let mut manifest = self.load()?;
        let root = self.root(&manifest.settings);
        let skill = manifest
            .skills
            .iter_mut()
            .find(|skill| skill.id == expected.id)
            .ok_or_else(|| invalid("Skill 已被卸载"))?;
        let managed = root.join(&skill.directory);
        if skill.source != expected.source
            || skill.content_hash != expected.content_hash
            || !content_matches(&managed, &skill.content_hash)?
        {
            return Err(invalid("Skill 来源或本地内容已变化，更新未覆盖本地修改"));
        }
        let library = Library::new(&managed, &managed);
        for target in TARGETS {
            let observed = self.verify(skill, target, &library)?;
            let copy = self.target_root(target).join(&skill.directory);
            let record = skill.deployments.get_mut(target.key());
            if let (Observed::Dir { owned: true, .. }, Some(record)) = (observed, record) {
                // 有些记录靠「仍与主副本一致」证明归属，主副本换掉之前先补成独立的凭据，口径不变。
                let proof = match digests(&copy, Scope::All) {
                    Ok(all) if all.plain == record.hash => all,
                    _ => digests(&copy, Scope::Content)?,
                };
                record.hash = proof.plain;
                record.secure_hash = Some(proof.secure);
            }
        }
        if content_matches(source_path, &skill.content_hash)? {
            return Ok(());
        }
        let next_hash = hash(source_path)?;
        let (name, description) = metadata(source_path)?;
        self.backup(skill, &managed, "update")?;
        let desired = skill.targets.clone();
        let mut transaction = Transaction::default();
        let result = (|| {
            transaction.replace(&managed, Some(source_path), SyncMethod::Copy)?;
            self.synchronize(
                skill,
                &managed,
                &managed,
                SyncOptions {
                    desired: &desired,
                    method: manifest.settings.sync_method,
                    only_target: None,
                    adopt: false,
                    upgrade: false,
                },
                &mut transaction,
            )?;
            skill.content_hash = next_hash;
            skill.name = name;
            skill.description = description;
            Ok(())
        })();
        self.finish(&manifest, transaction, result)
    }

    fn read_backup(&self, id: &str) -> AppResult<BackupEntry> {
        safe_name(id)?;
        let root = self.data.join("skill-backups").join(id);
        check_ancestors(&root.join("meta.json"))?;
        if fs::metadata(root.join("meta.json"))?.len() > 1024 * 1024 {
            return Err(invalid("备份元数据过大"));
        }
        let bytes = fs::read(root.join("meta.json"))?;
        let entry: BackupEntry = match serde_json::from_slice(&bytes) {
            Ok(entry) => entry,
            Err(_) => {
                let skill: ManagedSkill = serde_json::from_slice(&bytes)?;
                BackupEntry {
                    backup_id: id.into(),
                    created_at: skill.updated_at,
                    reason: "legacy".into(),
                    hash: digests(&root.join("skill"), Scope::All)?.plain,
                    skill,
                }
            }
        };
        if entry.backup_id != id {
            return Err(invalid("备份标识与目录不符"));
        }
        safe_name(&entry.skill.directory)?;
        if let Some(source) = &entry.skill.source {
            super::remote::validate_repo(&source.repo)?;
            relative_path(&source.path)?;
        }
        let content = digests(&root.join("skill"), Scope::All)?;
        if content.secure != entry.hash && content.plain != entry.hash {
            return Err(invalid("备份内容校验失败"));
        }
        Ok(entry)
    }

    pub fn backups(&self) -> AppResult<BackupList> {
        let root = self.data.join("skill-backups");
        check_ancestors(&root)?;
        let mut result = BackupList {
            backups: Vec::new(),
            failures: Vec::new(),
        };
        if !exists(&root) {
            return Ok(result);
        }
        for entry in fs::read_dir(root)? {
            let entry = entry?;
            let id = entry.file_name().to_string_lossy().to_string();
            if id.starts_with('.') {
                continue;
            }
            match self.read_backup(&id) {
                Ok(backup) => result.backups.push(backup),
                Err(error) => result.failures.push(OperationFailure {
                    key: id,
                    error: error.to_string(),
                }),
            }
        }
        result
            .backups
            .sort_by_key(|entry| std::cmp::Reverse(entry.created_at));
        Ok(result)
    }

    pub fn restore(&self, id: &str, targets: SkillTargets) -> AppResult<()> {
        let backup = self.read_backup(id)?;
        let content = self.data.join("skill-backups").join(id).join("skill");
        // 备份内容与基准一致时用新口径重算；不一致说明有本地修改，沿用原基准才能继续识别。
        let baseline = (backup.skill.source.is_some()
            && !content_matches(&content, &backup.skill.content_hash)?)
        .then(|| backup.skill.content_hash.clone());
        let origin = Origin {
            source: backup.skill.source,
            readme_url: backup.skill.readme_url,
            baseline,
        };
        self.install_from(&content, &backup.skill.directory, targets, origin, false)?;
        Ok(())
    }

    pub fn delete_backup(&self, id: &str) -> AppResult<()> {
        self.read_backup(id)?;
        let path = self.data.join("skill-backups").join(id);
        check_ancestors(&path)?;
        fs::remove_dir_all(path)?;
        Ok(())
    }

    pub fn save_repo(
        &self,
        repo: SkillRepo,
        previous_key: Option<String>,
    ) -> AppResult<Vec<SkillRepo>> {
        super::remote::validate_repo(&repo)?;
        let mut manifest = self.load()?;
        if let Some(key) = previous_key {
            manifest.repos.retain(|item| item.key() != key);
        }
        manifest.repos.retain(|item| item.key() != repo.key());
        if manifest.repos.len() >= 50 {
            return Err(invalid("最多配置 50 个 Skill 仓库"));
        }
        manifest.repos.push(repo);
        self.save(&manifest)?;
        Ok(manifest.repos)
    }

    pub fn remove_repo(&self, key: &str) -> AppResult<Vec<SkillRepo>> {
        let mut manifest = self.load()?;
        manifest.repos.retain(|repo| repo.key() != key);
        self.save(&manifest)?;
        Ok(manifest.repos)
    }
}
