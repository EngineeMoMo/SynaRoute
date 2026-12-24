#!/usr/bin/env node
/**
 * 网站和程序自带的字体：两边的西文都用 Inter，中文都是思源黑体（Noto Sans SC）。
 *
 *   npm run fonts                              改了网站的中文文案后重新生成 title.woff2（需要联网）
 *   node scripts/gen-fonts.mjs --check         检查网站的字体够不够用，网站构建时会跑
 *   node scripts/gen-fonts.mjs --check --app   连程序的一起检查，仓库根目录的 npm run gates 会跑
 *
 * 文件：
 * - `inter.woff2`（两边相同，以程序的为准）：拉丁字母、数字和常用符号，字重 400 到 700。
 * - `title.woff2`（只有网站）：思源黑体的 600 字重，给标题、按钮和加粗的文字用，只含网站文案里
 *   出现的字，所以改了文案要重跑。正文的汉字用访客系统里的字体，不下载。
 * - `han.woff2`（只有程序）：思源黑体的全部常用汉字，1.7 MB。程序装在本地，不用省这点大小。
 *
 * title.woff2 从 Google Fonts 取，只在运行这个脚本时联网，请求里只有去重排序后的字符表。
 * 访客打开网站、用户打开程序时字体都来自本地，不会连接 Google。
 *
 * 程序的两个字体和文案无关，一般不用重做。要重做时先从 github.com/google/fonts 的
 * ofl/notosanssc 和 ofl/inter 下载可变字体，再用 fonttools（pip install fonttools brotli）：
 *
 *   node scripts/gen-fonts.mjs --characters <目录>      写出 han.txt 和 latin.txt
 *   python -m fontTools.subset NotoSansSC.ttf --text-file=han.txt --layout-features= \
 *     --no-hinting --notdef-outline --name-IDs=1,2,3,4,5,6,13,14 --output-file=han-sub.ttf
 *   python -m fontTools.subset Inter.ttf --text-file=latin.txt \
 *     --layout-features=kern,calt,ccmp,locl,mark,mkmk,tnum,case,zero,ss03,cv11 \
 *     --no-hinting --notdef-outline --name-IDs=1,2,3,4,5,6,13,14 --output-file=inter-sub.ttf
 *   python -m fontTools.varLib.instancer han-sub.ttf wght=400:600 -o han.ttf
 *   python -m fontTools.varLib.instancer inter-sub.ttf wght=400:700 -o inter.ttf
 *   python -m fontTools.ttLib.woff2 compress -o han.woff2 han.ttf        （inter 相同）
 */
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readDictionary } from "./check-i18n.mjs";
import { inspectableLines } from "../../scripts/lib/rust-source.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, "..");
const appRoot = resolve(siteRoot, "..");
const siteFonts = join(siteRoot, "public/fonts");
const appFonts = join(appRoot, "public/fonts");
const coverageFile = join(here, "fonts-covered.json");

/** 由 Inter 来画的字符，与两份 styles.css 里 Inter 的 unicode-range 一致。其余的归汉字字体。 */
const INTER_RANGES = readFileSync(join(siteRoot, "src/styles.css"), "utf8")
  .match(/font-family: "Inter";[\s\S]*?unicode-range:([^;]+);/)?.[1]
  .split(",")
  .map((part) => part.trim().replace("U+", "").split("-").map((hex) => Number.parseInt(hex, 16)))
  .map(([from, to = from]) => [from, to]);
if (!INTER_RANGES?.length) throw new Error("styles.css 里找不到 Inter 的 unicode-range，先改 gen-fonts.mjs 的取法");
const byInter = (char) => INTER_RANGES.some(([from, to]) => char.codePointAt(0) >= from && char.codePointAt(0) <= to);

const characters = (texts) => [...new Set(texts.join("").replace(/\s/g, ""))].filter((char) => !byInter(char)).sort();

/**
 * 网站里可能显示成半粗体的中文：全部词条，文档和条款里的标题与加粗文字，出错页写死的那几句。
 * 词条不区分哪些是标题，全都算上只多十几 KB，换来的是改样式时不用想着这张表。
 * 更新日志的内容来自 GitHub，事先不知道有哪些字，所以那里的标题用系统字体（见 styles.css 的 .prose-notes）。
 */
function siteTitles() {
  const words = Object.values(readDictionary("zh"));
  const directory = join(siteRoot, "src/content/zh");
  const documents = readdirSync(directory)
    .filter((name) => name.endsWith(".md"))
    .flatMap((name) => readFileSync(join(directory, name), "utf8").match(/^#{1,4} .+$|\*\*.+?\*\*|^\|.+\|$/gm) ?? []);
  const errorPage = readFileSync(join(siteRoot, "src/components/ErrorBoundary.tsx"), "utf8").match(/render\(\) \{[\s\S]*$/)?.[0];
  if (words.length < 200 || documents.length < 60 || !errorPage) throw new Error("取到的文案太少，检查 gen-fonts.mjs 的取法");
  return characters([...words, ...documents, errorPage.replace(/\/\/.*$/gm, "")]).filter((char) => char > "~");
}

/** han.woff2 里有哪些字：GB2312 的 6763 个汉字和全部符号，另加几个常用的。 */
function appCovered() {
  const decoder = new TextDecoder("gb2312");
  const set = new Set("啰，。、；：？！“”‘’（）《》〈〉「」『』【】—…·～￥％＋－＝／＜＞①②③④⑤⑥⑦⑧⑨⑩");
  for (let high = 0xa1; high <= 0xf7; high++) {
    for (let low = 0xa1; low <= 0xfe; low++) {
      const char = decoder.decode(Uint8Array.of(high, low));
      if (char.length === 1 && char !== "\ufffd") set.add(char);
    }
  }
  return set;
}

/** 程序界面会显示的中文：词条，加上后端返回给界面的消息。注释和测试里的字用户看不到，不算。 */
function appTexts() {
  const files = (dir, wanted) =>
    readdirSync(join(appRoot, dir), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && wanted(entry.name))
      .map((entry) => inspectableLines(readFileSync(join(entry.parentPath ?? entry.path, entry.name), "utf8"), entry.name))
      .map((lines) => lines.map(({ text }) => text).join("\n"));
  const texts = [
    ...files("src/lib", (name) => /^i18n.*\.ts$/.test(name) && !name.endsWith(".test.ts")),
    ...files("src-tauri/src", (name) => name.endsWith(".rs")),
  ];
  if (texts.length < 50) throw new Error(`只找到 ${texts.length} 个文案文件，检查 gen-fonts.mjs 的取法`);
  return [...new Set(texts.join(""))].filter((char) => /\p{Script=Han}/u.test(char));
}

const isFont = (file, bytes) =>
  existsSync(file) && statSync(file).size >= bytes && readFileSync(file).subarray(0, 4).toString("latin1") === "wOF2";

function check(app) {
  const problems = [];
  const covered = existsSync(coverageFile) ? JSON.parse(readFileSync(coverageFile, "utf8")).title : "";
  const titles = siteTitles();
  const missing = titles.filter((char) => !covered.includes(char));
  if (missing.length) problems.push(`网站的标题字体里没有这些字：${missing.join("")}`);
  if (!isFont(join(siteFonts, "title.woff2"), 10_000)) problems.push("网站缺少 title.woff2");
  const same = ["inter.woff2", "LICENSE.txt"].filter(
    (name) => !existsSync(join(siteFonts, name)) || !readFileSync(join(siteFonts, name)).equals(readFileSync(join(appFonts, name))),
  );
  if (same.length) problems.push(`网站的 ${same.join("、")} 和程序的不一样`);
  if (app) {
    const has = appCovered();
    const absent = appTexts().filter((char) => !has.has(char));
    if (absent.length) problems.push(`程序的字体里没有这些字：${absent.join("")}（换一个常用字，或照脚本开头的命令重做字体）`);
    if (!isFont(join(appFonts, "han.woff2"), 1_000_000) || !isFont(join(appFonts, "inter.woff2"), 30_000)) {
      problems.push("程序缺少 han.woff2 或 inter.woff2");
    }
  }
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    console.error("网站的字体在 site 目录运行 npm run fonts 重新生成，再提交 public/fonts 和 scripts/fonts-covered.json。");
    process.exit(1);
  }
  console.log(`字体检查通过：网站文案的 ${titles.length} 个字都有${app ? "，程序文案里的汉字也都有" : ""}`);
}

async function subset(family, weight, text) {
  const url = new URL("https://fonts.googleapis.com/css2");
  url.searchParams.set("family", `${family}:wght@${weight}`);
  url.searchParams.set("text", text);
  // 接口按 User-Agent 决定返回哪种格式，新浏览器才给 woff2
  const headers = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36" };
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${family}: HTTP ${response.status}`);
  const source = (await response.text()).match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)\s*format\('woff2'\)/)?.[1];
  if (!source) throw new Error(`${family} ${weight}: 返回的样式里没有 woff2`);
  const font = await fetch(source, { signal: AbortSignal.timeout(30_000) });
  const bytes = Buffer.from(await font.arrayBuffer());
  if (!font.ok || bytes.subarray(0, 4).toString("latin1") !== "wOF2") throw new Error(`${family} ${weight}: 下载的不是 woff2`);
  return bytes;
}

async function generate() {
  const text = siteTitles().join("");
  const title = await subset("Noto Sans SC", 600, text);
  writeFileSync(join(siteFonts, "title.woff2"), title);
  // 字体的许可要求随文件一起分发
  for (const name of ["inter.woff2", "LICENSE.txt"]) copyFileSync(join(appFonts, name), join(siteFonts, name));
  writeFileSync(coverageFile, `${JSON.stringify({ title: text }, null, 2)}\n`);
  console.log(`title.woff2  ${(title.length / 1024).toFixed(1)} KB`);
  check(false);
}

const target = process.argv[process.argv.indexOf("--characters") + 1];
if (process.argv.includes("--check")) check(process.argv.includes("--app"));
else if (process.argv.includes("--characters")) {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => String.fromCodePoint(from + index)).join("");
  writeFileSync(join(target, "han.txt"), [...appCovered()].filter((char) => char > "~").join(""));
  writeFileSync(
    join(target, "latin.txt"),
    `${range(0x20, 0x7e)}${range(0xa0, 0x17f)}–—‘’“”•…‰′″‹›€™←↑→↓↔↵−∞≈≠≤≥◌✓✕⌃⌘⌥⇧`,
  );
} else await generate();
