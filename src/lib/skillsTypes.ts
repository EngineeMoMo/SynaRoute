export type SkillTarget = "claude-cli" | "codex";

export interface SkillTargets {
  claudeCli: boolean;
  codex: boolean;
}

export interface ManagedSkill {
  id: string;
  name: string;
  description?: string | null;
  directory: string;
  managedPath: string;
  targets: SkillTargets;
  externalTargets: SkillTargets;
  contentHash: string;
  updatedAt: number;
  installedAt: number;
  source: SkillSource | null;
  readmeUrl: string | null;
  deployments: Partial<Record<SkillTarget, { method: SkillSyncMethod; hash: string }>>;
  localModified: boolean;
  syncErrors: Record<string, string>;
}

export interface UnmanagedSkill {
  directory: string;
  name: string;
  description?: string | null;
  foundIn: SkillTarget[];
  path: string;
}

export interface SkillRoot {
  target: SkillTarget;
  path: string;
}

export interface SkillCatalog {
  skills: ManagedSkill[];
  unmanaged: UnmanagedSkill[];
  roots: SkillRoot[];
  settings: SkillStorageSettings;
  storagePath: string;
  warnings: string[];
}

export interface SkillUninstallResult {
  backupPath?: string;
  preservedTargets: SkillTarget[];
}

export type SkillSyncMethod = "auto" | "symlink" | "copy";
export interface SkillStorageSettings { location: "app" | "agents"; syncMethod: SkillSyncMethod }
export interface SkillRepo { host: string; owner: string; name: string; branch: string; enabled: boolean }
export interface SkillSource { repo: SkillRepo; path: string }
export interface DiscoverableSkill {
  key: string;
  name: string;
  description: string | null;
  directory: string;
  source: SkillSource;
  readmeUrl: string;
  installs: number | null;
  searchHint: boolean;
}
export interface SkillFailure { key: string; error: string }
export interface SkillDiscoveryResult {
  skills: DiscoverableSkill[];
  failures: SkillFailure[];
  totalCount: number;
  cached: boolean;
}
export interface SkillBatchResult { completed: string[]; skipped: string[]; failures: SkillFailure[] }
export interface SkillUpdateInfo { id: string; currentHash: string; remoteHash: string; available: boolean; localModified: boolean }
export interface SkillUpdateCheckResult { updates: SkillUpdateInfo[]; failures: SkillFailure[] }
export interface SkillBackupEntry { backupId: string; createdAt: number; reason: string; skill: ManagedSkill; hash: string }
export interface SkillBackupList { backups: SkillBackupEntry[]; failures: SkillFailure[] }
