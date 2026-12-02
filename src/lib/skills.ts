import type { DiscoverableSkill, ManagedSkill, SkillBatchResult, SkillRepo, SkillUpdateInfo } from "@/types";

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
