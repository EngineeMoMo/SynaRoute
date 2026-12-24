/**
 * 构建后处理：404 外壳、站点地图、产物检查。
 *
 * 用 Node 脚本而不是 Vite 插件：几件事都是对产物目录做的，也方便单独跑一次核对结果。
 */
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_LANG, LANGS, PAGES, SITE_URL, routeOf } from "./routes.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const problems = [];

// ---- 1. 404.html ----
// GitHub Pages 对未知路径直接返回 404.html。它是没有正文的外壳：脚本启动后显示「没有这个页面」，
// 预渲染也从它读取外壳。
const indexHtml = join(dist, "index.html");
if (!existsSync(indexHtml)) {
  console.error("[postbuild] 找不到 dist/index.html，先运行 vite build");
  process.exit(1);
}
const shell = readFileSync(indexHtml, "utf8");
if (!shell.includes('<div id="root"></div>') || !shell.includes("<!--/page-head-->")) {
  console.error("[postbuild] dist/index.html 不是刚构建出来的外壳（可能已经预渲染过），先重新运行 vite build");
  process.exit(1);
}
writeFileSync(
  join(dist, "404.html"),
  shell.replace("<!--/page-head-->", '<meta name="robots" content="noindex,follow">\n    <!--/page-head-->'),
  "utf8",
);
console.log("[postbuild] 已生成 404.html");

// ---- 2. sitemap.xml ----
// 每个网址都带上另一语言版本的 hreflang，避免中英两版被判为重复内容。
const urls = LANGS.flatMap((lang) =>
  PAGES.map(({ path, priority }) =>
    [
      "  <url>",
      `    <loc>${SITE_URL}${routeOf(lang, path)}</loc>`,
      ...LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${SITE_URL}${routeOf(l, path)}"/>`),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}${routeOf(DEFAULT_LANG, path)}"/>`,
      `    <priority>${priority}</priority>`,
      "  </url>",
    ].join("\n"),
  ),
);
writeFileSync(
  join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`,
  "utf8",
);
console.log(`[postbuild] 已生成 sitemap.xml（${urls.length} 个网址）`);

// ---- 3. 脚本清单 ----
// 预渲染用它找出每个页面要预加载哪些脚本。挪到不发布的 dist-ssr 里，单独重跑预渲染时也还在。
const manifest = join(dist, ".vite", "manifest.json");
if (existsSync(manifest)) {
  renameSync(manifest, join(root, "dist-ssr", "client-manifest.json"));
  rmSync(join(dist, ".vite"), { recursive: true });
}

// ---- 4. 产物检查 ----
// 截图和页面用到的必须一一对应：缺了是破图，多了是没人看的旧图跟着发布。
const registry = readFileSync(join(root, "src/data/screenshots.ts"), "utf8");
const ids = [...registry.matchAll(/\{ id: "([\w-]+)"/g)].map(([, id]) => id);
const small = registry.match(/small: (\d+)/)?.[1];
if (!ids.length || !small) problems.push("读不出 src/data/screenshots.ts 里的截图清单，先改 postbuild.mjs 的取法");
const wanted = new Set(
  LANGS.flatMap((lang) =>
    ids.flatMap((id) => ["light", "dark"].flatMap((theme) => [`${lang}/${id}-${theme}.webp`, `${lang}/${id}-${theme}-${small}.webp`])),
  ),
);
const listFiles = (dir, prefix = "") =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? listFiles(join(dir, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
      )
    : [];
const present = new Set(listFiles(join(dist, "screenshots")));
const missing = [...wanted].filter((file) => !present.has(file));
const extra = [...present].filter((file) => !wanted.has(file));
if (missing.length) problems.push(`缺 ${missing.length} 张截图，运行 npm run shots 重拍：${missing.join("，")}`);
if (extra.length) problems.push(`有 ${extra.length} 张截图没有页面在用：${extra.join("，")}`);
if (!missing.length && !extra.length) console.log(`[postbuild] ${wanted.size} 张截图与页面一一对应`);

// 语法会按 build.target 改写成老浏览器认识的，内置方法不会。用到了比 Safari 15.0 更新的方法，
// 老 iPad 上那一块就会直接报错；src/lib/legacyPolyfills.ts 补过的不算。
const NEWER_THAN_SAFARI_15 = {
  "Array.prototype.at": /\.at\(/,
  "Array.prototype.findLast": /\.findLast(?:Index)?\(/,
  "Array.prototype.toSorted 一类": /\.to(?:Sorted|Reversed|Spliced)\(/,
  "Object.hasOwn": /\bObject\.hasOwn\(/,
  "Object.groupBy": /\b(?:Object|Map)\.groupBy\(/,
  "Promise.withResolvers": /\.withResolvers\(/,
  "AbortSignal.timeout": /\bAbortSignal\.(?:timeout|any)\(/,
  "crypto.randomUUID": /\.randomUUID\(/,
  structuredClone: /\bstructuredClone\(/,
  "正则的后行断言": /\(\?<[=!]/,
};
const polyfills = readFileSync(join(root, "src/lib/legacyPolyfills.ts"), "utf8");
if (/defineProperty\(prototype, "at"/.test(polyfills)) delete NEWER_THAN_SAFARI_15["Array.prototype.at"];
for (const file of readdirSync(join(dist, "assets")).filter((name) => name.endsWith(".js"))) {
  const code = readFileSync(join(dist, "assets", file), "utf8");
  const used = Object.entries(NEWER_THAN_SAFARI_15).filter(([, pattern]) => pattern.test(code));
  if (used.length) problems.push(`${file} 用了老浏览器没有的 ${used.map(([name]) => name).join("、")}，在 legacyPolyfills.ts 里补上或换个写法`);
}

// public/ 会整个复制过来，脚本的临时目录一旦建错地方就会跟着发布。
const hidden = readdirSync(dist).filter((name) => name.startsWith(".") && statSync(join(dist, name)).isDirectory());
if (hidden.length) problems.push(`产物里混入了不该发布的目录：${hidden.join("，")}`);

if (problems.length) {
  for (const problem of problems) console.error(`[postbuild] ✗ ${problem}`);
  process.exit(1);
}
