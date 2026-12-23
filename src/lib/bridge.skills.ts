import type { SkillCatalog, SkillTarget, SkillTargets, SkillUninstallResult, SkillRepo, SkillDiscoveryResult, DiscoverableSkill, SkillBatchResult, SkillUpdateCheckResult, SkillStorageSettings, SkillBackupList, SkillSyncPreview, SkillDoctorReport } from "./skillsTypes";
import { mockBridge } from "./mockData";

export function createSkillsApi(call: <Result>(command: string, args: Record<string, unknown> | undefined, mock: () => Promise<Result> | Result) => Promise<Result>) {
  return {
  getSkillCatalog: () =>
    call<SkillCatalog>("get_skill_catalog", undefined, () => mockBridge.getSkillCatalog()),
  exportSkillZip: (id: string) => call<string | null>("export_skill_zip", { id }, () => { throw new Error("ZIP export requires the desktop app"); }),
  importSkill: (sourcePath: string, targets: SkillTargets, adopt = false) =>
    call<SkillCatalog>("import_skill", { sourcePath, targets, adopt }, () => mockBridge.importSkill(sourcePath, targets, adopt)),
  importSkills: (paths: string[], targets: SkillTargets, adopt: boolean) =>
    call<SkillBatchResult>("import_skills", { paths, targets, adopt }, () => mockBridge.importSkills(paths, targets, adopt)),
  /** 接管内容一致的原目录：后端先备份，再换成受管的链接或副本。 */
  adoptSkillTarget: (id: string, target: SkillTarget) =>
    call<SkillCatalog>("adopt_skill_target", { id, target }, () => mockBridge.adoptSkillTarget(id, target)),
  setSkillTarget: (id: string, target: SkillTarget, enabled: boolean) =>
    call<SkillCatalog>("set_skill_target", { id, target, enabled }, () => mockBridge.setSkillTarget(id, target, enabled)),
  uninstallSkill: (id: string) =>
    call<SkillUninstallResult>("uninstall_skill", { id }, () => mockBridge.uninstallSkill(id)),
  getSkillRepos: () => call<SkillRepo[]>("get_skill_repos", undefined, () => mockBridge.getSkillRepos()),
  saveSkillRepo: (repo: SkillRepo, previousKey: string | null = null) =>
    call<SkillRepo[]>("save_skill_repo", { repo, previousKey }, () => mockBridge.saveSkillRepo(repo, previousKey)),
  removeSkillRepo: (key: string) => call<SkillRepo[]>("remove_skill_repo", { key }, () => mockBridge.removeSkillRepo(key)),
  discoverAvailableSkills: (refresh = false, repoKey: string | null = null) =>
    call<SkillDiscoveryResult>("discover_available_skills", { refresh, repoKey }, () => mockBridge.discoverAvailableSkills(refresh, repoKey)),
  searchSkillsSh: (query: string, limit = 20, offset = 0) =>
    call<SkillDiscoveryResult>("search_skills_sh", { query, limit, offset }, () => mockBridge.searchSkillsSh(query, limit, offset)),
  installRemoteSkill: (skill: DiscoverableSkill, targets: SkillTargets) =>
    call<SkillCatalog>("install_remote_skill", { skill, targets }, () => mockBridge.installRemoteSkill(skill, targets)),
  pickSkillZip: () => call<string | null>("pick_skill_zip", undefined, async () => "preview.zip"),
  installSkillZip: (path: string, targets: SkillTargets) =>
    call<SkillBatchResult>("install_skill_zip", { path, targets }, () => mockBridge.installSkillZip(path, targets)),
  checkSkillUpdates: () => call<SkillUpdateCheckResult>("check_skill_updates", undefined, () => mockBridge.checkSkillUpdates()),
  updateSkills: (ids: string[] | null = null) => call<SkillBatchResult>("update_skills", { ids }, () => mockBridge.updateSkills(ids)),
  batchSkills: (ids: string[], action: "enable" | "disable" | "adopt" | "uninstall", target: SkillTarget | null = null) =>
    call<SkillBatchResult>("batch_skills", { ids, action, target }, () => mockBridge.batchSkills(ids, action, target)),
  /** 只读，列出同步会做的改动。不带设置时按当前设置计算。 */
  previewSkillSync: (settings: SkillStorageSettings | null = null) =>
    call<SkillSyncPreview>("preview_skill_sync", { settings }, () => mockBridge.previewSkillSync(settings)),
  /** `expected` 是用户看过的那次预览的 token。 */
  saveSkillStorageSettings: (settings: SkillStorageSettings, expected: string) =>
    call<SkillCatalog>("save_skill_storage_settings", { settings, expected }, () => mockBridge.saveSkillStorageSettings(settings)),
  resyncSkillsToApps: (expected: string) =>
    call<SkillBatchResult>("resync_skills_to_apps", { expected }, () => mockBridge.resyncSkillsToApps()),
  diagnoseSkills: () => call<SkillDoctorReport>("diagnose_skills", undefined, () => mockBridge.diagnoseSkills()),
  getSkillBackups: () => call<SkillBackupList>("get_skill_backups", undefined, () => mockBridge.getSkillBackups()),
  restoreSkillBackup: (backupId: string, targets: SkillTargets) =>
    call<SkillCatalog>("restore_skill_backup", { backupId, targets }, () => mockBridge.restoreSkillBackup(backupId, targets)),
  deleteSkillBackup: (backupId: string) => call<void>("delete_skill_backup", { backupId }, () => mockBridge.deleteSkillBackup(backupId)),

  };
}
