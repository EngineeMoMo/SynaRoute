import type {
  DiscoverableSkill, ManagedSkill, SkillBackupEntry, SkillBatchResult, SkillCatalog,
  SkillDiscoveryResult, SkillRepo, SkillStorageSettings, SkillTarget, SkillTargets,
} from "@/types";
import { skillRepoKey } from "./skills";

const clone = <Value,>(value: Value): Value => JSON.parse(JSON.stringify(value));
const emptyTargets = (): SkillTargets => ({ claudeCli: false, codex: false });

export function createSkillsMock() {
  let repos: SkillRepo[] = [{ host: "github.com", owner: "anthropics", name: "skills", branch: "main", enabled: true }];
  const discovered: DiscoverableSkill[] = ["code-review", "document-workflow", "frontend-design"].map((directory) => ({
    key: `preview:${directory}`, name: directory, description: "Browser preview · reusable agent instructions",
    directory, source: { repo: clone(repos[0]), path: `skills/${directory}` },
    readmeUrl: "https://github.com/anthropics/skills", installs: 1200, searchHint: false,
  }));
  let catalog: SkillCatalog = {
    skills: [], unmanaged: [{ directory: "local-notes", name: "Local Notes", description: "Browser preview", foundIn: ["claude-cli"], path: "C:/Users/demo/.claude/skills/local-notes" }],
    roots: [{ target: "claude-cli", path: "C:/Users/demo/.claude/skills" }, { target: "codex", path: "C:/Users/demo/.codex/skills" }],
    settings: { location: "app", syncMethod: "auto" }, storagePath: "C:/Users/demo/SynaRoute/skills", warnings: [],
  };
  let backups: SkillBackupEntry[] = [];
  const install = (directory: string, targets: SkillTargets, remote?: DiscoverableSkill): ManagedSkill => {
    if (catalog.skills.some((skill) => skill.directory.toLowerCase() === directory.toLowerCase())) throw new Error(`Skill already exists: ${directory}`);
    const skill: ManagedSkill = {
      id: crypto.randomUUID(), name: remote?.name ?? directory, description: remote?.description ?? "Browser preview",
      directory, managedPath: `${catalog.storagePath}/${directory}`, targets: clone(targets), externalTargets: emptyTargets(),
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
  install("code-review", { claudeCli: true, codex: true }, discovered[0]);
  const api = {
    async getSkillCatalog() { return clone(catalog); },
    async importSkill(path: string, targets: SkillTargets) { install(path.split(/[\\/]/).pop() || "local-skill", targets); return clone(catalog); },
    async setSkillTarget(id: string, target: SkillTarget, enabled: boolean) {
      find(id).targets[target === "codex" ? "codex" : "claudeCli"] = enabled;
      return clone(catalog);
    },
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
    async batchSkills(ids: string[], action: "enable" | "disable" | "uninstall", target: SkillTarget | null): Promise<SkillBatchResult> {
      const result: SkillBatchResult = { completed: [], skipped: [], failures: [] };
      for (const id of ids) {
        try {
          if (action === "uninstall") await api.uninstallSkill(id);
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
    async resyncSkillsToApps() { return clone(catalog); },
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
