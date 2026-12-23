import { afterEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { api } from "./bridge";
import { createSkillsMock } from "./mockData.skills";
import { filterDiscoverableSkills, filterSkills, installationState, noTargets, remainingSelection, skillRepoKey, targetEnabled, withTarget } from "./skills";
import { skillsEn, skillsZh } from "./i18n.skills";
import { translate } from "./i18n";
import pageSource from "../pages/SkillsPage.tsx?raw";
import controlsSource from "../components/SkillControls.tsx?raw";
import cardSource from "../components/ManagedSkillCard.tsx?raw";
import planSource from "../components/SkillSyncPlan.tsx?raw";
import doctorSource from "../components/SkillDoctor.tsx?raw";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("./mockData", () => ({ mockBridge: {} }));

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("Skills views", () => {
  it("combines text, local/remote source and available-update filters", async () => {
    const mock = createSkillsMock();
    await mock.importSkill("C:/notes", { ...noTargets(), codex: true });
    const catalog = await mock.getSkillCatalog();
    const updates = await mock.checkSkillUpdates();
    expect(filterSkills(catalog.skills, "NOTES", "local", false, updates.updates).map((skill) => skill.directory)).toEqual(["notes"]);
    expect(filterSkills(catalog.skills, "", "remote", true, updates.updates).map((skill) => skill.directory)).toEqual(["code-review"]);
    expect(filterSkills(catalog.skills, "", "local", true, updates.updates)).toEqual([]);
  });

  it("installs discoveries to chosen targets and distinguishes collisions", async () => {
    const mock = createSkillsMock();
    const discovery = await mock.discoverAvailableSkills(false, null);
    const candidate = discovery.skills[1];
    let catalog = await mock.getSkillCatalog();
    expect(installationState(candidate, catalog.skills)).toBe("available");
    catalog = await mock.installRemoteSkill(candidate, { ...noTargets(), codex: true });
    expect(installationState(candidate, catalog.skills)).toBe("installed");
    expect(installationState({ ...candidate, searchHint: true, source: { ...candidate.source, repo: { ...candidate.source.repo, branch: "" } } }, catalog.skills)).toBe("installed");
    expect(catalog.skills.find((skill) => skill.directory === candidate.directory)?.targets).toEqual({ ...noTargets(), codex: true });
    expect(installationState({ ...candidate, source: { ...candidate.source, path: "another/path" } }, catalog.skills)).toBe("conflict");
    expect(filterDiscoverableSkills(discovery.skills, "frontend")).toHaveLength(1);
  });

  it("keeps failed batch items selected for retry and clears successful items", async () => {
    const mock = createSkillsMock();
    const id = (await mock.getSkillCatalog()).skills[0].id;
    const result = await mock.batchSkills([id, "missing"], "disable", "codex");
    expect(result.completed).toEqual([id]);
    expect(result.failures[0].key).toBe("missing");
    expect(remainingSelection([id, "missing"], result)).toEqual(["missing"]);
    expect((await mock.getSkillCatalog()).skills[0].targets.codex).toBe(false);
  });

  it("retains recoverable backups and updates the update indicator", async () => {
    const mock = createSkillsMock();
    const id = (await mock.getSkillCatalog()).skills[0].id;
    await mock.updateSkills([id]);
    expect((await mock.checkSkillUpdates()).updates[0].available).toBe(false);
    await mock.uninstallSkill(id);
    const backup = (await mock.getSkillBackups()).backups[0];
    const catalog = await mock.restoreSkillBackup(backup.backupId, { ...noTargets(), claudeCli: true });
    expect(catalog.skills[0].targets).toEqual({ ...noTargets(), claudeCli: true });
    expect((await mock.getSkillBackups()).backups).toHaveLength(2);
  });

  it("filters disabled repositories and paginates skills.sh searches", async () => {
    const mock = createSkillsMock();
    const repo = (await mock.getSkillRepos())[0];
    await mock.saveSkillRepo({ ...repo, enabled: false }, skillRepoKey(repo));
    expect((await mock.discoverAvailableSkills(false, null)).skills).toEqual([]);
    expect((await mock.searchSkillsSh("design", 1, 0)).skills).toHaveLength(1);
    expect((await mock.searchSkillsSh("design", 1, 1)).skills).toHaveLength(0);
    await expect(mock.searchSkillsSh("a", 20, 0)).rejects.toThrow();
  });

  it("keeps an original folder until it is explicitly taken over", async () => {
    const mock = createSkillsMock();
    const found = (await mock.getSkillCatalog()).unmanaged.find((item) => item.foundIn.includes("codex"))!;
    const imported = await mock.importSkill(found.path, { ...noTargets(), codex: true });
    const skill = imported.skills.find((item) => item.directory === found.directory)!;
    expect(skill.externalTargets.codex).toBe(true);
    await expect(mock.setSkillTarget(skill.id, "codex", false)).rejects.toThrow("original folder");
    await mock.adoptSkillTarget(skill.id, "codex");
    expect((await mock.getSkillBackups()).backups[0].reason).toBe("adopt");
    const after = (await mock.setSkillTarget(skill.id, "codex", false)).skills.find((item) => item.id === skill.id)!;
    expect(after.targets).toEqual(noTargets());
    expect(after.externalTargets).toEqual(noTargets());
  });

  it("addresses every tool by its own field", () => {
    for (const target of ["claude-cli", "codex", "antigravity"] as const) {
      const only = withTarget(noTargets(), target, true);
      expect(Object.values(only).filter(Boolean)).toHaveLength(1);
      expect(targetEnabled(only, target)).toBe(true);
    }
  });

  it("has translated labels for static Skills UI keys and matching placeholders", () => {
    expect(Object.keys(skillsZh).sort()).toEqual(Object.keys(skillsEn).sort());
    for (const source of [pageSource, controlsSource, cardSource, planSource, doctorSource]) {
      for (const match of source.matchAll(/"(skills\.[A-Za-z.]+)"/g)) {
        const key = match[1];
        expect(translate("zh", key), key).not.toBe(key);
        expect(translate("en", key), key).not.toBe(key);
      }
    }
    for (const key of Object.keys(skillsZh)) {
      expect(skillsEn[key].match(/\{\w+\}/g)?.sort() ?? [], key).toEqual(skillsZh[key].match(/\{\w+\}/g)?.sort() ?? []);
    }
  });
});

describe("Skills IPC", () => {
  it("passes exact remote source, selected targets, storage and backup identifiers", async () => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.mocked(invoke).mockResolvedValue({});
    const mock = createSkillsMock();
    const candidate = (await mock.discoverAvailableSkills(false, null)).skills[1];
    const targets = { ...noTargets(), claudeCli: true };
    await api.installRemoteSkill(candidate, targets);
    expect(invoke).toHaveBeenLastCalledWith("install_remote_skill", { skill: candidate, targets });
    await api.saveSkillRepo(candidate.source.repo, "old-key");
    expect(invoke).toHaveBeenLastCalledWith("save_skill_repo", { repo: candidate.source.repo, previousKey: "old-key" });
    await api.discoverAvailableSkills(true, "repo-key");
    expect(invoke).toHaveBeenLastCalledWith("discover_available_skills", { refresh: true, repoKey: "repo-key" });
    await api.searchSkillsSh("testing", 20, 40);
    expect(invoke).toHaveBeenLastCalledWith("search_skills_sh", { query: "testing", limit: 20, offset: 40 });
    await api.installSkillZip("C:/import.zip", targets);
    expect(invoke).toHaveBeenLastCalledWith("install_skill_zip", { path: "C:/import.zip", targets });
    await api.exportSkillZip("managed-id");
    expect(invoke).toHaveBeenLastCalledWith("export_skill_zip", { id: "managed-id" });
    await api.batchSkills(["one", "two"], "disable", "codex");
    expect(invoke).toHaveBeenLastCalledWith("batch_skills", { ids: ["one", "two"], action: "disable", target: "codex" });
    const settings = { location: "agents" as const, syncMethod: "copy" as const };
    await api.previewSkillSync(settings);
    expect(invoke).toHaveBeenLastCalledWith("preview_skill_sync", { settings });
    await api.saveSkillStorageSettings(settings, "token");
    expect(invoke).toHaveBeenLastCalledWith("save_skill_storage_settings", { settings, expected: "token" });
    await api.resyncSkillsToApps("token");
    expect(invoke).toHaveBeenLastCalledWith("resync_skills_to_apps", { expected: "token" });
    await api.importSkill("C:/demo", targets);
    expect(invoke).toHaveBeenLastCalledWith("import_skill", { sourcePath: "C:/demo", targets, adopt: false });
    await api.importSkills(["C:/demo"], targets, true);
    expect(invoke).toHaveBeenLastCalledWith("import_skills", { paths: ["C:/demo"], targets, adopt: true });
    await api.adoptSkillTarget("managed-id", "antigravity");
    expect(invoke).toHaveBeenLastCalledWith("adopt_skill_target", { id: "managed-id", target: "antigravity" });
    await api.restoreSkillBackup("backup-id", targets);
    expect(invoke).toHaveBeenLastCalledWith("restore_skill_backup", { backupId: "backup-id", targets });
    await api.deleteSkillBackup("backup-id");
    expect(invoke).toHaveBeenLastCalledWith("delete_skill_backup", { backupId: "backup-id" });
    await api.updateSkills();
    expect(invoke).toHaveBeenLastCalledWith("update_skills", { ids: null });
  });

  it("propagates ZIP and repository errors instead of displaying empty success", async () => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.mocked(invoke).mockRejectedValue(new Error("ZIP traversal rejected"));
    await expect(api.installSkillZip("bad.zip", noTargets())).rejects.toThrow("ZIP traversal");
    vi.mocked(invoke).mockRejectedValue(new Error("Repository download timed out"));
    await expect(api.discoverAvailableSkills()).rejects.toThrow("timed out");
  });

  it("distinguishes a saved export, cancellation and an export failure", async () => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.mocked(invoke).mockResolvedValueOnce("C:/demo.zip");
    await expect(api.exportSkillZip("demo")).resolves.toBe("C:/demo.zip");
    vi.mocked(invoke).mockResolvedValueOnce(null);
    await expect(api.exportSkillZip("demo")).resolves.toBeNull();
    vi.mocked(invoke).mockRejectedValueOnce(new Error("Save failed"));
    await expect(api.exportSkillZip("demo")).rejects.toThrow("Save failed");
  });
});
