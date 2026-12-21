// 采集官网用的产品截图。
//
// 为什么自己写 CDP 客户端：本机没有 playwright/puppeteer，而只为拍这一组图去装一个
// 会下载整套浏览器的依赖不划算。系统已装 Chrome，直接用它的远程调试协议即可，
// 零新增依赖。
//
// 图片来源是**应用的浏览器预览模式**（走 src/lib/mockData.ts 的示例数据），
// 界面真实、数据是假的，不包含真实密钥或私有厂商地址。详见 capture-shots.md。
//
// 用法：
//   1) 先起应用 dev server：npm run dev（仓库根目录，端口 1420）
//   2) node site/scripts/capture-shots.mjs
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "screenshots");
const APP_URL = process.env.APP_URL ?? "http://localhost:1420";
const DEBUG_PORT = 9222;

// 与 site/src/data/screenshots.ts 的 SHOT_WIDTH / SHOT_HEIGHT 保持一致，改了要两边一起改
const WIDTH = 1440;
const HEIGHT = 900;
const RESPONSIVE_WIDTH = 720;
const RESPONSIVE_HEIGHT = Math.round((HEIGHT * RESPONSIVE_WIDTH) / WIDTH);
const RESPONSIVE_QUALITY = 82;
// 2 倍像素密度：高分屏上不糊。声明尺寸仍按 CSS 像素写在 <img width/height> 上。
const SCALE = 2;

/** 要拍的页面：侧栏按钮的可见文字 → 输出文件名前缀 */
const PAGES = [
  { nav: "Claude CLI", id: "category" },
  { nav: "应用", id: "apps" },
  { nav: "路由总览", id: "overview" },
  { nav: "路由策略", id: "policies" },
  { nav: "Codex 会话", id: "sessions" },
  { nav: "大脑聚合", id: "brain" },
  { nav: "运行日志", id: "logs" },
  { nav: "厂商管理", id: "vendors" },
  { nav: "设置", id: "settings" },
];

// 可选地只重拍某几张：CAPTURE_ONLY=apps 或 CAPTURE_ONLY=apps,sessions
// 不设置时保持原有行为，整套重拍。
const ONLY = new Set((process.env.CAPTURE_ONLY ?? "").split(",").filter(Boolean));

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 极简 CDP 客户端 ----------
class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`CDP 超时: ${method}`));
      }, 30000);
    });
  }
  /** 在页面里求值并取回结果（自动展开 Promise） */
  async evaluate(expression) {
    const r = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text ?? "页面求值异常");
    return r.result.value;
  }
}

async function resizeScreenshot(cdp, data) {
  const source = JSON.stringify(`data:image/webp;base64,${data}`);
  return cdp.evaluate(`(async () => {
    const image = new Image();
    image.src = ${source};
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = ${RESPONSIVE_WIDTH};
    canvas.height = ${RESPONSIVE_HEIGHT};
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建截图缩放画布");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", ${RESPONSIVE_QUALITY}).split(",")[1];
  })()`);
}

async function main() {
  const chrome = CHROME_CANDIDATES.find(existsSync);
  if (!chrome) {
    console.error("找不到 Chrome 或 Edge，请手动按 capture-shots.md 采集");
    process.exit(1);
  }

  // 先确认 dev server 真的在跑 —— 否则会拍到一堆连接失败页，比报错更难发现
  try {
    const res = await fetch(APP_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    console.error(`${APP_URL} 连不上：${e.message}`);
    console.error("请先在仓库根目录跑 `npm run dev`，再执行本脚本。");
    process.exit(1);
  }

  mkdirSync(OUT_DIR, { recursive: true });

  // 临时 Chrome 用户目录**必须放在 public/ 之外**。
  // 之前它建在 public/.chrome-capture，Vite 会把 public/ 整个复制进 dist/ ——
  // 于是 24MB 的浏览器配置目录（含 Cookie/缓存数据库）会被一起发布到公网。
  // 放系统临时目录，并在结束时删掉。
  const profileRoot = resolve(tmpdir());
  const profileDir = resolve(profileRoot, `synaroute-capture-${process.pid}`);
  if (dirname(profileDir) !== profileRoot || existsSync(profileDir)) {
    throw new Error(`无法安全创建临时浏览器目录: ${profileDir}`);
  }

  const proc = spawn(
    chrome,
    [
      "--headless=new",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      // 独立用户目录：避免复用日常配置里的插件/主题影响画面
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: "ignore", detached: false }
  );

  try {
    // 等调试端口就绪
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
        if (targets?.length) break;
      } catch {
        /* 还没起来，继续等 */
      }
      await sleep(250);
    }
    const page = targets?.find((t) => t.type === "page");
    if (!page) throw new Error("拿不到 Chrome 调试目标");

    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener("open", res, { once: true });
      ws.addEventListener("error", rej, { once: true });
    });
    const cdp = new CDP(ws);

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: SCALE,
      mobile: false,
    });

    // `?showcase=1`：让 mock 收敛成健康态（无告警横幅、无失败态徽标、余额都查得到）。
    // 常规预览刻意铺开各种异常态供开发者自检，那不该出现在官网截图里。见 mockData.ts 的 SHOWCASE。
    const shotUrl = APP_URL + (APP_URL.includes("?") ? "&" : "?") + "showcase=1";
    await cdp.send("Page.navigate", { url: shotUrl });
    // 等到侧栏渲染出来才算加载完 —— 单纯等 load 事件时 React 可能还没挂载
    for (let i = 0; i < 60; i++) {
      const ready = await cdp.evaluate(`!!document.querySelector('aside, nav')`);
      if (ready) break;
      await sleep(250);
    }

    // 必须确认是预览模式，否则可能连的是真实后端、画面里有真实数据
    const isMock = await cdp.evaluate(
      `!!document.querySelector('[title*="浏览器预览模式"], [title*="Browser preview mode"]') || ` +
        `document.body.innerText.includes('浏览器预览模式') || ` +
        `document.body.innerText.includes('Browser preview mode') || ` +
        `document.body.innerText.includes('模拟数据') || document.body.innerText.includes('Mock data')`
    );
    if (!isMock) {
      throw new Error("未检测到浏览器预览模式，停止截图");
    }

    // 首启向导（OnboardingWizard）会盖住整个界面，必须先跳过。
    // 它只在「未完成引导 且 一条 Key 都没有」时出现，mock 数据下会命中。
    // 引导状态由异步加载，先等它出现再查找按钮，避免截图时遮罩晚一拍挂载。
    for (let i = 0; i < 40; i++) {
      const visible = await cdp.evaluate("document.body.innerText.includes('欢迎使用') || document.body.innerText.includes('Welcome to')");
      if (visible) break;
      await sleep(150);
    }
    const skipped = await cdp.evaluate(`(() => {
      const btn = [...document.querySelectorAll('button, a')]
        .find(b => ["跳过", "Skip"].includes(b.textContent?.trim()));
      if (!btn) return 'absent';
      btn.click();
      return 'clicked';
    })()`);
    if (skipped === "clicked") {
      await sleep(700);
      const still = await cdp.evaluate(
        "document.body.innerText.includes('欢迎使用') || document.body.innerText.includes('Welcome to')"
      );
      if (still) throw new Error("点了「跳过」但首启向导仍在，会挡住所有截图");
      console.log("  · 已跳过首启向导");
    }

    // 隐藏「浏览器预览模式」角标：它是给开发者看的，出现在官网截图里会让人以为
    // 软件本身带这么一条提示。上面已经用它验过是 mock 数据，验完即可藏。
    await cdp.evaluate(`(() => {
      const s = document.createElement('style');
      s.textContent = '[title*="浏览器预览模式"], [title*="Browser preview mode"] { display: none !important; }';
      document.head.appendChild(s);
    })()`);

    let count = 0;
    const pages = ONLY.size ? PAGES.filter((p) => ONLY.has(p.id)) : PAGES;
    if (ONLY.size > 0 && pages.length === 0) {
      throw new Error(`CAPTURE_ONLY 未匹配任何页面: ${[...ONLY].join(",")}`);
    }
    for (const theme of ["light", "dark"]) {
      // 直接切 <html> 的 dark 类：这是应用 applyTheme 的最终效果（Tailwind darkMode:class），
      // 比去点具体的主题控件稳 —— 控件长什么样会随 UI 改版变化，这个类不会。
      await cdp.evaluate(
        `document.documentElement.classList.toggle('dark', ${theme === "dark"}); ` +
          `document.documentElement.classList.contains('dark')`
      );

      for (const p of pages) {
        const clicked = await cdp.evaluate(`(() => {
          const btns = [...document.querySelectorAll('button, a')];
          const el = btns.find(b => b.textContent.trim() === ${JSON.stringify(p.nav)});
          if (!el) return false;
          el.click();
          return true;
        })()`);
        if (!clicked) {
          console.warn(`  跳过 ${p.id}：侧栏里找不到「${p.nav}」`);
          continue;
        }
        await sleep(900); // 等页面切换与 mock 数据渲染完
        if (p.id === "policies") {
          const selected = await cdp.evaluate(
            `(() => {
              const button = [...document.querySelectorAll('button')]
                .find((item) => item.textContent?.trim() === "敏感内容");
              if (!button) return false;
              button.click();
              return true;
            })()`
          );
          if (selected) await sleep(500);
        }

        // 渲染出错页（如 Vite 动态导入失败）绝不能进官网图库：2026-12-21 的 brain 截图
        // 就是切页后固定等 900ms 直接拍，把「大脑聚合」渲染出错页带上了线。
        // 拍之前先验正文，命中 ErrorBoundary 文案立即中止，旧文件保持不动。
        const renderError = await cdp.evaluate(`(() => {
          const text = document.body?.innerText ?? "";
          if (
            !text.includes("渲染出错") &&
            !text.includes("Failed to fetch dynamically imported module") &&
            !text.includes("ChunkLoadError")
          ) return "";
          return text.slice(0, 200);
        })()`);
        if (renderError) {
          throw new Error(`「${p.nav}」渲染出错，已中止截图（未写入文件）：${renderError}`);
        }

        const { data } = await cdp.send("Page.captureScreenshot", { format: "webp", quality: 90 });
        const file = join(OUT_DIR, `${p.id}-${theme}.webp`);
        writeFileSync(file, Buffer.from(data, "base64"));
        const responsiveData = await resizeScreenshot(cdp, data);
        const responsiveFile = join(OUT_DIR, `${p.id}-${theme}-${RESPONSIVE_WIDTH}.webp`);
        writeFileSync(responsiveFile, Buffer.from(responsiveData, "base64"));
        count++;
        console.log(`  ✓ ${p.id}-${theme}.webp + ${p.id}-${theme}-${RESPONSIVE_WIDTH}.webp`);
      }
    }

    ws.close();
    console.log(`\n[capture] 完成，共 ${count} 张 → ${OUT_DIR}`);
  } finally {
    proc.kill();
    // 等浏览器真正退出再删，否则 Windows 上文件仍被占用、删除会失败
    await sleep(500);
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // 删不掉不算失败：它在系统临时目录里，不会进产物
    }
  }
}

main().catch((e) => {
  console.error("[capture] 失败:", e.message);
  process.exit(1);
});
