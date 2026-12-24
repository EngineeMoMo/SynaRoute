import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, type Dirent } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

/**
 * 防「静默失效的类名」回归。
 *
 * 本仓已被这类问题咬过两次，共同特征是：**类名写错不报错、只是一条 CSS 都不生成**，
 * 元素照常渲染，缺的那部分视觉（底色 / 动效）悄悄没有，肉眼极难发现。
 *
 * 1. Tailwind 透明度修饰符只认标度内的值 —— `bg-warning/8` 曾全仓 20 处无底色
 *    （已在 tailwind.config.js 补 8 / 12 两档）。
 * 2. `animate-in` / `fade-in-0` / `zoom-in-95` / `slide-in-from-bottom-4` 这套类名
 *    来自 `tailwindcss-animate` 插件，而本仓 `plugins: []` —— 用了就是零 CSS。
 *    现改为在 styles.css 里自建 keyframes。
 *
 * 判据取自**产物 CSS**而不是源码：源码写了什么不代表编译出了什么，这正是两次事故的根因。
 *
 * **本文件刻意放在 `tests/` 而不是 `src/`**：它要用 node:fs 读产物，而 `tsconfig.json`
 * 的 `include` 只有 `src`、且没装 `@types/node` —— 放进 src 会让 `npm run build`
 * （= `tsc && vite build`）因找不到 node 模块类型而直接失败。vitest 默认扫全仓，照样能跑到。
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * 取产物 CSS 全文。
 *
 * 🔴 **产物比源码旧就必须重建，不能只在「一个 CSS 都没有」时重建。**
 *
 * 上一版的条件是 `files.length === 0`，于是一份**陈旧** `dist/` 会让整组断言恒绿：
 * 把 `tailwind.config.js` 里 8 / 12 两档删掉（= 缺陷本体）而不重建，读到的仍是旧 CSS、
 * 里面照样有 `.bg-warning\/8` → 全绿。而 `npm test` 走 `vitest run`、**不构建**
 * （只有 `npm run build` 才会 `vite build` 再跑 check:tailwind），所以这条路是常态而非边缘。
 *
 * 同本仓 `cp -p` 那条教训的同一族：**判据的证据是缓存产物时，必须先证明缓存不比源码旧。**
 */
function readBuiltCss(): string {
  const assets = join(ROOT, "dist", "assets");
  const cssFiles = () => {
    try {
      return readdirSync(assets).filter((f) => f.endsWith(".css"));
    } catch {
      return [] as string[];
    }
  };
  /** 源码侧最新的 mtime：tailwind 配置 + 全部会产出类名的源文件。 */
  const newestSource = (): number => {
    let newest = 0;
    const bump = (p: string) => {
      try {
        newest = Math.max(newest, statSync(p).mtimeMs);
      } catch {
        /* 不存在就跳过 */
      }
    };
    bump(join(ROOT, "tailwind.config.js"));
    const walk = (dir: string) => {
      let entries: Dirent[];
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx?|css)$/.test(e.name)) bump(p);
      }
    };
    walk(join(ROOT, "src"));
    return newest;
  };
  const oldestCss = (files: string[]): number =>
    files.reduce((min, f) => Math.min(min, statSync(join(assets, f)).mtimeMs), Infinity);

  let files = cssFiles();
  // 取**最旧**的产物与**最新**的源码比：任一片 CSS 落后于任一处源码改动即视为陈旧。
  if (files.length === 0 || oldestCss(files) < newestSource()) {
    execSync("npm run build", { cwd: ROOT, stdio: "ignore" });
    files = cssFiles();
  }
  expect(files.length, "构建后仍没有产物 CSS —— 判据失去证据来源").toBeGreaterThan(0);
  return files.map((f) => readFileSync(join(assets, f), "utf8")).join("\n");
}

/** 转义成 CSS 选择器里的写法：hover:bg-danger/8 → .hover\:bg-danger\/8 */
const sel = (cls: string) => "." + cls.replace(/[/:]/g, "\\$&");

describe("静默失效的类名（判据取自产物 CSS）", () => {
  const css = readBuiltCss();

  // 只列代码里真在用的：标签、选中项的 12% 底色。
  it.each(["bg-info/12", "bg-success/12", "bg-danger/12", "bg-primary/12"])(
    "透明度修饰符 %s 生成了真实 CSS 规则",
    (cls) => {
      // 若有人把 tailwind.config.js 里 opacity 的 8 / 12 两档删掉，这里会红。
      expect(css).toContain(sel(cls));
    },
  );

  it.each(["animate-in", "fade-in-0", "zoom-in-95", "slide-in-from-bottom-4"])(
    "入场动效类 %s 生成了真实 CSS 规则",
    (cls) => {
      // 若有人删掉 styles.css 里自建的那段（以为 Tailwind 自带），或改用
      // tailwindcss-animate 的类名却没装插件，这里会红。
      expect(css).toContain(sel(cls));
    },
  );

  it.each(["status-pulse", "status-shake"])("状态动效类 %s 生成了真实 CSS 规则", (cls) => {
    // 这两个是自建类（UI-1），同样不属于 Tailwind 内置——删了 styles.css 里对应段落
    // 就会静默失效：徽标照常渲染、只是不再有脉冲/抖动。
    expect(css).toContain(sel(cls));
  });

  it.each(["forced-colors:border", "forced-colors:border-2"])("高对比度主题下的边线 %s 生成了真实 CSS 规则", (cls) => {
    expect(css).toContain(sel(cls));
  });

  it.each(["bg-primary-solid", "bg-warning-soft", "text-danger-foreground", "text-primary-foreground"])("带下级的颜色 %s 已在 Tailwind 注册（未注册则零 CSS）", (cls) => {
    // 下级颜色没在 tailwind.config.js 里注册时不报错，也不生成任何规则：
    // 实心按钮会变成没有底色、只剩白字。
    expect(css).toContain(sel(cls));
  });

  it("状态色写文字和画线用不同的值", () => {
    // text-danger 取 --danger-text，bg-danger / border-danger 取 --danger。textColor 那段配置若被删掉，
    // 小字会退回画线用的颜色，对比度不够而界面上看不出原因。
    expect(css).toMatch(/\.text-danger\{[^}]*--danger-text/);
    expect(css).toMatch(/\.text-primary\{[^}]*--primary-text/);
    expect(css).toMatch(/\.bg-danger\{[^}]*--danger\)/);
  });

  it("动效尊重 prefers-reduced-motion（无障碍要求，不是可选装饰）", () => {
    // 无限循环的脉冲对前庭敏感用户是实际障碍。这条兜底若被删掉，
    // 表现是「功能全对、但开了系统减少动效的用户仍会看到动画」——没人会报这个 bug。
    expect(css).toContain("prefers-reduced-motion");
    // 且必须真的把两个自建动效关掉，不能只写个空媒体查询
    const mq = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\}\s*\}/);
    expect(mq, "未找到 prefers-reduced-motion 媒体查询块").not.toBeNull();
    expect(mq![1]).toMatch(/status-pulse/);
    expect(mq![1]).toMatch(/status-shake/);
  });

  it("一直循环的动画（转圈、脉冲），开了「减少动态效果」都会停", () => {
    const selectors = (text: string, rule: RegExp) => [...text.matchAll(rule)].flatMap((m) => m[1].split(",").map((s) => s.trim().replace("::", ":")));
    const reduced = [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]*\{[^{}]*\})*)/g)].map((m) => m[1]).join("");
    const looping = selectors(css, /([^{}]+)\{[^{}]*animation:[^;{}]*infinite/g);
    const stopped = selectors(reduced, /([^{}]+)\{[^{}]*animation:\s*none/g);
    expect(looping, "一条循环动画都没找到，是写法变了，不是真的没有").toContain(".animate-spin");
    expect(looping.filter((selector) => !stopped.includes(selector))).toEqual([]);
  });

  it("动效类引用的 keyframes 都真的有定义（不能只引用不定义）", () => {
    // 从 CSS 里把 animation-name 引用到的自建动效名抓出来，逐个确认有对应 @keyframes。
    // 名字打错时（typo）类名与规则都在、动画却不会跑——这正是最难肉眼发现的形态。
    //
    // 正则**不能假设 `{` 前后有空格**：产物 CSS 是压缩过的（`.fade-in-0{animation-name:x}`），
    // 按未压缩格式写的模式会一条都匹配不到，于是「零引用」被误读成「全都合规」而恒绿。
    // 这个测试自己就先踩过一次，故此处显式断言引用数下限。
    const referenced = new Set(
      [...css.matchAll(/animation-name:\s*(synaroute-[a-z-]+)/g)].map((m) => m[1]),
    );
    // 三个自建动效各至少被一个类引用；抓不到就说明自建段被删了或模式失配。
    expect(referenced.size).toBeGreaterThanOrEqual(3);

    // 定义侧要**精确整名**比对，不能用 `toContain("@keyframes " + name)`：
    // 名字打错成 `synaroute-fade-slide-up-TYPO` 时，它把正确名当前缀包含，
    // 子串断言照样通过 —— 缺失的定义会被判成存在（此处踩过一次）。
    const defined = new Set(
      [...css.matchAll(/@keyframes\s+([A-Za-z0-9_-]+)/g)].map((m) => m[1]),
    );
    for (const name of referenced) {
      expect(defined.has(name), `${name} 被引用但没有 @keyframes 定义`).toBe(true);
    }
  });

  it("源码里用到的 /N 透明度修饰符都落在 Tailwind 标度内", () => {
    // 全仓扫源码，收集 bg-/text-/border- 等后带 /数字 的类名，
    // 逐个确认它是 5 的倍数或 tailwind.config.js 显式补过的档位。
    const allowed = new Set([0, 5, 8, 12, 100]);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name)) files.push(p);
      }
    };
    walk(join(ROOT, "src"));

    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/\b(?:bg|text|border|ring|from|to)-[a-z-]+\/(\d{1,3})\b/g)) {
        const n = Number(m[1]);
        if (n % 5 !== 0 && !allowed.has(n)) offenders.push(`${f}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
