use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Target {
    ClaudeCli,
    Codex,
    Antigravity,
}

pub const TARGETS: [Target; 3] = [Target::ClaudeCli, Target::Codex, Target::Antigravity];

impl Target {
    pub fn key(self) -> &'static str {
        match self {
            Self::ClaudeCli => "claude-cli",
            Self::Codex => "codex",
            Self::Antigravity => "antigravity",
        }
    }

    pub fn parse(key: &str) -> Option<Self> {
        TARGETS.into_iter().find(|target| target.key() == key)
    }

    /// Antigravity 只认真实目录：Windows 上扫描时跳过重解析点；`agy` 1.5.29 起各平台都会先解析
    /// 链接再读，指向别处的内容读不了。依据是 CC Switch 的 `app_requires_copy_sync`。
    pub fn copy_only(self) -> bool {
        self == Self::Antigravity
    }

    /// 该工具实际采用的同步方式。
    pub fn method(self, configured: SyncMethod) -> SyncMethod {
        if self.copy_only() {
            SyncMethod::Copy
        } else {
            configured
        }
    }
}

/// `default` 让旧版清单、备份和前端请求里没有的目标读成「未启用」。
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct SkillTargets {
    pub claude_cli: bool,
    pub codex: bool,
    pub antigravity: bool,
}

impl SkillTargets {
    pub fn get(&self, target: Target) -> bool {
        match target {
            Target::ClaudeCli => self.claude_cli,
            Target::Codex => self.codex,
            Target::Antigravity => self.antigravity,
        }
    }
    pub fn set(&mut self, target: Target, enabled: bool) {
        match target {
            Target::ClaudeCli => self.claude_cli = enabled,
            Target::Codex => self.codex = enabled,
            Target::Antigravity => self.antigravity = enabled,
        }
    }
}

pub(super) struct SyncOptions<'a> {
    pub(super) desired: &'a SkillTargets,
    pub(super) method: SyncMethod,
    pub(super) only_target: Option<Target>,
    /// 接管内容一致的原目录：先备份，再换成受管的链接或副本。
    pub(super) adopt: bool,
    /// 「自动」方式下把过去退回复制的副本换成链接。只在用户看过预览后的同步里做。
    pub(super) upgrade: bool,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SyncMethod {
    #[default]
    Auto,
    Symlink,
    Copy,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum StorageLocation {
    #[default]
    App,
    Agents,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageSettings {
    pub location: StorageLocation,
    pub sync_method: SyncMethod,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillRepo {
    pub host: String,
    pub owner: String,
    pub name: String,
    #[serde(default)]
    pub branch: String,
    pub enabled: bool,
}

impl SkillRepo {
    pub fn key(&self) -> String {
        format!("{}/{}/{}@{}", self.host, self.owner, self.name, self.branch)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillSource {
    pub repo: SkillRepo,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Deployment {
    #[serde(default)]
    pub root: Option<std::path::PathBuf>,
    pub method: SyncMethod,
    pub hash: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub secure_hash: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedSkill {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub directory: String,
    pub managed_path: String,
    #[serde(default)]
    pub targets: SkillTargets,
    #[serde(default)]
    pub external_targets: SkillTargets,
    pub content_hash: String,
    pub updated_at: u64,
    #[serde(default)]
    pub installed_at: u64,
    #[serde(default)]
    pub source: Option<SkillSource>,
    #[serde(default)]
    pub readme_url: Option<String>,
    #[serde(default)]
    pub deployments: BTreeMap<String, Deployment>,
    #[serde(default)]
    pub local_modified: bool,
    #[serde(default)]
    pub sync_errors: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnmanagedSkill {
    pub directory: String,
    pub name: String,
    pub description: Option<String>,
    pub found_in: Vec<String>,
    pub path: String,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RootStatus {
    Ready,
    /// 工具已安装，技能目录还没建，同步时创建。
    Missing,
    /// 连工具的配置目录都没有。
    NotInstalled,
    /// 目录本身是链接、与主副本重叠，或与另一个工具共用。
    Blocked,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillRoot {
    pub target: String,
    pub path: String,
    pub status: RootStatus,
    pub reason: Option<String>,
    /// 能否为它启用技能
    pub available: bool,
    pub copy_only: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillCatalog {
    pub skills: Vec<ManagedSkill>,
    pub unmanaged: Vec<UnmanagedSkill>,
    pub roots: Vec<SkillRoot>,
    pub settings: StorageSettings,
    pub storage_path: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub version: u32,
    #[serde(default)]
    pub skills: Vec<ManagedSkill>,
    #[serde(default)]
    pub settings: StorageSettings,
    #[serde(default = "default_repos")]
    pub repos: Vec<SkillRepo>,
}

fn default_repos() -> Vec<SkillRepo> {
    [("anthropics", "skills"), ("vercel-labs", "skills")]
        .into_iter()
        .map(|(owner, name)| SkillRepo {
            host: "github.com".into(),
            owner: owner.into(),
            name: name.into(),
            branch: String::new(),
            enabled: true,
        })
        .collect()
}

impl Default for Manifest {
    fn default() -> Self {
        Self {
            version: 2,
            skills: Vec::new(),
            settings: StorageSettings::default(),
            repos: default_repos(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoverableSkill {
    pub key: String,
    pub name: String,
    pub description: Option<String>,
    pub directory: String,
    pub source: SkillSource,
    pub readme_url: String,
    pub installs: Option<u64>,
    #[serde(default)]
    pub search_hint: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationFailure {
    pub key: String,
    pub error: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryResult {
    pub skills: Vec<DiscoverableSkill>,
    pub failures: Vec<OperationFailure>,
    pub total_count: usize,
    pub cached: bool,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchResult {
    pub completed: Vec<String>,
    pub skipped: Vec<String>,
    pub failures: Vec<OperationFailure>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub id: String,
    pub current_hash: String,
    pub remote_hash: String,
    pub available: bool,
    pub local_modified: bool,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub updates: Vec<UpdateInfo>,
    pub failures: Vec<OperationFailure>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    pub backup_id: String,
    pub created_at: u64,
    pub reason: String,
    pub skill: ManagedSkill,
    pub hash: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupList {
    pub backups: Vec<BackupEntry>,
    pub failures: Vec<OperationFailure>,
}

/// 一次同步里要做的一件事。`id` 为空表示目标目录里指向主副本库、但清单里没有对应技能的链接。
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncItem {
    pub id: Option<String>,
    pub directory: String,
    pub target: String,
    pub action: super::plan::Action,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPreview {
    pub items: Vec<SyncItem>,
    pub skipped_targets: Vec<SkillRoot>,
    /// 主副本会搬到新位置
    pub moves_library: bool,
    /// 预览内容的指纹。执行时带回来，目录在此期间变过就拒绝执行。
    pub token: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UninstallResult {
    /// 主副本和各目标副本都已不存在时没有可备份的内容。
    pub backup_path: Option<String>,
    pub preserved_targets: Vec<String>,
}
