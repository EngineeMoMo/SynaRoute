/**
 * 预渲染：构建时把每个页面写成带完整正文的 HTML，再用真实浏览器核对一遍。
 *
 * 为什么要有它：打开网页就能看到内容，不用等脚本；搜索引擎第一次抓取拿到的也是正文，
 * 不是空壳（空壳曾让这个站掉出索引）。
 *
 * 页面用 React 的服务端渲染生成（src/entry-server.tsx），浏览器里的脚本直接接管这份 HTML，
 * 不清空重画。旧做法是在 Chrome 里跑完再把页面存下来，脚本启动时只能整页重画，
 * 读者会看到内容出现、消失、再出现。
 *
 * 核对在 Chrome 里做，每个网址都要满足：脚本接管后标题还是原来那个元素、正文和 <head>
 * 一个字没变、没有报错、没有加载失败的文件，也没有连到本站和 GitHub 接口以外的地方。
 *
 * `npm run build` 会自动跑；构建过一次之后也可以单独运行 `node scripts/prerender.mjs`。
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { cpus } from "node:os";
import { dirname, extname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchChrome } from "./chrome.mjs";
import { DEFAULT_LANG, LANGS, PAGES, SITE_URL, routeOf } from "./routes.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const read = (file) => readFileSync(join(root, file), "utf8");

// ---------------------------------------------------------------- 生成页面

/** 一个入口文件连同它引用的所有脚本块，去掉外壳里已经有的。 */
function chunksFor(manifest, sources, shell) {
  const files = new Set();
  const visit = (key) => {
    const chunk = manifest[key];
    assert.ok(chunk, `构建清单里没有 ${key}，检查 routes.mjs 里的 module / content`);
    if (files.has(chunk.file)) return;
    files.add(chunk.file);
    for (const imported of chunk.imports ?? []) visit(imported);
  };
  for (const source of sources) visit(source);
  return [...files].filter((file) => !shell.includes(file));
}

async function renderPages() {
  const shell = read("dist/404.html");
  assert.ok(shell.includes('<div id="root"></div>'), "dist/404.html 应当是没有正文的外壳，先重新运行 npm run build");
  const manifest = JSON.parse(read("dist-ssr/client-manifest.json"));

  // React 按这个变量选正式版还是开发版，必须在加载之前定好
  process.env.NODE_ENV = "production";
  const { render } = await import(pathToFileURL(join(root, "dist-ssr/entry-server.js")).href);

  const pages = new Map();
  for (const lang of LANGS) {
    for (const { path, module, content } of PAGES) {
      const route = routeOf(lang, path);
      const { body, head, htmlLang } = await render(route);
      assert.match(body, /<main[\s\S]*<h1/, `${route} 渲染出来没有正文`);
      const scripts = chunksFor(manifest, [module, ...(content ? [`src/content/${lang}/${content}.md`] : [])], shell);
      const fonts = ["barlow-800", ...(lang === "zh" ? ["han-900"] : [])];
      const preloads = [
        ...fonts.map((font) => `<link rel="preload" as="font" type="font/woff2" href="/fonts/${font}.woff2" crossorigin>`),
        ...scripts.map((file) => `<link rel="modulepreload" crossorigin href="/${file}">`),
      ];
      // 用函数返回替换内容：正文里的 `$&` 之类不会被当成替换记号
      const html = shell
        .replace(/<html lang="[^"]*"/, () => `<html lang="${htmlLang}"`)
        .replace(/<!--page-head-->[\s\S]*?<!--\/page-head-->/, () => [head, ...preloads].join("\n    "))
        .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
      pages.set(route, html);
    }
  }
  return pages;
}

/**
 * 每个页面写两份：`zh/docs/cli.html` 和 `zh/docs/cli/index.html`。
 * GitHub Pages 怎么解析不带扩展名的网址没有明确保证，两份都在就一定返回 200。
 * 根网址直接放英文首页，不跳转。
 */
function writePages(pages) {
  for (const [route, html] of pages) {
    for (const file of [`${route}.html`, `${route}/index.html`]) {
      mkdirSync(dirname(join(dist, file)), { recursive: true });
      writeFileSync(join(dist, file), html, "utf8");
    }
  }
  writeFileSync(join(dist, "index.html"), pages.get(routeOf(DEFAULT_LANG, "")), "utf8");
}

// ---------------------------------------------------------------- 在浏览器里核对

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

/** 和 GitHub Pages 一样找文件：原路径、加 .html、目录里的 index.html，都没有就返回 404.html。 */
function startServer() {
  const isFile = (path) => existsSync(path) && statSync(path).isFile();
  const server = createServer((request, response) => {
    const base = join(dist, decodeURIComponent(new URL(request.url, "http://localhost").pathname));
    const file = base.startsWith(dist) && [base, `${base.replace(/[\\/]$/, "")}.html`, join(base, "index.html")].find(isFile);
    const found = file || join(dist, "404.html");
    response.writeHead(file ? 200 : 404, { "Content-Type": TYPES[extname(found)] ?? "application/octet-stream" });
    response.end(readFileSync(found));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/** 核对时 GitHub 接口由这里回答：结果不受网络影响，也不占每小时 60 次的额度。 */
function githubAnswers() {
  const cache = join(root, "node_modules/.cache/synaroute-site/releases.json");
  const releases = (existsSync(cache) ? JSON.parse(readFileSync(cache, "utf8")) : []).map(({ version, publishedAt, ...rest }) => ({
    ...rest,
    tag_name: version,
    published_at: publishedAt,
  }));
  const fallback = { tag_name: `v${JSON.parse(read("../package.json")).version}`, published_at: "", assets: [], body: "" };
  return (url) => (url.includes("/releases/latest") ? (releases[0] ?? fallback) : releases);
}

/** 赶在页面脚本运行之前记下 HTML 里原有的内容，之后拿来比对。 */
const RECORDER = `
  window.__snapshot = () => ({
    heading: document.querySelector("main h1"),
    text: document.querySelector("main")?.textContent ?? "",
    head: [document.title, document.documentElement.lang,
      ...[...document.head.querySelectorAll("meta[name], meta[property], link[rel=canonical], link[rel=alternate]")].map((tag) => tag.outerHTML)].join("\\n"),
  });
  document.addEventListener("readystatechange", () => { window.__before = window.__snapshot(); }, { once: true });
`;

const TAKEN_OVER = `Object.keys(document.querySelector("main h1") ?? {}).some((key) => key.startsWith("__reactFiber$"))`;

/** 取回比对结果；正文有变化时带上第一处不同，方便定位。 */
const COMPARE = `(() => {
  const before = window.__before, after = window.__snapshot();
  const at = [...after.text].findIndex((char, index) => char !== before.text[index]);
  const around = (text) => text.slice(Math.max(0, at - 20), at + 60);
  return {
    path: location.pathname,
    title: document.title,
    robots: document.querySelector('meta[name="robots"]')?.content,
    canonical: document.querySelector('link[rel="canonical"]')?.href ?? null,
    alternates: document.querySelectorAll('link[rel="alternate"][hreflang]').length,
    sameHeading: before.heading === after.heading,
    textChange: before.text === after.text ? "" : "「" + around(before.text) + "」变成「" + around(after.text) + "」",
    headChange: before.head === after.head ? "" : before.head + "\\n变成\\n" + after.head,
  };
})()`;

async function openCheckTab(chrome, origin, answer) {
  const tab = await chrome.newTab();
  let problems = [];
  tab.on("Runtime.exceptionThrown", ({ exceptionDetails }) =>
    problems.push(`脚本报错：${(exceptionDetails.exception?.description ?? exceptionDetails.text).split("\n")[0]}`),
  );
  tab.on("Runtime.consoleAPICalled", ({ type, args }) => {
    if (type === "error" || type === "warning") {
      problems.push(`控制台 ${type}：${args.map((arg) => arg.value ?? arg.description ?? "").join(" ")}`);
    }
  });
  tab.on("Network.requestWillBeSent", ({ request: { url } }) => {
    if (!/^(data|blob):/.test(url) && ![origin, "https://api.github.com"].includes(new URL(url).origin)) {
      problems.push(`连到了站外地址：${url}`);
    }
  });
  tab.on("Network.responseReceived", ({ type, response: { status, url } }) => {
    if (type !== "Document" && status >= 400) problems.push(`加载失败（${status}）：${url}`);
  });
  tab.on("Fetch.requestPaused", ({ requestId, request: { url } }) => {
    tab
      .send("Fetch.fulfillRequest", {
        requestId,
        responseCode: 200,
        responseHeaders: [
          { name: "Access-Control-Allow-Origin", value: "*" },
          { name: "Content-Type", value: "application/json" },
        ],
        body: Buffer.from(JSON.stringify(answer(url))).toString("base64"),
      })
      .catch(() => {}); // 页面已经换走时请求会作废
  });
  await tab.send("Network.enable");
  await tab.send("Fetch.enable", { patterns: [{ urlPattern: "https://api.github.com/*" }] });
  await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: RECORDER });

  /** 打开一个网址，等脚本接管，返回前后比对的结果。 */
  return async (path) => {
    problems = [];
    await tab.goto(origin + path);
    await tab.waitFor(TAKEN_OVER, `${path} 的脚本接管页面`).catch((error) => {
      throw new Error([error.message, ...problems].join("\n    "));
    });
    // 接管之后还有一批更新 <head> 的代码要跑
    await tab.evaluate("new Promise((resolve) => setTimeout(resolve, 60))");
    return { ...(await tab.evaluate(COMPARE)), problems };
  };
}

/** 列出一个网址不符合要求的地方；空数组表示通过。 */
function faultsOf(path, canonicalPath, page) {
  const { textChange, headChange, sameHeading, canonical, robots, alternates } = page;
  const faults = canonicalPath
    ? [
        textChange && `脚本接管后正文变了：${textChange}`,
        headChange && `脚本接管后 <head> 变了：${headChange}`,
        !sameHeading && "标题被重画了，脚本没有接管已有的 HTML",
        canonical !== SITE_URL + canonicalPath && `规范网址是 ${canonical}`,
        robots !== "index,follow" && `索引指令是 ${robots}`,
      ]
    : [
        robots !== "noindex,follow" && `错误页的索引指令是 ${robots}`,
        canonical && `错误页不该有规范网址 ${canonical}`,
        alternates && "错误页不该有语言替代链接",
      ];
  return [page.path !== path && `网址被改成了 ${page.path}`, ...faults, ...page.problems].filter(Boolean);
}

async function verify(routes) {
  const home = routeOf(DEFAULT_LANG, "");
  const doc = routeOf("zh", "docs/cli");
  const queue = [
    ...routes.map((route) => [route, route]),
    // 同一页面的其它写法：内容一样，规范网址指向不带扩展名和结尾斜杠的那个
    ...["/", "/index.html", `${home}/`, `${home}.html`, `${home}/index.html`].map((path) => [path, home]),
    ...[`${doc}/`, `${doc}.html`, `${doc}/index.html`].map((path) => [path, doc]),
    // 不存在的页面：网址不变，显示错误页，不许收录
    ...["/missing", "/de/docs", "/en/docs/missing"].map((path) => [path, null]),
  ];
  const total = queue.length;
  const failures = [];

  const server = await startServer();
  const chrome = await launchChrome();
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const answer = githubAnswers();
    const tabs = Math.min(6, Math.max(2, cpus().length - 1));
    await Promise.all(
      Array.from({ length: tabs }, async () => {
        const open = await openCheckTab(chrome, origin, answer);
        for (let next = queue.shift(); next; next = queue.shift()) {
          const [path, canonicalPath] = next;
          const faults = await open(path).then(
            (page) => faultsOf(path, canonicalPath, page),
            (error) => [error.message],
          );
          if (faults.length) failures.push([path, ...faults].join("\n    "));
        }
      }),
    );
  } finally {
    await chrome.close();
    server.close();
    server.closeAllConnections();
  }
  if (failures.length) throw new Error(`${failures.length} 个网址没通过浏览器核对\n  ${failures.join("\n  ")}`);
  return total;
}

try {
  const pages = await renderPages();
  writePages(pages);
  const sizes = [...pages.values()].map((html) => Buffer.byteLength(html) / 1024);
  console.log(`[prerender] 已生成 ${pages.size} 个页面，每页 ${Math.min(...sizes).toFixed(0)} 到 ${Math.max(...sizes).toFixed(0)} KB`);
  const checked = await verify([...pages.keys()]);
  console.log(`[prerender] ${checked} 个网址在浏览器里核对通过：脚本接管后内容不变，没有报错，没有连到站外`);
} catch (error) {
  console.error(`[prerender] 失败：${error.message}`);
  process.exit(1);
}
