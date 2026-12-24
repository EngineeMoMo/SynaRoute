import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

/**
 * `Tooltip` 靠 ref 量触发元素的位置。直接包一个不转发 ref 的组件时，React 只在控制台里警告一句，
 * 提示框会画在窗口左上角。
 */
const SRC = fileURLToPath(new URL("../src", import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? sources(path) : path.endsWith(".tsx") ? [path] : [];
  });
}

const files = sources(SRC).map((path) => ({ name: relative(SRC, path), text: readFileSync(path, "utf8") }));
const all = files.map((file) => file.text).join("\n");

/** 一段内容里最外层的那些 JSX 元素的名字（条件写法的每一支都算）。 */
function outerTags(node: ts.Node): string[] {
  if (ts.isJsxElement(node)) return [node.openingElement.tagName.getText()];
  if (ts.isJsxSelfClosingElement(node)) return [node.tagName.getText()];
  const found: string[] = [];
  node.forEachChild((child) => void found.push(...outerTags(child)));
  return found;
}

function triggers(name: string, text: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "Tooltip") found.push(...node.children.flatMap(outerTags));
    node.forEachChild(visit);
  };
  visit(ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return found;
}

describe("Tooltip 的触发元素", () => {
  const used = files.flatMap((file) => triggers(file.name, file.text).map((tag) => ({ tag, file: file.name })));

  it("解析到了实际在用的提示", () => {
    expect(used.length).toBeGreaterThan(20);
  });

  it("直接包组件时，那个组件转发 ref", () => {
    const broken = used.filter(({ tag }) => /^[A-Z]/.test(tag) && !new RegExp(`const ${tag} = (?:React\\.)?forwardRef\\b`).test(all));
    expect(broken).toEqual([]);
  });
});
