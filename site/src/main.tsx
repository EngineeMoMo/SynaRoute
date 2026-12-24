// 必须是第一个 import：垫片要在任何依赖求值之前执行。
import "./lib/legacyPolyfills";
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles.css";
import { siteConfig } from "@/config/site";
import { watchTheme } from "@/lib/theme";

/** 访问统计：脚本地址和站点 ID 都配了才注入，没配就什么都不做。 */
function mountAnalytics() {
  const { scriptUrl, websiteId } = siteConfig.analytics;
  if (!scriptUrl || !websiteId) return;
  const script = document.createElement("script");
  script.src = scriptUrl;
  script.defer = true;
  script.setAttribute("data-website-id", websiteId);
  document.head.appendChild(script);
}

/**
 * 网站重新部署后，旧页面引用的脚本块已经不在了，点链接会加载失败。
 * 这时整页刷新一次就能拿到新版本；十秒内只刷一次，免得真断网时反复刷新。
 */
window.addEventListener("vite:preloadError", (event) => {
  const key = "synaroute-reloaded-at";
  try {
    if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 10_000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

mountAnalytics();
watchTheme();

const root = document.getElementById("root")!;
const page = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

// 预渲染过的页面里已经有完整内容，React 直接接管，不清空重画。
// 开发环境和 404 外壳是空的，从头渲染。
if (root.hasChildNodes()) hydrateRoot(root, page);
else createRoot(root).render(page);
