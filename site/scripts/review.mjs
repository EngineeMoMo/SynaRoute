/**
 * 改完页面后核对排版。先运行 npm run build，再在另一个终端运行 npm run preview（端口 1430）。
 *
 *   npm run review                      每个页面在五种宽度下有没有横向溢出、文字重叠、文字被盖住
 *   npm run review -- zh en/download    另外把这几页拍成长图，写进 .shots-review/（不入库）
 *
 * 路径不带开头的斜杠：Git Bash 会把以斜杠开头的参数改写成本机路径。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome } from "./chrome.mjs";
import { LANGS, PAGES, routeOf } from "./routes.mjs";

const SITE = process.env.SITE ?? "http://localhost:1430";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../.shots-review");
const WIDTHS = [320, 390, 768, 1024, 1440];
const SHOTS = [390, 1440].flatMap((width) => ["light", "dark"].map((theme) => ({ width, theme })));

const routes = LANGS.flatMap((lang) => PAGES.map(({ path }) => routeOf(lang, path)));
const wanted = process.argv.slice(2).map((path) => `/${path.replace(/^\//, "")}`);
for (const route of wanted) {
  if (!routes.includes(route)) {
    console.error(`没有 ${route} 这个页面，清单在 scripts/routes.mjs`);
    process.exit(1);
  }
}
await fetch(SITE, { signal: AbortSignal.timeout(5000) }).catch(() => {
  console.error(`${SITE} 打不开，先运行 npm run build 和 npm run preview`);
  process.exit(1);
});

async function open(tab, route) {
  await tab.goto(SITE + route);
  await tab.waitFor(
    `Object.keys(document.querySelector("main h1") ?? {}).some((key) => key.startsWith("__reactFiber$"))`,
    `${route} 加载完成`,
  );
}

/** 超出右边的元素。表格和代码块自己能横向滚动，不算。 */
const FIND_OVERFLOW = `(() => {
  const limit = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= limit) return [];
  return [...document.querySelectorAll("body *")]
    .filter((element) => element.getBoundingClientRect().right > limit + 1 && !element.closest("svg, pre, .table-wrap"))
    .map((element) => element.tagName.toLowerCase() + "." + String(element.className).split(" ").slice(0, 4).join("."))
    .slice(0, 5);
})()`;

/** 页面上看得见的每一行文字和它的位置。折叠起来的、滚动到框外的看不见，不算。 */
const TEXT_LINES = `() => {
  const lines = [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = texts.nextNode()); ) {
    const element = node.parentElement;
    const label = node.nodeValue.trim().slice(0, 30);
    const visible = { contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true };
    if (!label || !element.checkVisibility(visible)) continue;
    const frames = [];
    for (let box = element; box !== document.body; box = box.parentElement) {
      if (getComputedStyle(box).overflow !== "visible") frames.push(box.getBoundingClientRect());
    }
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      // 行高里有空白，只比较字本身占的高度
      const gap = Math.max(0, (rect.height - parseFloat(getComputedStyle(element).fontSize)) / 2);
      const line = {
        element,
        label,
        left: Math.max(rect.left, ...frames.map((frame) => frame.left)),
        right: Math.min(rect.right, ...frames.map((frame) => frame.right)),
        top: Math.max(rect.top + gap, ...frames.map((frame) => frame.top)),
        bottom: Math.min(rect.bottom - gap, ...frames.map((frame) => frame.bottom)),
      };
      if (line.right - line.left > 2 && line.bottom - line.top > 2) lines.push(line);
    }
  }
  return lines;
}`;

/** 叠在一起的文字。 */
const FIND_OVERLAP = `(() => {
  const lines = (${TEXT_LINES})().sort((a, b) => a.top - b.top);
  const found = new Set();
  lines.forEach((a, index) => {
    for (const b of lines.slice(index + 1)) {
      if (b.top >= a.bottom) break;
      const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const height = Math.min(a.bottom, b.bottom) - b.top;
      if (a.element !== b.element && width > 2 && height > 3) found.add("「" + a.label + "」和「" + b.label + "」");
    }
  });
  return [...found].slice(0, 5);
})()`;

/** 被图片或色块盖住的文字。顶栏本来就压在滚上去的内容上面，那一条不看。 */
const FIND_COVERED = `(() => {
  const textLines = ${TEXT_LINES};
  const paints = (element) => {
    const { backgroundImage, backgroundColor } = getComputedStyle(element);
    return element.closest("img, svg") || backgroundImage !== "none" || !/^rgba\\(.*, 0\\)$/.test(backgroundColor);
  };
  const header = document.querySelector("header").offsetHeight;
  const found = new Set();
  for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight - header - 60) {
    scrollTo({ top: y, behavior: "instant" });
    for (const { element, label, left, right, top, bottom } of textLines()) {
      if (top < header || bottom > innerHeight) continue;
      const front = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      if (front && !front.contains(element) && !element.contains(front) && paints(front)) found.add("「" + label + "」");
    }
  }
  scrollTo({ top: 0, behavior: "instant" });
  return [...found].slice(0, 5);
})()`;

const LOAD_IMAGES = `(async () => {
  for (const image of document.querySelectorAll("img[loading=lazy]")) image.loading = "eager";
  await Promise.all([...document.images].filter((image) => image.offsetParent).map((image) => image.decode().catch(() => {})));
  await document.fonts.ready;
  await new Promise((resolve) => setTimeout(resolve, 700)); // 等首屏线路画完
})()`;

/** 每项任务一个浏览器：同一个浏览器里只有一个标签页能全速绘制。 */
async function withTab(options, job) {
  const chrome = await launchChrome();
  try {
    return await job(await chrome.newTab(options));
  } finally {
    await chrome.close();
  }
}

let overflows = 0;
let overlaps = 0;
let hidden = 0;
const checks = WIDTHS.map((width) =>
  withTab({ width, height: 800, mobile: width < 700 }, async (tab) => {
    for (const route of routes) {
      await open(tab, route);
      const wide = await tab.evaluate(FIND_OVERFLOW);
      if (wide.length) {
        overflows += 1;
        console.error(`${route} 在 ${width} 像素宽时横向溢出：${wide.join("，")}`);
      }
      const stacked = await tab.evaluate(FIND_OVERLAP);
      if (stacked.length) {
        overlaps += 1;
        console.error(`${route} 在 ${width} 像素宽时文字重叠：${stacked.join("；")}`);
      }
      const covered = await tab.evaluate(FIND_COVERED);
      if (covered.length) {
        hidden += 1;
        console.error(`${route} 在 ${width} 像素宽时文字被盖住：${covered.join("，")}`);
      }
    }
  }),
);
const shots = wanted.length
  ? SHOTS.map(({ width, theme }) =>
      withTab({ width, height: width < 700 ? 844 : 900, mobile: width < 700, dark: theme === "dark" }, async (tab) => {
        for (const route of wanted) {
          await open(tab, route);
          await tab.evaluate(LOAD_IMAGES);
          const height = await tab.evaluate("document.documentElement.scrollHeight");
          const { data } = await tab.send("Page.captureScreenshot", {
            format: "jpeg",
            quality: 82,
            captureBeyondViewport: true,
            clip: { x: 0, y: 0, width, height, scale: 1 },
          });
          mkdirSync(OUT, { recursive: true });
          writeFileSync(join(OUT, `${route.slice(1).replace(/\//g, "-")}-${width}-${theme}.jpg`), Buffer.from(data, "base64"));
        }
      }),
    )
  : [];
await Promise.all([...checks, ...shots]);

console.log(`查了 ${routes.length} 个页面 × ${WIDTHS.length} 种宽度，${overflows} 处横向溢出，${overlaps} 处文字重叠，${hidden} 处文字被盖住`);
if (wanted.length) console.log(`长图在 ${OUT}`);
if (overflows || overlaps || hidden) process.exitCode = 1;
