use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Target {
    ClaudeCli,
    Codex,
}

pub const TARGETS: [Target; 2] = [Target::ClaudeCli, Target::Codex];

impl Target {
    pub fn key(self) -> &'static str {
        match self {
            Self::ClaudeCli => "claude-cli",
            Self::Codex => "codex",
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillTargets {
    pub claude_cli: bool,
    pub codex: bool,
}

impl SkillTargets {
    pub fn get(&self, target: Target) -> bool {
        match target {
            Target::ClaudeCli => self.claude_cli,
            Target::Codex => self.codex,
        }
    }
    pub fn set(&mut self, target: Target, enabled: bool) {
        match target {
            Target::ClaudeCli => self.claude_cli = enabled,
            Target::Codex => self.codex = enabled,
        }
    }
}

pub(super) struct SyncOptions<'a> {
    pub(super) desired: &'a SkillTargets,
    pub(super) method: SyncMethod,
    pub(super) only_target: Option<Target>,
    pub(super) force_replace: bool,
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

#[derive(Debug, Clone, Serialize)]
pub struct SkillRoot {
    pub target: String,
    pub path: String,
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UninstallResult {
    pub backup_path: String,
    pub preserved_targets: Vec<String>,
}
