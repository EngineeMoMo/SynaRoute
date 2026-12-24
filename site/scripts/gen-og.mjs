/**
 * 生成链接分享图：public/og.png（英文）和 public/og-zh.png（中文），1200×630。
 *
 *   npm run icons    改了首页大标题、首屏演示的文字或品牌色后重跑
 *
 * 背景是首页的壁纸，上面是大标题，下面是首页那个演示里的三条 Key：第一条断开，第二条接住。
 * 名字、中文标题和 Key 都在正中间 630 像素宽的范围里，有的软件会把分享图裁成正方形。
 * 用浏览器排版后截图：文字取自词条，颜色取自 src/styles.css，字体和壁纸用 public 里的文件。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome } from "./chrome.mjs";
import { readDictionary } from "./check-i18n.mjs";

const siteDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(siteDir, "public");
const inline = (path, type) => `data:${type};base64,${readFileSync(join(siteDir, path)).toString("base64")}`;

const SIZE = { width: 1200, height: 630 };

/** 浅色主题的颜色，直接从样式表里取 */
const tokens = readFileSync(join(siteDir, "src/styles.css"), "utf8").match(/:root \{([^}]+)\}/)[1];

function page(lang) {
  const words = readDictionary(lang);
  const row = (number, name, note, state) => `<li class="${state}">
    <span class="number">${number}</span>
    <p><b>${name}</b><span class="note">${note}</span></p>
  </li>`;
  return `<head><style>
    :root {${tokens}}
    @font-face { font-family: Inter; font-weight: 400 700; src: url(${inline("public/fonts/inter.woff2", "font/woff2")}); unicode-range: U+0020-02FF; }
    @font-face { font-family: Title; font-weight: 600; src: url(${inline("public/fonts/title.woff2", "font/woff2")}); }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    /* 壁纸放大后靠右上角放，标题下面是颜色最浅的那一块 */
    body { height: ${SIZE.height}px; overflow: hidden; background: url(${inline("public/wallpaper-light.webp", "image/webp")}) right top / 1640px auto; color: rgb(var(--text-primary)); font: 400 22px/1.4 Inter, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; }
    b, h1, .name { font-family: Inter, Title; font-weight: 600; }
    .name { display: flex; align-items: center; justify-content: center; gap: 13px; margin-top: 34px; font-size: 27px; letter-spacing: -0.015em; }
    .name img { width: 42px; }
    h1 { margin-top: 14px; text-align: center; line-height: 86px; }
    /* 行末的逗号和句号右边是空的，补一点左边距，看起来才居中 */
    h1.zh { padding-left: 0.4em; font-size: 78px; letter-spacing: -0.03em; }
    h1.en { font-size: 78px; letter-spacing: -0.045em; }
    ul { width: 610px; margin: 30px auto 0; padding: 20px; border-radius: 34px; background: rgb(var(--tile)); box-shadow: 0 0 0 1px rgb(24 18 66 / 0.1), 0 10px 24px -6px rgb(24 18 66 / 0.22), 0 44px 90px -20px rgb(24 18 66 / 0.5); list-style: none; }
    li { display: flex; align-items: center; gap: 18px; height: 80px; padding: 0 26px 0 22px; border-radius: 20px; background: rgb(var(--surface)); box-shadow: var(--shadow-control); }
    li + li { margin-top: 12px; }
    li p { display: flex; flex: 1; align-items: baseline; justify-content: space-between; }
    li b { font-size: 25px; letter-spacing: -0.01em; }
    .number { display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 40px; font-size: 20px; font-weight: 600; background: rgb(var(--fill)); color: rgb(var(--text-secondary)); }
    .note { font-size: 22px; color: rgb(var(--text-secondary)); }
    .failed .number { background: rgb(var(--danger) / 0.12); }
    .failed .number, .failed .note { color: rgb(var(--danger-text)); }
    .hit { box-shadow: 0 0 0 3px rgb(var(--primary-solid)), 0 12px 30px -8px rgb(var(--primary) / 0.45); }
    .hit .number { background: rgb(var(--primary-solid)); color: #fff; }
    .hit .note { color: rgb(var(--primary-text)); }
  </style></head><body>
    <div class="name"><img src="${inline("public/logo-256.png", "image/png")}">SynaRoute</div>
    <h1 class="${lang}">${words["hero.line1.heading"]}<br>${words["hero.line2.heading"]}</h1>
    <ul>
      ${row(1, "relay-a", words["demo.failedNext"], "failed")}
      ${row(2, "relay-b", words["demo.hit"].replace("{ms}", "1240"), "hit")}
      ${row(3, "official", words["demo.standby"], "")}
    </ul>
  </body>`;
}

const chrome = await launchChrome();
try {
  for (const [lang, file] of [["en", "og.png"], ["zh", "og-zh.png"]]) {
    const tab = await chrome.newTab(SIZE);
    await tab.evaluate(`(async () => {
      document.documentElement.innerHTML = ${JSON.stringify(page(lang))};
      await Promise.all([...document.fonts].map((font) => font.load()));
      await Promise.all([...document.images].map((image) => image.decode()));
    })()`);
    const lines = await tab.evaluate(`(() => {
      const title = document.querySelector("h1");
      return Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight));
    })()`);
    if (lines !== 2) throw new Error(`${file}：标题排成了 ${lines} 行，调小字号`);
    const { data } = await tab.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(publicDir, file), Buffer.from(data, "base64"));
    console.log(`[gen-og] ${file}  ${(data.length * 0.75 / 1024).toFixed(0)} KB`);
  }
} finally {
  await chrome.close();
}
