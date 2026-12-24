/**
 * 生成链接分享图：public/og.png（英文）和 public/og-zh.png（中文），1200×630。
 *
 *   npm run icons    改了首页大标题或品牌色后重跑
 *
 * 画面与首页首屏一致：大标题，下面是第一条 Key 断开、请求走第二条的线路。
 * 用浏览器排版后截图，标题直接取自词条，字体用 public/fonts 里的那几个文件。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome } from "./chrome.mjs";
import { readDictionary } from "./check-i18n.mjs";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "../public");
const inline = (file, type) => `data:${type};base64,${readFileSync(join(publicDir, file)).toString("base64")}`;

const SIZE = { width: 1200, height: 630 };
/** 颜色与 src/styles.css 的浅色主题一致 */
const COLOR = { background: "#eef0f4", ink: "#15131f", rail: "#cdd0da", primary: "#6d5ef7", danger: "#d92d33", go: "#ffc21a" };
const TRACK = { main: 548, exit: 418, keys: [300, 620, 940] };

function svg() {
  const { main, exit, keys } = TRACK;
  const branch = (x) => `M${x} ${main} L${x + main - exit} ${exit} H${SIZE.width}`;
  const node = (x, color) => `<circle cx="${x}" cy="${main}" r="18" fill="#fff" stroke="${color}" stroke-width="9"/>`;
  return `<svg width="${SIZE.width}" height="${SIZE.height}" fill="none" stroke-linejoin="round">
    <g stroke="${COLOR.rail}" stroke-width="16"><path d="M0 ${main} H${SIZE.width}"/>${keys.map((x) => `<path d="${branch(x)}"/>`).join("")}</g>
    <path d="M0 ${main} H${keys[1]} ${branch(keys[1]).replace(/^M\S+ \S+ /, "")}" stroke="${COLOR.primary}" stroke-width="16"/>
    <path d="M${keys[0] + 34} ${main - 76} l42 42" stroke="${COLOR.danger}" stroke-width="12"/>
    ${node(keys[0], COLOR.danger)}${node(keys[1], COLOR.primary)}${node(keys[2], COLOR.rail)}
    <rect x="98" y="${main - 13}" width="54" height="26" rx="5" fill="${COLOR.go}" stroke="${COLOR.ink}" stroke-width="5"/>
  </svg>`;
}

function page(lang) {
  const words = readDictionary(lang);
  return `<head><style>
    @font-face { font-family: Barlow; font-weight: 600; src: url(${inline("fonts/barlow-600.woff2", "font/woff2")}); }
    @font-face { font-family: Barlow; font-weight: 800; src: url(${inline("fonts/barlow-800.woff2", "font/woff2")}); unicode-range: U+0020-007E; }
    @font-face { font-family: Han; font-weight: 900; src: url(${inline("fonts/han-900.woff2", "font/woff2")}); }
    body { margin: 0; background: ${COLOR.background}; color: ${COLOR.ink}; }
    svg { position: absolute; inset: 0; }
    .name { position: absolute; left: 72px; top: 52px; display: flex; align-items: center; gap: 16px; font: 600 34px Barlow; }
    .name img { width: 52px; }
    h1 { position: absolute; left: 68px; top: 130px; margin: 0; font-family: Barlow, Han; font-weight: 900; }
    h1.zh { font-size: 112px; line-height: 1.12; letter-spacing: -0.035em; }
    h1.en { font-size: 108px; line-height: 1; letter-spacing: -0.02em; }
  </style></head><body>${svg()}
    <div class="name"><img src="${inline("logo-256.png", "image/png")}">SynaRoute</div>
    <h1 class="${lang}">${words["hero.line1.heading"]}<br>${words["hero.line2.heading"]}</h1>
  </body>`;
}

const chrome = await launchChrome();
try {
  for (const [lang, file] of [["en", "og.png"], ["zh", "og-zh.png"]]) {
    const tab = await chrome.newTab(SIZE);
    await tab.evaluate(`(async () => {
      document.documentElement.innerHTML = ${JSON.stringify(page(lang))};
      await Promise.all([...document.fonts].map((font) => font.load()));
      await document.querySelector("img").decode();
    })()`);
    const overflow = await tab.evaluate(`document.querySelector("h1").getBoundingClientRect().right > ${SIZE.width - 40}`);
    if (overflow) throw new Error(`${file}：标题放不下，调小字号`);
    const { data } = await tab.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(publicDir, file), Buffer.from(data, "base64"));
    console.log(`[gen-og] ${file}  ${(data.length * 0.75 / 1024).toFixed(0)} KB`);
  }
} finally {
  await chrome.close();
}
