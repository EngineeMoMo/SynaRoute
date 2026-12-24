#!/usr/bin/env node
/**
 * 生成网站和程序自带的标题字体，分别写进 site/public/fonts/ 与仓库根目录的 public/fonts/。
 *
 *   npm run fonts                          重新生成（需要联网）
 *   node scripts/gen-fonts.mjs --check     检查网站的字体够不够用，网站构建时会跑
 *   node scripts/gen-fonts.mjs --check --app   连程序的一起检查，仓库根目录的 npm run gates 会跑
 *
 * - `han-900.woff2`：Noto Sans SC 的特粗字重，只含中文标题里出现的字，所以改了标题要重跑。
 *   整套特粗中文字体有几 MB，标题用到的只有一百多个字。网站和程序的标题不同，各有一份。
 * - `barlow-*.woff2`：Barlow 的拉丁字母、数字和标点，和文案无关，一般不用重跑。
 *
 * 字体从 Google Fonts 取，只在运行这个脚本时联网，请求里只有去重排序后的字符表。
 * 访客打开网站、用户打开程序时字体都来自本地，不会连接 Google。
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readDictionary } from "./check-i18n.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, "..");
const appRoot = resolve(siteRoot, "..");
const coverageFile = join(here, "fonts-covered.json");
const FONTS = ["han-900", "barlow-500", "barlow-600", "barlow-800"];

/** styles.css 里 Barlow 特粗的 unicode-range 之外的字符都由汉字字体来画。 */
const byBarlow = (char) => {
  const code = char.codePointAt(0);
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || code === 0x2013;
};

const LATIN = [
  ...Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) => String.fromCodePoint(0x20 + i)),
  ..."©·×–—‘’“”…",
].join("");

const characters = (texts) =>
  [...new Set(texts.join("").replace(/\s/g, ""))].filter((char) => !byBarlow(char)).sort();

/** 网站里用标题字体显示的所有中文：以 .heading、.title 结尾的词条，加上出错页写死的那句。 */
function siteHeadings() {
  const zh = readDictionary("zh");
  const texts = Object.entries(zh)
    .filter(([key]) => /\.(heading|title)$/.test(key))
    .map(([, value]) => value);
  const errorPage = readFileSync(join(siteRoot, "src/components/ErrorBoundary.tsx"), "utf8");
  const heading = errorPage.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  if (!heading) throw new Error("ErrorBoundary.tsx 里找不到标题，先改 gen-fonts.mjs 的取法");
  texts.push(heading[1].replace(/<[^>]*>/g, ""));
  if (texts.length < 20) throw new Error(`只找到 ${texts.length} 个标题词条，检查 gen-fonts.mjs 的取法`);
  return characters(texts);
}

/** 程序的页面标题：导航里的名字（各客户端页用它当标题），加上各页 PageHeader 的 title，和首启向导的标题。 */
function appTitles() {
  const sources = (dir, wanted) =>
    readdirSync(join(appRoot, dir))
      .filter(wanted)
      .map((name) => readFileSync(join(appRoot, dir, name), "utf8"));
  const titleKeys = new Set(
    sources("src/pages", (name) => name.endsWith(".tsx")).flatMap((code) =>
      [...code.matchAll(/<PageHeader\b[\s\S]*?\btitle=\{t\("([^"]+)"\)\}/g)].map(([, key]) => key),
    ),
  );
  if (titleKeys.size < 8) throw new Error(`只找到 ${titleKeys.size} 个页面标题，检查 gen-fonts.mjs 的取法`);
  const texts = sources("src/lib", (name) => /^i18n.*\.ts$/.test(name) && !name.endsWith(".test.ts")).flatMap((code) =>
    [...code.matchAll(/"([\w.-]+)":\s*"((?:[^"\\]|\\.)*)"/g)]
      .filter(([, key]) => key.startsWith("nav.") || key === "onboarding.title" || titleKeys.has(key))
      .map(([, , value]) => value),
  );
  return characters(texts);
}

const TARGETS = {
  网站: { dir: join(siteRoot, "public/fonts"), covered: "han900", wanted: siteHeadings },
  程序: { dir: join(appRoot, "public/fonts"), covered: "app900", wanted: appTitles },
};

function check(names) {
  const coverage = existsSync(coverageFile) ? JSON.parse(readFileSync(coverageFile, "utf8")) : {};
  let failed = false;
  for (const name of names) {
    const { dir, covered, wanted } = TARGETS[name];
    const all = wanted();
    const missing = all.filter((char) => !(coverage[covered] ?? "").includes(char));
    const absent = FONTS.filter((font) => {
      const file = join(dir, `${font}.woff2`);
      return !existsSync(file) || readFileSync(file).subarray(0, 4).toString("latin1") !== "wOF2";
    });
    if (absent.length) console.error(`${name}缺少字体文件：${absent.join("、")}`);
    if (missing.length) console.error(`${name}的标题字体里没有这些字：${missing.join("")}`);
    if (absent.length || missing.length) failed = true;
    else console.log(`${name}的标题字体：${all.length} 个字都有`);
  }
  if (failed) {
    console.error("在 site 目录运行 npm run fonts 重新生成，再提交两个 public/fonts 和 scripts/fonts-covered.json。");
    process.exit(1);
  }
}

async function subset(family, weights, text) {
  const url = new URL("https://fonts.googleapis.com/css2");
  url.searchParams.set("family", `${family}:wght@${weights.join(";")}`);
  url.searchParams.set("text", text);
  // 接口按 User-Agent 决定返回哪种格式，新浏览器才给 woff2
  const headers = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36" };
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${family}: HTTP ${response.status}`);
  const css = await response.text();
  const files = new Map();
  for (const [, block] of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const weight = block.match(/font-weight:\s*(\d+)/)?.[1];
    const source = block.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)\s*format\('woff2'\)/)?.[1];
    if (weight && source) files.set(weight, source);
  }
  return Promise.all(
    weights.map(async (weight) => {
      const source = files.get(String(weight));
      if (!source) throw new Error(`${family} ${weight}: 返回的样式里没有 woff2`);
      const font = await fetch(source, { signal: AbortSignal.timeout(30_000) });
      const bytes = Buffer.from(await font.arrayBuffer());
      if (!font.ok || bytes.subarray(0, 4).toString("latin1") !== "wOF2") throw new Error(`${family} ${weight}: 下载的不是 woff2`);
      return bytes;
    }),
  );
}

async function generate() {
  const weights = [500, 600, 800];
  const names = Object.keys(TARGETS);
  const wanted = names.map((name) => TARGETS[name].wanted().join(""));
  const [barlow, ...han] = await Promise.all([
    subset("Barlow", weights, LATIN),
    ...wanted.map((text) => subset("Noto Sans SC", [900], text)),
  ]);
  names.forEach((name, index) => {
    const { dir } = TARGETS[name];
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "han-900.woff2"), han[index][0]);
    weights.forEach((weight, at) => writeFileSync(join(dir, `barlow-${weight}.woff2`), barlow[at]));
    for (const font of FONTS) {
      console.log(`${name}  ${font}.woff2  ${(statSync(join(dir, `${font}.woff2`)).size / 1024).toFixed(1)} KB`);
    }
  });
  // 字体的许可要求随文件一起分发
  copyFileSync(join(TARGETS.网站.dir, "LICENSE.txt"), join(TARGETS.程序.dir, "LICENSE.txt"));
  writeFileSync(
    coverageFile,
    `${JSON.stringify(Object.fromEntries(names.map((name, index) => [TARGETS[name].covered, wanted[index]])), null, 2)}\n`,
  );
  check(names);
}

if (process.argv.includes("--check")) check(process.argv.includes("--app") ? ["网站", "程序"] : ["网站"]);
else await generate();
