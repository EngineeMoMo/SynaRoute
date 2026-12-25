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
 * v0.1.132 里开关、余额条、单色图标都看不见，按钮也没有边；官网上的图标、用量柱子和按钮也一样。
 * 程序和官网的 styles.css 最后各有一段 forced-colors，用系统颜色把它们重画。
 * 这里保证以后新加的图形也归那一段管，选中和打开的状态仍然分得出来。
 *
 * 这里只看源码。真实效果要在 Windows 里打开对比度主题看（docs/14 的 C-65）。
 */
const FORCED = "(forced-colors: active)";

const valueOf = (rule: Rule, prop: string) => rule.nodes.flatMap((node) => (node.type === "decl" && node.prop === prop ? [node.value] : [])).pop();
const paints = (rule: Rule) => /rgb|currentColor|color-mix|Highlight|CanvasText|GrayText|LinkText/i.test(valueOf(rule, "background") ?? valueOf(rule, "background-color") ?? "");

/** 一份界面的样式表和组件源码。 */
function load(dir: string) {
  const root = fileURLToPath(new URL(dir, import.meta.url));
  const css = postcss.parse(readFileSync(join(root, "styles.css"), "utf8"));

  const blocks: AtRule[] = [];
  css.walkAtRules("media", (rule) => void (rule.params === FORCED && blocks.push(rule)));
  const inBlock = (rule: Rule) => blocks.some((block) => block === rule.parent);
  const rules: Rule[] = [];
  css.walkRules((rule) => void rules.push(rule));
  const forced = rules.filter(inBlock);
  const usual = rules.filter((rule) => !inBlock(rule));
  /** 这个选择器在高对比度那一段里也有自己的底色。 */
  const repainted = (selector: string) => forced.some((rule) => paints(rule) && rule.selectors.some((own) => own === selector));
  /** 那一段里提到了这个类名或标签名。 */
  const mentions = (name: string) => forced.some((rule) => new RegExp(`(?<![\\w-])${name.replace(/\//g, "\\\\/")}(?![\\w/\\\\-])`).test(rule.selector));

  const sources = (function walk(at: string): string[] {
    return readdirSync(at, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(at, entry.name)) : entry.name.endsWith(".tsx") ? [join(at, entry.name)] : []));
  })(root).map((path) => ({ name: relative(root, path).replace(/\\/g, "/"), text: readFileSync(path, "utf8") }));

  /** 源码里所有没有内容的 span 和 div。keepsColor：外层声明了保留原色。 */
  const shapes = sources.flatMap(({ name, text }) => {
    const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const found: { at: string; className: string; style: string; keepsColor: boolean }[] = [];
    const visit = (node: ts.Node, keepsColor: boolean) => {
      const tag = ts.isJsxSelfClosingElement(node) ? node : ts.isJsxElement(node) ? node.openingElement : null;
      const attribute = (key: string) => tag?.attributes.properties.find((prop) => ts.isJsxAttribute(prop) && prop.name.getText() === key)?.getText() ?? "";
      const empty = ts.isJsxSelfClosingElement(node) || (ts.isJsxElement(node) && node.children.every((child) => ts.isJsxText(child) && !child.text.trim()));
      if (tag && empty && /^(span|div)$/.test(tag.tagName.getText())) {
        found.push({ at: `${name}:${file.getLineAndCharacterOfPosition(tag.getStart()).line + 1}`, className: attribute("className"), style: attribute("style"), keepsColor });
      }
      const kept = keepsColor || /\bforced-color-adjust-none\b/.test(attribute("className"));
      ts.forEachChild(node, (child) => visit(child, kept));
    };
    visit(file, false);
    return found;
  });

  return { css, blocks, forced, usual, repainted, mentions, sources, shapes };
}

const app = load("../src");
const site = load("../site/src");

describe.each([
  { where: "程序", ui: app, painted: ':is(span, div):empty[class*="bg-"]', shapes: 10, classes: 15 },
  { where: "官网", ui: site, painted: ':is(span, div):empty[class*="bg-"]:where(:not(.bg-black))', shapes: 4, classes: 12 },
])("$where在 Windows 高对比度主题里", ({ ui, painted, shapes, classes }) => {
  it("只有一段，写在所有样式层后面：放进层里会被工具类盖掉", () => {
    expect(ui.blocks).toHaveLength(1);
    expect(ui.blocks[0].parent).toBe(ui.css);
    const lastLayer = ui.css.nodes.findLastIndex((node) => node.type === "atrule" && node.name === "layer");
    expect(ui.css.index(ui.blocks[0])).toBeGreaterThan(lastLayer);
  });

  it("没有内容、只有底色的元素都会重画", () => {
    expect(ui.repainted(painted)).toBe(true);
    const drawn = ui.shapes.filter((shape) => /\bbg-/.test(shape.className));
    expect(drawn.length).toBeGreaterThan(shapes);
    // 铺满窗口的空遮罩要是也带底色类，会被涂成一整片实色。
    expect(drawn.filter((shape) => /\b(fixed|inset-0)\b/.test(shape.className)).map((shape) => shape.at)).toEqual([]);
  });

  it("那一段里只用系统颜色：写别的颜色会被系统换成背景色", () => {
    const own = ui.forced.flatMap((rule) => rule.nodes.flatMap((node) => (node.type === "decl" && /#[\da-f]{3}|\b(rgb|hsl|oklch|color-mix|var)\(/i.test(node.value) ? [`${rule.selector} { ${node} }`] : [])));
    expect(own).toEqual([]);
  });

  it("实心底上写字的，都关掉了浏览器给文字垫的底色", () => {
    const filled = ui.forced.filter((rule) => valueOf(rule, "color")?.startsWith("HighlightText"));
    expect(filled.length).toBeGreaterThan(0);
    for (const rule of filled) expect(valueOf(rule, "forced-color-adjust"), rule.selector).toBe("none");
  });

  it("outline-none 是一圈透明的线，在这里会显出来，要去掉", () => {
    expect(ui.sources.some(({ text }) => /(?<![\w:-])outline-none(?![\w-])/.test(text))).toBe(true);
    const off = ui.forced.find((rule) => rule.selectors.includes(".outline-none"));
    expect(off && valueOf(off, "outline")).toBe("none");
  });

  it("那一段里的类名都还在用", () => {
    const all = ui.sources.map((source) => source.text).join("\n");
    const names = new Set(ui.forced.flatMap((rule) => [...rule.selector.matchAll(/\.((?:[\w-]|\\.)+)/g)].map(([, name]) => name.replace(/\\/g, ""))));
    expect(names.size).toBeGreaterThan(classes);
    const gone = [...names].filter((name) => !new RegExp(`(?<![\\w:-])${name.replace(/[/:]/g, "\\$&")}(?![\\w/-])`).test(all));
    expect(gone).toEqual([]);
  });
});

describe("程序自己的几样", () => {
  it("底色写在 sr- 类里的图形也会重画", () => {
    // styles.css 里哪些类自己带底色，那一段里就要有它。
    const missed = app.shapes.filter((shape) => !/\bbg-/.test(shape.className)).flatMap((shape) =>
      [...shape.className.matchAll(/\bsr-[\w-]+/g)]
        .map(([name]) => `.${name}`)
        .filter((selector) => app.usual.some((rule) => rule.selectors.includes(selector) && paints(rule)) && !app.repainted(selector))
        .map((selector) => `${shape.at} ${selector}`),
    );
    expect(missed).toEqual([]);
    expect(app.repainted(".sr-nav-mark")).toBe(true);
  });

  it("底色直接写在 style 里的只有客户端的单色标志", () => {
    const inline = app.shapes.filter((shape) => /background/i.test(shape.style)).map((shape) => shape.at.split(":")[0]);
    expect(inline).toEqual(["components/AppIcon.tsx"]);
    expect(app.repainted("[data-app-icon] > span:empty")).toBe(true);
    // 行内样式比样式表优先，不写 !important 盖不过它。
    expect(app.blocks[0].toString()).toMatch(/\[data-app-icon\] > span:empty[^{]*\{\s*background-color: CanvasText !important/);
  });

  it("用伪元素画的图形都会重画", () => {
    const drawn = app.usual.filter(paints).flatMap((rule) => rule.selectors).filter((selector) => /::(before|after)$/.test(selector));
    expect(drawn).toContain("summary::before");
    expect(drawn.filter((selector) => !app.repainted(selector))).toEqual([]);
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
    const hollow = app.forced.find((rule) => rule.selector === ':is(span, div):empty[class*="bg-border-strong"]');
    expect(hollow && valueOf(hollow, "border")).toBe("1px solid CanvasText");
    expect(app.repainted('[role="switch"][aria-checked="true"] > :first-child')).toBe(true);
    expect(app.repainted('[role="switch"][aria-checked="true"] > :last-child')).toBe(true);
  });

  it("分段控件选中的一段，两处写的条件相同", () => {
    const selected = app.usual.find((rule) => /^\.sr-tab:is\(/.test(rule.selector) && paints(rule))!.selector;
    expect(app.repainted(selected)).toBe(true);
  });
});

describe("官网自己的几样", () => {
  it("有底色的块、按钮和标签都描一圈线，键盘焦点的框盖得过它", () => {
    const edge = site.forced.find((rule) => valueOf(rule, "outline") === "1px solid");
    // 写在 :where 里才不比 :focus-visible 优先。
    expect(edge?.selector).toMatch(/^:where\(.*\)$/s);
    // 类名开头或空格后面的 bg-，不含 hover:bg- 这类要满足条件才有的底色。
    expect(edge?.selector).toContain('[class^="bg-"]:not(:empty)');
    expect(edge?.selector).toContain('[class*=" bg-"]:not(:empty)');
  });

  it("styles.css 里自己带底色或阴影的类，那一段都管到", () => {
    const drawn = site.usual.filter((rule) => paints(rule) || rule.nodes.some((node) => (node.type === "atrule" && node.name === "apply" && /(^|\s)(bg|shadow)-/.test(node.params)) || (node.type === "decl" && node.prop === "box-shadow")));
    // 只看选择器最后一段：.prose-doc blockquote.is-warn 看 blockquote。
    const names = new Set(drawn.flatMap((rule) => rule.selectors).map((selector) => selector.replace(/\([^)]*\)/g, "").split(/\s+/).pop()!.match(/[\w-]+/)![0]));
    expect(names).toContain("tile");
    const unhandled = [...names].filter((name) => !site.mentions(name)).sort();
    expect(unhandled).toEqual([
      "body", // 整页的底色，系统会换
      "code", // 等宽字体已经分得出来，整篇文档每个都描框反而乱
      "from", // 演示里那圈扩散的动画
      "selection", // 系统有自己的选中色
      "table-wrap", // 只是提示表格还能往旁边滚
      "to",
    ]);
  });

  it("主按钮、选中的和当前的，都换成系统的选中色", () => {
    const filled = site.forced.find((rule) => valueOf(rule, "color") === "HighlightText")!;
    expect(filled.selectors).toEqual(expect.arrayContaining([".bg-primary-solid", '[role="tab"][aria-selected="true"]', '[aria-current="page"]']));
    const platforms = new Set(site.usual.flatMap((rule) => rule.selectors).filter((selector) => /\.os-button$/.test(selector)).map((selector) => selector.match(/data-platform="(\w+)"/)![1]));
    expect(platforms.size).toBe(3);
    const own = filled.selectors.find((selector) => selector.endsWith(".os-button"));
    for (const platform of platforms) expect(own).toContain(`[data-os="${platform}"] [data-platform="${platform}"]`);
  });

  it("SVG 里的线和填充，除了红色的「断开」都换成系统颜色", () => {
    const used = new Set(site.sources.flatMap(({ text }) => text.match(/(?<![\w:-])(?:stroke|fill)-[a-z][\w-]*(?:\/\d+)?/g) ?? []));
    expect(used).toContain("stroke-text-primary/12");
    // 红色在黑底和白底上都看得清。
    expect([...used].filter((name) => !site.mentions(name)).sort()).toEqual(["fill-danger", "stroke-danger", "stroke-danger-foreground"]);
    // 图标自己写了颜色的，改成跟着旁边的字。
    const icon = site.forced.find((rule) => rule.selector === 'svg[class*="text-"]');
    expect(icon && valueOf(icon, "color")).toBe("inherit");
  });

  it("黑色的单色图标不重画，它们都在保留原色的白底板上", () => {
    const black = site.shapes.filter((shape) => /\bbg-black\b/.test(shape.className));
    expect(black.length).toBeGreaterThan(0);
    expect(black.filter((shape) => !shape.keepsColor).map((shape) => shape.at)).toEqual([]);
  });
});
