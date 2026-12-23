import type { DiscoverableSkill, ManagedSkill, SkillBatchResult, SkillRepo, SkillRoot, SkillSyncAction, SkillTarget, SkillTargets, SkillUpdateInfo } from "@/types";

/** 技能能同步到的工具。与 Rust 的 TARGETS 同序，由 tests/skillsParity.test.ts 核对。 */
export const SKILL_TARGETS: readonly SkillTarget[] = ["claude-cli", "codex", "antigravity"];

const TARGET_FIELDS: Record<SkillTarget, keyof SkillTargets> = {
  "claude-cli": "claudeCli",
  codex: "codex",
  antigravity: "antigravity",
};

export const noTargets = (): SkillTargets => ({ claudeCli: false, codex: false, antigravity: false });
export const targetEnabled = (targets: SkillTargets, target: SkillTarget) => targets[TARGET_FIELDS[target]];
export const withTarget = (targets: SkillTargets, target: SkillTarget, enabled: boolean): SkillTargets =>
  ({ ...targets, [TARGET_FIELDS[target]]: enabled });

/** 目录信息还没读到时按可用处理，由后端最终判断。 */
export const targetAvailable = (roots: SkillRoot[], target: SkillTarget) =>
  roots.find((root) => root.target === target)?.available ?? true;

/** 需要用户处理、同步不会去动的结论。与 Rust 的 Action::is_conflict 一致。 */
const CONFLICTS: readonly SkillSyncAction[] = [
  "externalLink", "unmanagedDir", "modifiedCopy", "unreadableDir", "occupiedByFile", "gitRepository", "sourceInvalid",
];
export const isSkillConflict = (action: SkillSyncAction) => CONFLICTS.includes(action);

export const skillRepoKey = (repo: SkillRepo) => `${repo.host}/${repo.owner}/${repo.name}@${repo.branch}`;

export function filterSkills(skills: ManagedSkill[], query: string, source: "all" | "local" | "remote", updatesOnly: boolean, updates: SkillUpdateInfo[]) {
  const needle = query.trim().toLowerCase();
  const available = new Set(updates.filter((update) => update.available).map((update) => update.id));
  return skills.filter((skill) =>
    (source === "all" || (source === "remote") === Boolean(skill.source)) &&
    (!updatesOnly || available.has(skill.id)) &&
    [skill.name, skill.directory, skill.description ?? "", skill.source?.repo.owner ?? ""].some((value) => value.toLowerCase().includes(needle)),
  );
}

export function filterDiscoverableSkills(skills: DiscoverableSkill[], query: string) {
  const needle = query.trim().toLowerCase();
  return skills.filter((skill) => [skill.name, skill.directory, skill.description ?? "", skill.source.repo.owner, skill.source.repo.name]
    .some((value) => value.toLowerCase().includes(needle)));
}

export function remainingSelection(selected: string[], result: SkillBatchResult): string[] {
  const done = new Set([...result.completed, ...result.skipped]);
  return selected.filter((id) => !done.has(id));
}

export function installationState(candidate: DiscoverableSkill, installed: ManagedSkill[]): "installed" | "conflict" | "available" {
  if (candidate.searchHint && installed.some((skill) => skill.source &&
    skill.source.repo.host === candidate.source.repo.host && skill.source.repo.owner === candidate.source.repo.owner &&
    skill.source.repo.name === candidate.source.repo.name &&
    (skill.directory === candidate.directory || skill.name === candidate.name))) return "installed";
  if (installed.some((skill) => skill.source && skillRepoKey(skill.source.repo) === skillRepoKey(candidate.source.repo) && skill.source.path === candidate.source.path)) return "installed";
  if (installed.some((skill) => skill.directory.toLowerCase() === candidate.directory.toLowerCase())) return "conflict";
  return "available";
}
