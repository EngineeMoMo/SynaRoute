import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { skillsEn, skillsZh } from "@/lib/i18n.skills";
import { isSkillConflict, SKILL_TARGETS } from "@/lib/skills";
import type { SkillSyncAction } from "@/types";

/**
 * Skills 的跨语言约定。后端加一个目标、结论或问题代码而前端没跟上时，编译器不会报错，
 * 界面会显示原始 key，或把新工具当成别的工具处理。名单都从 Rust 源码里取。
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts: string[]) => readFileSync(join(ROOT, ...parts), "utf8").replace(/\r\n/g, "\n");
const rust = (name: string) => read("src-tauri", "src", "skills", name);
const camel = (name: string) => name[0].toLowerCase() + name.slice(1);

function variants(source: string, name: string): string[] {
  const start = source.indexOf(`pub enum ${name} {`);
  expect(start, name).toBeGreaterThan(-1);
  const body = source.slice(start, source.indexOf("\n}", start));
  const found = [...body.matchAll(/^ {4}([A-Z]\w*),/gm)].map((match) => camel(match[1]));
  expect(found.length, name).toBeGreaterThan(1);
  return found;
}

/** `types` 里某个字符串联合的全部取值。 */
function union(name: string): string[] {
  const source = read("src", "lib", "skillsTypes.ts");
  const start = source.indexOf(`export type ${name} =`);
  expect(start, name).toBeGreaterThan(-1);
  return [...source.slice(start, source.indexOf(";", start)).matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

const translated = (prefix: string, names: string[]) => {
  for (const name of names) {
    expect(skillsZh[`${prefix}.${name}`], `${prefix}.${name}`).toBeTruthy();
    expect(skillsEn[`${prefix}.${name}`], `${prefix}.${name}`).toBeTruthy();
  }
};

describe("Skills contract with the backend", () => {
  it("lists the same tools in the same order", () => {
    const keys = [...rust("model.rs").matchAll(/Self::\w+ => "([a-z-]+)"/g)].map((match) => match[1]);
    expect(SKILL_TARGETS).toEqual(keys);
    expect(union("SkillTarget")).toEqual(keys);
    translated("skills.target", keys);
  });

  it("knows every sync conclusion and which ones are conflicts", () => {
    const source = rust("plan.rs");
    const actions = variants(source, "Action");
    expect(union("SkillSyncAction").sort()).toEqual([...actions].sort());
    translated("skills.action", actions);
    const start = source.indexOf("pub fn is_conflict");
    const conflicts = [...source.slice(start, source.indexOf("\n    }", start)).matchAll(/Self::(\w+)/g)].map((match) => camel(match[1]));
    expect(conflicts.length).toBeGreaterThan(1);
    expect(actions.filter((action) => isSkillConflict(action as SkillSyncAction)).sort()).toEqual(conflicts.sort());
  });

  it("explains every problem the check can report", () => {
    const codes = variants(rust("doctor.rs"), "IssueCode");
    expect(union("SkillIssueCode").sort()).toEqual([...codes].sort());
    translated("skills.issue", codes);
    translated("skills.advice", codes);
    translated("skills.entry", variants(rust("doctor.rs"), "EntryKind"));
  });

  it("names every reason a backup is made for", () => {
    const reasons = [...rust("manager.rs").matchAll(/self\.backup\([^;]*?"(\w+)"\)/g), ...rust("sync.rs").matchAll(/self\.backup\([^;]*?"(\w+)"\)/g)].map((match) => match[1]);
    expect(reasons.sort()).toEqual(["adopt", "uninstall", "update"]);
    translated("skills.reason", [...reasons, "legacy"]);
  });
});
