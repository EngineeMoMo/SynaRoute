import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import postcss, { type AtRule, type Rule } from "postcss";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";

/**
 * Windows 的高对比度主题会换掉所有自定义颜色，只靠底色画出来的东西就直接消失：
 * v0.1.132 里开关、余额条、单色图标都看不见，按钮也没有边。styles.css 最后的 forced-colors 一段
 * 用系统颜色把它们重画。这里保证以后新加的图形也归那一段管，选中和打开的状态仍然分得出来。
 *
 * 这里只看源码。真实效果要在 Windows 里打开对比度主题看（docs/14 的 C-65）。
 */
const SRC = fileURLToPath(new URL("../src", import.meta.url));
const css = postcss.parse(readFileSync(join(SRC, "styles.css"), "utf8"));
const FORCED = "(forced-colors: active)";

const blocks: AtRule[] = [];
css.walkAtRules("media", (rule) => void (rule.params === FORCED && blocks.push(rule)));
const inBlock = (rule: Rule) => blocks.some((block) => block === rule.parent);
const rules: Rule[] = [];
css.walkRules((rule) => void rules.push(rule));
const forced = rules.filter(inBlock);
const usual = rules.filter((rule) => !inBlock(rule));

const valueOf = (rule: Rule, prop: string) => rule.nodes.flatMap((node) => (node.type === "decl" && node.prop === prop ? [node.value] : [])).pop();
const paints = (rule: Rule) => /rgb|currentColor|color-mix|Highlight|CanvasText|GrayText|LinkText/i.test(valueOf(rule, "background") ?? valueOf(rule, "background-color") ?? "");
/** 这个选择器在高对比度那一段里也有自己的底色。 */
const repainted = (selector: string) => forced.some((rule) => paints(rule) && rule.selectors.some((own) => own === selector));

const sources = (function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith(".tsx") ? [join(dir, entry.name)] : []));
})(SRC).map((path) => ({ name: relative(SRC, path).replace(/\\/g, "/"), text: readFileSync(path, "utf8") }));

/** 源码里所有没有内容的 span 和 div。 */
const shapes = sources.flatMap(({ name, text }) => {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { at: string; className: string; style: string }[] = [];
  const visit = (node: ts.Node) => {
    const empty = ts.isJsxSelfClosingElement(node) ? node
      : ts.isJsxElement(node) && node.children.every((child) => ts.isJsxText(child) && !child.text.trim()) ? node.openingElement
      : null;
    if (empty && /^(span|div)$/.test(empty.tagName.getText())) {
      const attribute = (key: string) => empty.attributes.properties.find((prop) => ts.isJsxAttribute(prop) && prop.name.getText() === key)?.getText() ?? "";
      found.push({ at: `${name}:${file.getLineAndCharacterOfPosition(empty.getStart()).line + 1}`, className: attribute("className"), style: attribute("style") });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
});

describe("Windows 高对比度主题", () => {
  it("只有一段，写在所有样式层后面：放进层里会被工具类盖掉", () => {
    expect(blocks).toHaveLength(1);
    expect(blocks[0].parent).toBe(css);
    const lastLayer = css.nodes.findLastIndex((node) => node.type === "atrule" && node.name === "layer");
    expect(css.index(blocks[0])).toBeGreaterThan(lastLayer);
  });

  it("没有内容、只有底色的元素都会重画", () => {
    expect(repainted(':is(span, div):empty[class*="bg-"]')).toBe(true);
    const drawn = shapes.filter((shape) => /\bbg-/.test(shape.className));
    expect(drawn.length).toBeGreaterThan(10);
    // 铺满窗口的空遮罩要是也带底色类，会被涂成一整片实色。
    expect(drawn.filter((shape) => /\b(fixed|inset-0)\b/.test(shape.className)).map((shape) => shape.at)).toEqual([]);

    // 底色写在 sr- 类里的：styles.css 里哪些类自己带底色，那一段里就要有它。
    const missed = shapes.filter((shape) => !/\bbg-/.test(shape.className)).flatMap((shape) =>
      [...shape.className.matchAll(/\bsr-[\w-]+/g)]
        .map(([name]) => `.${name}`)
        .filter((selector) => usual.some((rule) => rule.selectors.includes(selector) && paints(rule)) && !repainted(selector))
        .map((selector) => `${shape.at} ${selector}`),
    );
    expect(missed).toEqual([]);
    expect(repainted(".sr-nav-mark")).toBe(true);
  });

  it("底色直接写在 style 里的只有客户端的单色标志", () => {
    const inline = shapes.filter((shape) => /background/i.test(shape.style)).map((shape) => shape.at.split(":")[0]);
    expect(inline).toEqual(["components/AppIcon.tsx"]);
    expect(repainted("[data-app-icon] > span:empty")).toBe(true);
    // 行内样式比样式表优先，不写 !important 盖不过它。
    expect(blocks[0].toString()).toMatch(/\[data-app-icon\] > span:empty[^{]*\{\s*background-color: CanvasText !important/);
  });

  it("用伪元素画的图形都会重画", () => {
    const drawn = usual.filter(paints).flatMap((rule) => rule.selectors).filter((selector) => /::(before|after)$/.test(selector));
    expect(drawn).toContain("summary::before");
    expect(drawn.filter((selector) => !repainted(selector))).toEqual([]);
  });

  it("除了纯文字按钮，按钮和标签都有边", () => {
    for (const variant of ["primary", "outline", "danger", "danger-outline"] as const) {
      expect(renderToStaticMarkup(<Button variant={variant}>确定</Button>), variant).toMatch(/[" ]forced-colors:border[" ]/);
    }
    expect(renderToStaticMarkup(<Badge>主 Key</Badge>)).toMatch(/[" ]forced-colors:border[" ]/);
  });

  it("开关开着和关着不一样", () => {
    const parts = (checked: boolean) => [...renderToStaticMarkup(<Switch checked={checked} onCheckedChange={() => {}} />).matchAll(/<span[^>]*class="([^"]*)"><\/span>/g)].map(([, className]) => className);
    // 样式按「第一个是槽，最后一个是圆钮」写。关着的槽是灰的，灰的画成空心、只有一圈边。
    expect(parts(true)).toHaveLength(2);
    expect(parts(false)[0]).toMatch(/\bbg-border-strong/);
    expect(parts(true)[0]).not.toMatch(/\bbg-border-strong/);
    const hollow = forced.find((rule) => rule.selector === ':is(span, div):empty[class*="bg-border-strong"]');
    expect(hollow && valueOf(hollow, "border")).toBe("1px solid CanvasText");
    expect(repainted('[role="switch"][aria-checked="true"] > :first-child')).toBe(true);
    expect(repainted('[role="switch"][aria-checked="true"] > :last-child')).toBe(true);
  });

  it("分段控件选中的一段，两处写的条件相同", () => {
    const selected = usual.find((rule) => /^\.sr-tab:is\(/.test(rule.selector) && paints(rule))!.selector;
    expect(repainted(selected)).toBe(true);
  });

  it("实心底上写字的，都关掉了浏览器给文字垫的底色", () => {
    const filled = forced.filter((rule) => valueOf(rule, "color") === "HighlightText");
    expect(filled.length).toBeGreaterThan(0);
    for (const rule of filled) expect(valueOf(rule, "forced-color-adjust"), rule.selector).toBe("none");
  });

  it("那一段里的类名都还在用", () => {
    const all = sources.map((source) => source.text).join("\n");
    const names = new Set(forced.flatMap((rule) => [...rule.selector.matchAll(/\.((?:[\w-]|\\.)+)/g)].map(([, name]) => name.replace(/\\/g, ""))));
    expect(names.size).toBeGreaterThan(15);
    const gone = [...names].filter((name) => !new RegExp(`(?<![\\w:-])${name.replace(/[/:]/g, "\\$&")}(?![\\w/-])`).test(all));
    expect(gone).toEqual([]);
  });
});
