export type SkillTarget = "claude-cli" | "codex" | "antigravity";

export interface SkillTargets {
  claudeCli: boolean;
  codex: boolean;
  antigravity: boolean;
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
  status: "ready" | "missing" | "notInstalled" | "blocked";
  /** 不能使用的原因，只在 blocked 时有 */
  reason: string | null;
  /** 能否为它启用技能 */
  available: boolean;
  /** 只认真实目录，始终用复制 */
  copyOnly: boolean;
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
  /** 主副本和各目标副本都已不存在时没有可备份的内容 */
  backupPath: string | null;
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

export type SkillSyncAction =
  | "ok" | "ignore" | "create" | "update" | "adopt" | "preserve" | "record" | "forget" | "remove"
  | "externalLink" | "unmanagedDir" | "modifiedCopy" | "unreadableDir" | "occupiedByFile" | "gitRepository" | "sourceInvalid" | "notInstalled";
export interface SkillSyncItem { id: string | null; directory: string; target: SkillTarget; action: SkillSyncAction; detail: string | null }
export interface SkillSyncPreview {
  items: SkillSyncItem[];
  skippedTargets: SkillRoot[];
  movesLibrary: boolean;
  /** 执行时原样带回，目录在预览之后变过就会被拒绝 */
  token: string;
}

export type SkillIssueCode =
  | "sourceInvalid" | "nameMismatch" | "rootBlocked" | "brokenLink" | "conflict" | "linkInCopyTarget"
  | "outOfSync" | "duplicate" | "sharedLibrary" | "unlisted" | "leftover" | "staleRecord";
export interface SkillIssue {
  code: SkillIssueCode;
  severity: "error" | "warning";
  target: string | null;
  directory: string | null;
  action: SkillSyncAction | null;
  detail: string | null;
}
export interface SkillEntry { target: SkillTarget; name: string; kind: "directory" | "link" | "brokenLink" | "file"; managed: boolean; linkTo: string | null }
export interface SkillDoctorReport {
  issues: SkillIssue[];
  entries: SkillEntry[];
  sharedNames: { name: string; targets: SkillTarget[]; same: boolean | null }[];
}
