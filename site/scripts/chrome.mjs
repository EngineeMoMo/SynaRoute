/**
 * 用系统里的 Chrome 打开页面：预渲染核对、截产品图、人工看排版都用它。
 *
 * 只靠 Node 自带的 WebSocket（Node 22 起是稳定全局）走 Chrome 调试协议，
 * 不装 Playwright 之类会再下载一整套浏览器的依赖。
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const CANDIDATES = [
  process.env.CHROME_PATH,
  process.env.PUPPETEER_EXECUTABLE_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium-browser",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

/** 浏览器启动后把调试地址打印在 stderr 里；端口填 0 由系统分配，同时跑几个构建也不会抢端口。 */
function debugAddress(child) {
  return new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error(`Chrome 没有在 30 秒内启动\n${output}`)), 30_000);
    const finish = (settle, value) => {
      clearTimeout(timer);
      settle(value);
    };
    child.stderr.on("data", (data) => {
      output += data;
      const address = output.match(/ws:\/\/\S+/)?.[0];
      if (address) finish(resolve, address);
    });
    child.once("error", (error) => finish(reject, error));
    child.once("exit", (code) => finish(reject, new Error(`Chrome 启动后就退出了（${code}）\n${output}`)));
  });
}

export async function launchChrome() {
  const executable = CANDIDATES.find((path) => existsSync(path));
  if (!executable) {
    throw new Error(`找不到 Chrome、Edge 或 Chromium，可以用环境变量 CHROME_PATH 指定。\n已找过：${CANDIDATES.join("，")}`);
  }

  // 用独立的用户目录，不受日常浏览器里插件和主题的影响。目录在系统临时文件夹里，用完就删。
  const profile = mkdtempSync(join(tmpdir(), "synaroute-chrome-"));
  const child = spawn(
    executable,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--no-sandbox", // CI 的 Linux 环境需要
      "--force-color-profile=srgb",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  const removeProfile = () => {
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      /* 删不掉也不影响结果：它在系统临时文件夹里，不会进产物 */
    }
  };

  let socket;
  try {
    socket = new WebSocket(await debugAddress(child));
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("连不上 Chrome 的调试端口")), { once: true });
    });
  } catch (error) {
    child.kill();
    removeProfile();
    throw error;
  }

  let lastId = 0;
  const pending = new Map();
  const listeners = new Set();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) {
      for (const listener of listeners) listener(message);
      return;
    }
    const request = pending.get(message.id);
    pending.delete(message.id);
    if (!request) return;
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(`${request.method}：${message.error.message}`));
    else request.resolve(message.result);
  });

  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++lastId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method}：30 秒没有回应`));
      }, 30_000);
      pending.set(id, { method, resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  /** 每个标签页一个独立的浏览上下文，互相不共享存储。 */
  async function newTab({ width = 1280, height = 800, scale = 1, mobile = false, dark = false, still = false, locale } = {}) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId, width, height });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);

    await Promise.all([call("Page.enable"), call("Runtime.enable")]);
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
    await call("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-color-scheme", value: dark ? "dark" : "light" },
        // still：按「减少动态效果」显示，会动的东西停在固定位置，每次截图都一样
        { name: "prefers-reduced-motion", value: still ? "reduce" : "no-preference" },
      ],
    });
    if (locale) await call("Emulation.setLocaleOverride", { locale });

    const tab = {
      send: call,
      on(method, handler) {
        listeners.add((message) => {
          if (message.sessionId === sessionId && message.method === method) handler(message.params);
        });
      },
      goto: async (url) => {
        const { errorText } = await call("Page.navigate", { url });
        if (errorText) throw new Error(`打不开 ${url}：${errorText}`);
      },
      /** 在页面里执行一段表达式并取回结果，Promise 会等到完成。 */
      async evaluate(expression) {
        const { result, exceptionDetails } = await call("Runtime.evaluate", {
          expression,
          returnByValue: true,
          awaitPromise: true,
        });
        if (exceptionDetails) {
          throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        }
        return result.value;
      },
      /** 等一个表达式变真。换页途中执行环境会失效，那几次出错当作「还没好」。 */
      async waitFor(expression, label = expression, timeout = 15_000) {
        const deadline = Date.now() + timeout;
        for (;;) {
          if (await tab.evaluate(`Boolean(${expression})`).catch(() => false)) return;
          if (Date.now() > deadline) throw new Error(`${timeout / 1000} 秒内没有等到：${label}`);
          await sleep(25);
        }
      },
      close: () => send("Target.disposeBrowserContext", { browserContextId }),
    };
    return tab;
  }

  return {
    newTab,
    async close() {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      await Promise.race([send("Browser.close").catch(() => {}), sleep(2000)]);
      await Promise.race([exited, sleep(3000)]);
      if (child.exitCode === null) child.kill();
      removeProfile();
    },
  };
}
