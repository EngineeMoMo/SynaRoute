/**
 * 全站路由的唯一清单。站点地图、预渲染和检查脚本都从这里读。
 *
 * 加页面时改两处：这里和 src/App.tsx 的路由表。
 * `module` 和 `content` 只用来给每个页面写预加载标签：HTML 一到浏览器就并行取这一页的脚本，
 * 不必等入口脚本执行完才发现还缺哪一块。
 */
export const SITE_URL = "https://synaroute.mofamilys.com";
export const LANGS = ["zh", "en"];
export const DEFAULT_LANG = "en";

export const PAGES = [
  { path: "", module: "src/pages/HomePage.tsx", priority: "1.0" },
  { path: "features", module: "src/pages/FeaturesPage.tsx", priority: "0.8" },
  { path: "download", module: "src/pages/DownloadPage.tsx", priority: "0.8" },
  { path: "docs", module: "src/pages/DocsIndexPage.tsx", priority: "0.8" },
  { path: "docs/cli", module: "src/pages/DocPage.tsx", content: "cli", priority: "0.8" },
  { path: "docs/clients", module: "src/pages/DocPage.tsx", content: "clients", priority: "0.8" },
  { path: "docs/routing", module: "src/pages/DocPage.tsx", content: "routing", priority: "0.8" },
  { path: "docs/brain", module: "src/pages/DocPage.tsx", content: "brain", priority: "0.8" },
  { path: "docs/mcp", module: "src/pages/DocPage.tsx", content: "mcp", priority: "0.8" },
  { path: "docs/skills", module: "src/pages/DocPage.tsx", content: "skills", priority: "0.8" },
  { path: "changelog", module: "src/pages/ChangelogPage.tsx", priority: "0.6" },
  { path: "privacy", module: "src/pages/LegalPage.tsx", content: "privacy", priority: "0.6" },
  { path: "terms", module: "src/pages/LegalPage.tsx", content: "terms", priority: "0.6" },
];

/** 带语言前缀、不带结尾斜杠的规范路径，例如 `/zh/docs/cli`。 */
export function routeOf(lang, path) {
  return `/${lang}${path ? `/${path}` : ""}`;
}
