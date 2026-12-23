import type {
  DiscoverableSkill, ManagedSkill, SkillBackupEntry, SkillBatchResult, SkillCatalog, SkillDiscoveryResult, SkillDoctorReport,
  SkillRepo, SkillRoot, SkillStorageSettings, SkillSyncPreview, SkillTarget, SkillTargets, UnmanagedSkill,
} from "@/types";
import { noTargets, SKILL_TARGETS, skillRepoKey, targetEnabled, withTarget } from "./skills";

const clone = <Value,>(value: Value): Value => JSON.parse(JSON.stringify(value));
const baseName = (path: string) => path.split(/[\\/]/).pop() || "local-skill";
const root = (target: SkillTarget, path: string): SkillRoot => ({ target, path, status: "ready", reason: null, available: true, copyOnly: target === "antigravity" });
const original = (directory: string, target: SkillTarget, home: string): UnmanagedSkill =>
  ({ directory, name: directory, description: "Browser preview", foundIn: [target], path: `C:/Users/demo/${home}/skills/${directory}` });

export function createSkillsMock() {
  let repos: SkillRepo[] = [{ host: "github.com", owner: "anthropics", name: "skills", branch: "main", enabled: true }];
  const discovered: DiscoverableSkill[] = ["code-review", "document-workflow", "frontend-design"].map((directory) => ({
    key: `preview:${directory}`, name: directory, description: "Browser preview · reusable agent instructions",
    directory, source: { repo: clone(repos[0]), path: `skills/${directory}` },
    readmeUrl: "https://github.com/anthropics/skills", installs: 1200, searchHint: false,
  }));
  let catalog: SkillCatalog = {
    skills: [], unmanaged: [original("local-notes", "claude-cli", ".claude"), original("release-checklist", "codex", ".codex")],
    roots: [root("claude-cli", "C:/Users/demo/.claude/skills"), root("codex", "C:/Users/demo/.codex/skills"), root("antigravity", "C:/Users/demo/.gemini/config/skills")],
    settings: { location: "app", syncMethod: "auto" }, storagePath: "C:/Users/demo/SynaRoute/skills", warnings: [],
  };
  let backups: SkillBackupEntry[] = [];
  /** 工具目录里还留着的原目录，导入后不会消失 */
  const originals = new Map(catalog.unmanaged.map((entry) => [entry.directory, entry.foundIn]));
  const install = (directory: string, targets: SkillTargets, remote?: DiscoverableSkill): ManagedSkill => {
    if (catalog.skills.some((skill) => skill.directory.toLowerCase() === directory.toLowerCase())) throw new Error(`Skill already exists: ${directory}`);
    const skill: ManagedSkill = {
      id: crypto.randomUUID(), name: remote?.name ?? directory, description: remote?.description ?? "Browser preview",
      directory, managedPath: `${catalog.storagePath}/${directory}`, targets: clone(targets), externalTargets: noTargets(),
      contentHash: "preview-v1", installedAt: Date.now(), updatedAt: Date.now(), source: remote?.source ?? null,
      readmeUrl: remote?.readmeUrl ?? null, localModified: false, syncErrors: {}, deployments: {},
    };
    catalog.skills.push(skill);
    catalog.unmanaged = catalog.unmanaged.filter((entry) => entry.directory !== directory);
    return skill;
  };
  const backup = (skill: ManagedSkill, reason: string) => {
    const entry: SkillBackupEntry = { backupId: crypto.randomUUID(), createdAt: Date.now(), reason, skill: clone(skill), hash: skill.contentHash };
    backups.unshift(entry);
    return entry;
  };
  const find = (id: string) => {
    const skill = catalog.skills.find((skill) => skill.id === id);
    if (!skill) throw new Error("Skill not found");
    return skill;
  };
  const enable = (skill: ManagedSkill, target: SkillTarget, enabled: boolean) => {
    const kept = originals.get(skill.directory)?.includes(target) ?? false;
    if (!enabled && kept) throw new Error("The original folder is not managed by SynaRoute");
    skill.targets = withTarget(skill.targets, target, enabled);
    skill.externalTargets = withTarget(skill.externalTargets, target, enabled && kept);
  };
  const adopt = (skill: ManagedSkill, target: SkillTarget) => {
    backup(skill, "adopt");
    originals.set(skill.directory, (originals.get(skill.directory) ?? []).filter((item) => item !== target));
    enable(skill, target, true);
  };
  const importOne = (path: string, targets: SkillTargets, takeOver: boolean) => {
    const skill = install(baseName(path), noTargets());
    for (const target of SKILL_TARGETS) if (targetEnabled(targets, target)) enable(skill, target, true);
    if (takeOver) for (const target of originals.get(skill.directory) ?? []) adopt(skill, target);
  };
  install("code-review", { ...noTargets(), claudeCli: true, codex: true }, discovered[0]);
  const api = {
    async getSkillCatalog() { return clone(catalog); },
    async importSkill(path: string, targets: SkillTargets, takeOver = false) { importOne(path, targets, takeOver); return clone(catalog); },
    async importSkills(paths: string[], targets: SkillTargets, takeOver: boolean): Promise<SkillBatchResult> {
      for (const path of paths) importOne(path, targets, takeOver);
      return { completed: [...paths], skipped: [], failures: [] };
    },
    async setSkillTarget(id: string, target: SkillTarget, enabled: boolean) { enable(find(id), target, enabled); return clone(catalog); },
    async adoptSkillTarget(id: string, target: SkillTarget) { adopt(find(id), target); return clone(catalog); },
    async uninstallSkill(id: string) {
      const entry = backup(find(id), "uninstall");
      catalog.skills = catalog.skills.filter((skill) => skill.id !== id);
      return { backupPath: `preview/skill-backups/${entry.backupId}`, preservedTargets: [] };
    },
    async getSkillRepos() { return clone(repos); },
    async saveSkillRepo(repo: SkillRepo, previousKey: string | null) {
      repos = repos.filter((item) => skillRepoKey(item) !== previousKey && skillRepoKey(item) !== skillRepoKey(repo));
      repos.push(clone(repo));
      return clone(repos);
    },
    async removeSkillRepo(key: string) { repos = repos.filter((repo) => skillRepoKey(repo) !== key); return clone(repos); },
    async discoverAvailableSkills(_refresh: boolean, repoKey: string | null): Promise<SkillDiscoveryResult> {
      const skills = discovered.filter((skill) => repos.some((repo) => repo.enabled && skillRepoKey(repo) === skillRepoKey(skill.source.repo) && (!repoKey || skillRepoKey(repo) === repoKey)));
      return { skills: clone(skills), failures: [], totalCount: skills.length, cached: false };
    },
    async searchSkillsSh(query: string, limit: number, offset: number): Promise<SkillDiscoveryResult> {
      if (query.trim().length < 2) throw new Error("Search requires two characters");
      const skills = discovered.filter((skill) => skill.name.includes(query.toLowerCase()));
      return { skills: clone(skills.slice(offset, offset + limit)), failures: [], totalCount: skills.length, cached: false };
    },
    async installRemoteSkill(skill: DiscoverableSkill, targets: SkillTargets) { install(skill.directory, targets, skill); return clone(catalog); },
    async installSkillZip(_path: string, targets: SkillTargets): Promise<SkillBatchResult> {
      if (catalog.skills.some((skill) => skill.directory === "zip-preview")) return { completed: [], skipped: ["zip-preview"], failures: [] };
      const skill = install("zip-preview", targets);
      return { completed: [skill.id], skipped: [], failures: [] };
    },
    async checkSkillUpdates() {
      return { updates: catalog.skills.filter((skill) => skill.source).map((skill) => ({ id: skill.id, currentHash: skill.contentHash, remoteHash: "preview-v2", available: skill.contentHash !== "preview-v2", localModified: skill.localModified })), failures: [] };
    },
    async updateSkills(ids: string[] | null): Promise<SkillBatchResult> {
      const completed: string[] = [];
      for (const skill of catalog.skills.filter((skill) => skill.source && (!ids || ids.includes(skill.id)))) {
        backup(skill, "update"); skill.contentHash = "preview-v2"; completed.push(skill.id);
      }
      return { completed, skipped: [], failures: [] };
    },
    async batchSkills(ids: string[], action: "enable" | "disable" | "adopt" | "uninstall", target: SkillTarget | null): Promise<SkillBatchResult> {
      const result: SkillBatchResult = { completed: [], skipped: [], failures: [] };
      for (const id of ids) {
        try {
          if (action === "uninstall") await api.uninstallSkill(id);
          else if (target && action === "adopt") adopt(find(id), target);
          else if (target) await api.setSkillTarget(id, target, action === "enable");
          else throw new Error("Target required");
          result.completed.push(id);
        } catch (error) { result.failures.push({ key: id, error: String(error) }); }
      }
      return result;
    },
    async saveSkillStorageSettings(settings: SkillStorageSettings) {
      catalog = { ...catalog, settings: clone(settings), storagePath: settings.location === "app" ? "C:/Users/demo/SynaRoute/skills" : "C:/Users/demo/.agents/skills" };
      for (const skill of catalog.skills) skill.managedPath = `${catalog.storagePath}/${skill.directory}`;
      return clone(catalog);
    },
    async previewSkillSync(settings: SkillStorageSettings | null): Promise<SkillSyncPreview> {
      const next = settings ?? catalog.settings;
      const changed = next.location !== catalog.settings.location || next.syncMethod !== catalog.settings.syncMethod;
      const items = catalog.skills.flatMap((skill) => SKILL_TARGETS
        .filter((target) => targetEnabled(skill.targets, target) && !targetEnabled(skill.externalTargets, target))
        .map((target) => ({ id: skill.id, directory: skill.directory, target, action: "update" as const, detail: null })));
      return { items: changed ? items : items.slice(0, 1), skippedTargets: [], movesLibrary: next.location !== catalog.settings.location, token: "preview" };
    },
    async resyncSkillsToApps(): Promise<SkillBatchResult> {
      return { completed: ["code-review · claude-cli"], skipped: [], failures: [] };
    },
    async diagnoseSkills(): Promise<SkillDoctorReport> {
      return {
        issues: [
          { code: "brokenLink", severity: "error", target: "codex", directory: "old-tool", action: null, detail: "C:/Users/demo/other/old-tool" },
          { code: "outOfSync", severity: "warning", target: "claude-cli", directory: "code-review", action: "update", detail: null },
          { code: "linkInCopyTarget", severity: "warning", target: "antigravity", directory: "shared-notes", action: null, detail: "C:/Users/demo/.agents/skills/shared-notes" },
        ],
        entries: [
          { target: "claude-cli", name: "code-review", kind: "link", managed: true, linkTo: `${catalog.storagePath}/code-review` },
          { target: "codex", name: "old-tool", kind: "brokenLink", managed: false, linkTo: "C:/Users/demo/other/old-tool" },
          { target: "antigravity", name: "shared-notes", kind: "link", managed: false, linkTo: "C:/Users/demo/.agents/skills/shared-notes" },
        ],
        sharedNames: [],
      };
    },
    async getSkillBackups() { return { backups: clone(backups), failures: [] }; },
    async restoreSkillBackup(id: string, targets: SkillTargets) {
      const entry = backups.find((entry) => entry.backupId === id);
      if (!entry) throw new Error("Backup not found");
      const skill = install(entry.skill.directory, targets);
      Object.assign(skill, clone(entry.skill), { id: skill.id, targets: clone(targets), managedPath: `${catalog.storagePath}/${skill.directory}` });
      return clone(catalog);
    },
    async deleteSkillBackup(id: string) { backups = backups.filter((entry) => entry.backupId !== id); },
  };
  return api;
}
