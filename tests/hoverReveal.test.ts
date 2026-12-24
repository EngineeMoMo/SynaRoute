import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import postcss, { type Declaration, type Rule } from "postcss";

/**
 * 平时透明、指着才出现的控件不能占位置。占着的话，窗口窄或文字长的时候它会自己换到下一行，
 * 界面上看着就是莫名多空出一行：Key 行里的「设为主 Key」出现过，后来改成平时 display: none。
 */
const SRC = fileURLToPath(new URL("../src", import.meta.url));

function files(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path, extension) : path.endsWith(extension) ? [path] : [];
  });
}

const OUT_OF_FLOW = /^(absolute|fixed)$/;
const valueOf = (rule: Rule, prop: string) => rule.nodes.find((node): node is Declaration => node.type === "decl" && node.prop === prop)?.value;

describe("指着才出现的控件不占位置", () => {
  it("样式表里的", () => {
    const rules: Rule[] = [];
    postcss.parse(readFileSync(join(SRC, "styles.css"), "utf8")).walkRules((rule) => void rules.push(rule));
    // 指着某处时变成不透明的，看它平时那条规则。
    const revealed = rules
      .filter((rule) => /:(hover|focus-within)\b/.test(rule.selector) && valueOf(rule, "opacity") === "1")
      .map((rule) => rule.selector.split(/\s+/).pop()!);
    expect(revealed).toContain(".sr-key__sort");
    const inFlow = revealed.filter((selector) => !rules.some((rule) => rule.selector === selector && OUT_OF_FLOW.test(valueOf(rule, "position") ?? "")));
    expect(inFlow).toEqual([]);
  });

  it("直接写在组件里的", () => {
    const inFlow = files(SRC, ".tsx").flatMap((path) =>
      [...readFileSync(path, "utf8").matchAll(/(["'`])(?:(?!\1).)*\bopacity-0\b(?:(?!\1).)*\1/g)]
        .map(([text]) => text)
        .filter((text) => /hover:opacity-|focus-within:opacity-/.test(text) && !/\b(absolute|fixed)\b/.test(text))
        .map((text) => `${relative(SRC, path)}: ${text}`),
    );
    expect(inFlow).toEqual([]);
  });
});
