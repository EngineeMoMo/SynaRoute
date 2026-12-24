import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, Route, Routes, useLocation, useNavigationType, useParams } from "react-router-dom";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { isLang } from "@/i18n";
import { scrollToId } from "@/lib/motion";
import { normalizeSitePath } from "@/lib/seoPath";
import { useT } from "@/hooks/useLang";

// 加页面时同时改 scripts/routes.mjs（站点地图、预渲染和检查都读那份清单）。
const HomePage = lazy(() => import("@/pages/HomePage"));
const FeaturesPage = lazy(() => import("@/pages/FeaturesPage"));
const DownloadPage = lazy(() => import("@/pages/DownloadPage"));
const DocsIndexPage = lazy(() => import("@/pages/DocsIndexPage"));
const DocPage = lazy(() => import("@/pages/DocPage"));
const ChangelogPage = lazy(() => import("@/pages/ChangelogPage"));
const LegalPage = lazy(() => import("@/pages/LegalPage"));
const NotFoundPage = lazy(() => import("@/pages/NotFoundPage"));

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** 每条浏览记录停留的滚动位置，按「后退」时回到原处。 */
const positions = new Map<string, number>();
let currentKey: string | null = "default";
if (typeof window !== "undefined") {
  window.addEventListener("scroll", () => currentKey && positions.set(currentKey, window.scrollY), { passive: true });
}

/**
 * 换页后的滚动位置：新页面回到顶部，带锚点的滚到锚点，前进和后退回到上次停留的位置，
 * 切换语言时原地不动。
 *
 * 第一次加载不插手 —— 页面内容早就在 HTML 里，脚本接管时读者可能已经往下看了。
 * 记录当前页必须在布局阶段：新页面较短时浏览器会自己调整滚动位置，那次滚动事件
 * 要记到新页面名下，不能把上一页的位置冲掉。
 *
 * 目录里的 `#锚点` 是普通链接，由浏览器自己滚动和恢复；它产生的浏览记录没有 state，靠这一点认出来。
 */
function ScrollManager() {
  const { hash, key, pathname, state } = useLocation();
  const navigationType = useNavigationType();
  const loaded = useRef(false);

  useBrowserLayoutEffect(() => {
    const byRouter = window.history.state !== null;
    currentKey = byRouter ? key : null;
    if (!loaded.current) {
      loaded.current = true;
      return;
    }
    const saved = positions.get(key);
    if (navigationType === "POP") {
      if (byRouter && saved !== undefined) window.scrollTo(0, saved);
    } else if (hash) {
      scrollToId(decodeURIComponent(hash.slice(1)));
    } else if (!(state as { keepScroll?: boolean } | null)?.keepScroll) {
      window.scrollTo(0, 0);
    }
  }, [key, pathname]);

  return null;
}

function LangLayout() {
  const { lang } = useParams();
  const t = useT();
  const location = useLocation();

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:rounded-[10px] focus:bg-primary-solid focus:px-4 focus:py-2 focus:font-semibold focus:text-primary-foreground"
      >
        {t("common.skipToContent")}
      </a>
      <Header />
      <main id="main" tabIndex={-1} className="outline-none">
        {/*
          ErrorBoundary 在顶栏和页脚之内：某一页出错时导航都还在，读者能自己离开。
          它按路径换 key，换页后会重新尝试渲染；Suspense 放在它外面、不随路径重建，
          所以换页时旧页面留在屏幕上，直到新页面的脚本就绪，中间不会闪过「加载中」。
        */}
        <Suspense
          fallback={
            <p className="wrap min-h-[60vh] py-32 text-text-secondary">{t("common.loading")}</p>
          }
        >
          <ErrorBoundary key={location.pathname} label={location.pathname}>
            {isLang(lang) || location.pathname === "/" ? <Outlet /> : <NotFoundPage />}
          </ErrorBoundary>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}

function SiteRoutes() {
  const location = useLocation();
  const pathname = normalizeSitePath(location.pathname);
  return (
    <Routes location={pathname === location.pathname ? undefined : { ...location, pathname }}>
      <Route path="/" element={<LangLayout />}>
        <Route index element={<HomePage />} />
      </Route>

      <Route path="/:lang" element={<LangLayout />}>
        <Route index element={<HomePage />} />
        <Route path="features" element={<FeaturesPage />} />
        <Route path="download" element={<DownloadPage />} />
        <Route path="docs" element={<DocsIndexPage />} />
        <Route path="docs/:slug" element={<DocPage />} />
        <Route path="changelog" element={<ChangelogPage />} />
        <Route path="privacy" element={<LegalPage kind="privacy" />} />
        <Route path="terms" element={<LegalPage kind="terms" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route path="*" element={<LangLayout />} />
    </Routes>
  );
}

/** 路由器由入口提供：浏览器用 BrowserRouter，预渲染用 StaticRouter。 */
export default function App() {
  return (
    <>
      <ScrollManager />
      <SiteRoutes />
    </>
  );
}
