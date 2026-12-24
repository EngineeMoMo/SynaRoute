/**
 * 拍官网用的程序截图，写进 public/screenshots/<语言>/。
 *
 *   npm run dev                    （仓库根目录）先启动程序的浏览器预览，端口 1420
 *   npm run shots                  （site 目录）全部重拍
 *   CAPTURE_ONLY=usage,brain npm run shots   只重拍这几张
 *
 * 画面来自程序的浏览器预览：界面是真的，数据是 src/lib/mockData.showcase.ts 里的示例，
 * 不含真实密钥和账号。程序界面改了就重拍，步骤见 site/README.md。
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { launchChrome } from "./chrome.mjs";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP_URL = process.env.APP_URL ?? "http://localhost:1420";

/** 程序窗口的默认大小。两倍像素拍，再缩一张给手机和普通屏幕。 */
const VIEW = { width: 1080, height: 720, scale: 2 };

/** 截图 id → 侧栏里那一项的名字。id 与 src/data/screenshots.ts 一致。 */
const NAV = {
  overview: { zh: "路由总览", en: "Routing overview" },
  client: { zh: "Claude CLI", en: "Claude CLI" },
  usage: { zh: "用量统计", en: "Usage" },
  brain: { zh: "大脑聚合", en: "Brain Aggregation" },
  sessions: { zh: "会话管理", en: "Sessions" },
};

const registry = readFileSync(join(site, "src/data/screenshots.ts"), "utf8");
const registered = [...registry.matchAll(/\{ id: "([\w-]+)"/g)].map(([, id]) => id);
assert.deepEqual(Object.keys(NAV), registered, "NAV 与 src/data/screenshots.ts 里的截图清单不一致");
const [, width, height, small] = registry.match(/width: (\d+), height: (\d+), small: (\d+)/).map(Number);
assert.deepEqual([width, height], [VIEW.width * VIEW.scale, VIEW.height * VIEW.scale], "截图尺寸与 src/data/screenshots.ts 不一致");

const only = (process.env.CAPTURE_ONLY ?? "").split(",").filter(Boolean);
for (const id of only) assert.ok(NAV[id], `没有叫 ${id} 的截图`);
const ids = only.length ? only : registered;

const button = (name) =>
  `[...document.querySelectorAll("button")].find((e) => (e.getAttribute("aria-label") ?? e.textContent).trim() === ${JSON.stringify(name)})`;

/** 问大脑聚合的问题。回答写在 src/lib/mockData.showcase.ts 的 showcaseAnswer，改一处要两边一起看。 */
const QUESTION = {
  zh: "登录接口偶尔返回 502，重试一次又好了。最可能是哪里的问题？",
  en: "Our login endpoint sometimes returns 502 and a retry works. What is the most likely cause?",
};

/** 有的页面要先操作一下，画面才说得清它是做什么的。 */
const PREPARE = {
  /** 展开「哪些用量没算出花费」 */
  usage: (tab) => tab.evaluate(`document.querySelector("main details > summary").click()`),
  /** 问一个问题，等回答出来 */
  async brain(tab, lang) {
    await tab.evaluate(`(() => {
      const box = document.querySelector("main textarea");
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, ${JSON.stringify(QUESTION[lang])});
      box.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const ask = button(lang === "zh" ? "开始会诊" : "Start consultation");
    await tab.waitFor(`${ask}?.disabled === false`, "会诊按钮可以点");
    await tab.evaluate(`${ask}.click()`);
    await tab.waitFor(`document.querySelector("main h4")`, "会诊结果");
  },
};

/** 打开程序，藏起「模拟数据」标记。标记必须先出现过，否则连的可能是真实数据。 */
async function openApp(chrome, lang, theme) {
  const tab = await chrome.newTab({ ...VIEW, dark: theme === "dark", still: true, locale: lang === "zh" ? "zh-CN" : "en-US" });
  await tab.goto(`${APP_URL}/?showcase=${lang}`);
  const skip = button(lang === "zh" ? "跳过" : "Skip");
  await tab.waitFor(skip, "首次使用的向导");
  await tab.evaluate(`${skip}.click()`);
  await tab.waitFor(`!document.querySelector('[role="dialog"]')`, "向导关闭");
  const badge = `document.querySelector('[title*="浏览器预览模式"], [title*="Browser preview mode"]')`;
  assert.ok(await tab.evaluate(`Boolean(${badge})`), "没有看到「模拟数据」标记，停止截图：画面里可能是真实数据");
  await tab.evaluate(`(() => {
    const style = document.createElement("style");
    style.textContent = '[title*="浏览器预览模式"], [title*="Browser preview mode"] { display: none !important; }';
    document.head.append(style);
  })()`);
  return tab;
}

async function capture(tab, id, lang) {
  const entry = `[...document.querySelectorAll("aside button")].find((e) => (e.getAttribute("aria-label") ?? e.textContent).trim().startsWith(${JSON.stringify(NAV[id][lang])}))`;
  assert.ok(await tab.evaluate(`Boolean(${entry})`), `侧栏里没有「${NAV[id][lang]}」`);
  await tab.evaluate(`${entry}.click()`);
  await sleep(1200); // 示例数据有模拟的延迟
  await PREPARE[id]?.(tab, lang);
  await sleep(200);
  await tab.evaluate("document.fonts.ready.then(() => document.activeElement?.blur())");

  // 出错页绝不能进官网：曾经把一张出错页拍成产品截图发布过。文字对应程序里的 renderError.title。
  const text = await tab.evaluate("document.body.innerText");
  assert.doesNotMatch(text, /没有显示出来|could not be displayed|Failed to fetch dynamically imported module|ChunkLoadError/, "页面出错，没有截图");
  if (lang === "en") {
    // 单独一个字的是厂商图标里的字，不算
    const chinese = [...new Set(text.split("\n").filter((line) => line.trim().length > 1 && /[\u4e00-\u9fff]/.test(line)))];
    if (chinese.length) console.warn(`  ⚠ ${id} 的英文界面里有中文：${chinese.join(" / ").slice(0, 200)}`);
  }

  const { data } = await tab.send("Page.captureScreenshot", { format: "webp", quality: 88 });
  const resized = await tab.evaluate(`(async () => {
    const image = new Image();
    image.src = "data:image/webp;base64,${data}";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = ${small};
    canvas.height = image.height * ${small} / image.width;
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.86).split(",")[1];
  })()`);
  return { "": data, [`-${small}`]: resized };
}

await fetch(APP_URL, { signal: AbortSignal.timeout(5000) }).catch(() => {
  console.error(`${APP_URL} 打不开，先在仓库根目录运行 npm run dev`);
  process.exit(1);
});

// 每种语言和主题各开一个浏览器：同一个浏览器里只有一个标签页能全速绘制
const browsers = [];
try {
  // 全部拍完再写文件：中途失败时原来那套图原样保留
  const files = new Map();
  await Promise.all(
    ["zh", "en"].flatMap((lang) =>
      ["light", "dark"].map(async (theme) => {
        const chrome = await launchChrome();
        browsers.push(chrome);
        const tab = await openApp(chrome, lang, theme);
        for (const id of ids) {
          for (const [suffix, data] of Object.entries(await capture(tab, id, lang))) {
            files.set(`${lang}/${id}-${theme}${suffix}.webp`, Buffer.from(data, "base64"));
          }
        }
      }),
    ),
  );
  let bytes = 0;
  for (const [file, data] of files) {
    const path = join(site, "public/screenshots", file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
    bytes += data.length;
  }
  console.log(`[shots] 已更新 ${files.size} 张截图，共 ${(bytes / 1024 / 1024).toFixed(1)} MB`);
} catch (error) {
  console.error(`[shots] 失败，没有改动任何截图：${error.message}`);
  process.exitCode = 1;
} finally {
  await Promise.all(browsers.map((chrome) => chrome.close()));
}
