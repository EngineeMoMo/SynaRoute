import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { readFileSync } from "node:fs";
import { renderMarkdown } from "./src/lib/markdown";
import { stripReleaseBoilerplate } from "./src/lib/releaseNotes";

/**
 * 桌面应用的版本号，从**仓库根目录**的 package.json 读（官网自己那份恒为 0.0.0）。
 * 只在取不到 GitHub 发布数据时使用，不手写，免得和应用分叉。
 */
const APP_VERSION: string = JSON.parse(
  readFileSync(path.resolve(__dirname, "../package.json"), "utf8"),
).version;

interface BuildRelease {
  version: string;
  publishedAt: string;
  name: string;
  body: string;
  assets: { name: string; size: number }[];
}

/** scripts/fetch-releases.mjs 在构建前写好的发布数据；没有就返回空数组。 */
function readReleases(): BuildRelease[] {
  try {
    return JSON.parse(
      readFileSync(path.resolve(__dirname, "node_modules/.cache/synaroute-site/releases.json"), "utf8"),
    );
  } catch {
    return [];
  }
}

/**
 * 把发布数据做成两个模块：`latest-release` 很小，进公共脚本；`release-notes` 有二十个版本的
 * 说明，只进更新日志页。
 *
 * 服务端渲染和浏览器用的是同一份构建结果，所以页面接管时内容一定一致，不会重画。
 */
function releaseData(): Plugin {
  const modules: Record<string, () => unknown> = {
    "virtual:latest-release": () => {
      const [latest] = readReleases();
      return latest
        ? { version: latest.version, publishedAt: latest.publishedAt, assets: latest.assets }
        : { version: `v${APP_VERSION}`, publishedAt: "", assets: [] };
    },
    "virtual:release-notes": () =>
      readReleases().map(({ version, publishedAt, body }) => ({
        version,
        publishedAt,
        html: renderMarkdown(stripReleaseBoilerplate(body), { headingOffset: 1 }).html,
      })),
  };
  return {
    name: "synaroute-release-data",
    resolveId: (id) => (id in modules ? `\0${id}` : null),
    load: (id) => (id.startsWith("\0virtual:") && id.slice(1) in modules
      ? `export default ${JSON.stringify(modules[id.slice(1)]())};`
      : null),
  };
}

/** `import doc from "./cli.md"` 直接得到渲染好的标题、正文和目录，浏览器里不需要 Markdown 解析器。 */
function markdown(): Plugin {
  return {
    name: "synaroute-markdown",
    enforce: "pre",
    transform(source, id) {
      if (!id.endsWith(".md")) return null;
      return { code: `export default ${JSON.stringify(renderMarkdown(source))};`, map: { mappings: "" } };
    },
  };
}

// 官网走自定义域名 synaroute.mofamilys.com，站点挂在域名根部，故 base 为 "/"。
// 若将来改回 GitHub Pages 默认域名（engineemomo.github.io/SynaRoute），
// 这里要同步改成 "/SynaRoute/"，并把 config/site.ts 的 url 一起改。
export default defineConfig(({ isSsrBuild }) => ({
  base: "/",
  define: {
    // 页脚年份在构建时定下来：服务端和浏览器各取一次当前年份，跨年那天会对不上。
    __BUILD_YEAR__: JSON.stringify(new Date().getFullYear()),
  },
  plugins: [markdown(), releaseData(), react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // 客户端图标直接用程序的那一份，不另抄
      "@apps": path.resolve(__dirname, "../src/assets/apps"),
    },
  },
  build: {
    /**
     * 显式支持下限，而不是靠 Vite 的默认值（会随版本变）。写成 safari15 是因为
     * 仍有不少老 iPad 停在 iOS 15。
     *
     * ⚠️ target 只降语法，esbuild 从不补 API。`Array.prototype.at` 这类缺口必须靠
     * `src/lib/legacyPolyfills.ts` 垫 —— iOS 15.0~15.3 上 marked 的 `.at()` 曾让文档页整站白屏。
     */
    target: isSsrBuild ? "node20" : ["es2020", "safari15", "chrome87", "firefox78", "edge88"],
    // 预渲染靠它找出每个页面要预加载哪些脚本。scripts/postbuild.mjs 会把它挪走，不发布。
    manifest: !isSsrBuild,
    copyPublicDir: !isSsrBuild,
    // 官网是公开静态站，产物走 CDN 缓存，用内容 hash 即可。
    // 刻意不抄应用侧 vite.config.ts 的 `-b${Date.now()}` 构建号方案 ——
    // 那是为了对抗 WebView2 按文件名命中旧缓存，网站不需要，反而会让每次构建
    // 全量失效 CDN 缓存。
    assetsInlineLimit: 4096,
    rollupOptions: isSsrBuild
      ? {}
      : {
          output: {
            // 只有「构建之后又发布了新版本」时，更新日志页才需要在浏览器里渲染 Markdown，
            // 所以解析器单独成块，平时谁都不下载它。
            manualChunks(id) {
              if (id.includes("node_modules/marked") || id.includes("node_modules/dompurify")) {
                return "markdown";
              }
              return undefined;
            },
          },
        },
  },
  server: {
    // 应用 dev server 固定占用 1420，官网另起端口避免两边同时开发时打架
    port: 1430,
    strictPort: true,
    // 图标在上一级目录里，开发服务器默认不给读
    fs: { allow: [".."] },
  },
}));
