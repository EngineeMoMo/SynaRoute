import * as React from "react";
import { useEffect, useState } from "react";
import { Sidebar, type NavKey } from "@/components/Sidebar";
import { WorkspaceChrome } from "@/components/WorkspaceChrome";
import { RoutingOverviewPage } from "@/pages/RoutingOverviewPage";
import { CommandPalette } from "@/components/CommandPalette";
import { Toast } from "@/components/Toast";
import { UpdateBanner } from "@/components/UpdateBanner";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ConfigAppliedDialog } from "@/components/ConfigAppliedDialog";
import { ImportConfirmDialog } from "@/components/ImportConfirmDialog";
import { useStore, applyTheme } from "@/store";
import { useBackendEvents, useBackendEvent } from "@/lib/useBackendEvents";
import { makeKeyCopy } from "@/lib/keyCopy";
// 切页动效统一走这里，不许裸调 document.startViewTransition（有硬规则盯着，
// 理由见 lib/motion.ts：那个 API 绕过 CSS 的 prefers-reduced-motion 兜底）。
import { startViewTransition } from "@/lib/motion";
import { api, isTauri } from "@/lib/bridge";
import { requestNotificationPermission } from "@/lib/notifications";
import { useT } from "@/lib/useT";
import type { CategoryType, ProviderKey } from "@/types";

const CATEGORY_KEYS: NavKey[] = ["claude-cli", "claude-desktop", "codex"];
const RoutingPoliciesPage = React.lazy(() => import("@/pages/RoutingPoliciesPage").then((module) => ({ default: module.RoutingPoliciesPage })));
const CategoryPage = React.lazy(() => import("@/pages/CategoryPage").then((module) => ({ default: module.CategoryPage })));
const BrainPage = React.lazy(() => import("@/pages/BrainPage").then((module) => ({ default: module.BrainPage })));
const SkillsPage = React.lazy(() => import("@/pages/SkillsPage").then((module) => ({ default: module.SkillsPage })));
const LogsPage = React.lazy(() => import("@/pages/LogsPage").then((module) => ({ default: module.LogsPage })));
const SessionsPage = React.lazy(() => import("@/pages/SessionsPage").then((module) => ({ default: module.SessionsPage })));
const UsagePage = React.lazy(() => import("@/pages/UsagePage").then((module) => ({ default: module.UsagePage })));
const ReliabilityPage = React.lazy(() => import("@/pages/ReliabilityPage").then((module) => ({ default: module.ReliabilityPage })));
const SettingsPage = React.lazy(() => import("@/pages/SettingsPage").then((module) => ({ default: module.SettingsPage })));
const AboutPage = React.lazy(() => import("@/pages/AboutPage").then((module) => ({ default: module.AboutPage })));
const VendorPage = React.lazy(() => import("@/pages/VendorPage").then((module) => ({ default: module.VendorPage })));
const KeyEditor = React.lazy(() => import("@/components/KeyEditor").then((module) => ({ default: module.KeyEditor })));
const OnboardingWizard = React.lazy(() => import("@/components/OnboardingWizard").then((module) => ({ default: module.OnboardingWizard })));

export default function App() {
  // 细粒度订阅（勿改回整店解构）：App 是根组件，整店订阅会让**整棵树**在任何 store
  // 字段变化时重渲染——包括 LogsPage 每 2s 的 events 刷新。
  const activeCategory = useStore((s) => s.activeCategory);
  const setActiveCategory = useStore((s) => s.setActiveCategory);
  const loadCategory = useStore((s) => s.loadCategory);
  const loadSettings = useStore((s) => s.loadSettings);
  const loadVendors = useStore((s) => s.loadVendors);
  const refreshCategory = useStore((s) => s.refreshCategory);
  const onboarding = useStore((s) => s.onboarding);
  const loadOnboarding = useStore((s) => s.loadOnboarding);

  // 后端状态推送（UX#5）：代理启停、配置落盘、健康态翻转、托盘快切模型等
  // 会由后端主动推过来，界面即时跟随；各页轮询退成 30s 兜底。
  useBackendEvents();

  // synaroute:// 深链接导入：后端收到链接后发信号，这里拉取不含密钥的预览 → 弹确认框。
  const setDeeplinkImport = useStore((s) => s.setDeeplinkImport);
  useBackendEvent(["import-request"], () => {
    void api.deeplinkImportPeek().then((p) => {
      if (p) setDeeplinkImport(p);
    });
  });
  const theme = useStore((s) => s.theme);
  const t = useT();
  const [nav, setNav] = useState<NavKey>("overview");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<ProviderKey | null>(null);
  /**
   * 编辑器的打开序号 —— 进抽屉的 `key` prop，保证**每一次打开都重新挂载**。
   *
   * 光靠 `editingKey?.id` 不够：复制路径下 id 恒为空串，于是「连续复制两条不同的 Key」
   * 会命中「同类型同位置的元素不重新挂载」，抽屉标题换了、表单里还是上一条的内容 ——
   * 与下面那段注释记的事故形态一模一样，只是触发者从「切换编辑对象」变成了「复制」。
   *
   * ⚠️ 只在三个 `open*` 里递增，**不要**在 `onSaved` 里动它：那会让保存后整个抽屉重挂载，
   * 把「测试查询」的结果与未提交草稿在同一帧清空（下面 onSaved 的注释记着这个坑）。
   */
  const [editorSeq, setEditorSeq] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // 初次加载
  useEffect(() => {
    void loadSettings();
    void loadVendors();
    void loadCategory(activeCategory);
    void loadOnboarding();
    // 启动后静默检查更新（失败不弹窗，仅供顶部横幅 / 设置页展示）。
    // 不加 isTauri 守卫：浏览器预览下 bridge 会走 mock，正好能验证横幅布局；
    // 真实环境走 Tauri 命令。两边都不弹窗，失败仅落进 updateCheck.error。
    void useStore.getState().checkForUpdates({ silent: true });
    // 系统通知权限（FR-028 代理健康告警）：应用内警告条不需要权限，但系统级弹窗需要。
    // 只在 Tauri 环境请求（浏览器 mock 没有通知插件）。启动时请求一次：
    // 已授权则静默通过；未决定则弹系统授权框；拒绝则应用内警告条仍工作、仅系统弹窗不弹。
    void requestNotificationPermission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * 全局快捷键 Ctrl/Cmd+K 开关命令面板（UX#7）。
   *
   * 三个判据，每个都对应一类真实故障：
   * - **`e.isComposing` 必须先挡**：中文输入法组字期间的 keydown 属于输入法，
   *   抢走会打断组字。本项目的 Key 备注名、大脑提示词都是中文输入重灾区。
   * - **用 `e.code === "KeyK"` 打头**：它是物理键位、与键盘布局无关；`e.key` 在
   *   非 US 布局下可能不是 "k"。两者都判是为了兼容 code 缺失的老 WebView。
   * - **排除 `altKey`**：避免和 Ctrl+Alt+K 一类输入法/系统组合抢键。
   *
   * 刻意**不检测 activeElement 是不是输入框**：Ctrl+K 带修饰键，不存在裸字母冲突；
   * 加了反而会让用户在面板自己的搜索框里按 Ctrl+K 关不掉面板。
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const isK = e.code === "KeyK" || e.key?.toLowerCase() === "k";
      if (isK && (e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault();
        setPaletteOpen((v) => !v); // 再按一次关闭
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 窗口重新聚焦/可见时立即刷新到磁盘最新（纵深防御）。
  // 场景：单实例锁二次唤起已有窗口、用户切回窗口、外部改了配置——避免继续展示
  // 「进程启动那一刻」的陈旧快照（如 Key 数与磁盘背离）。这是对 CategoryPage 5s
  // 轮询 + 后端 mtime 自愈的补充：把「最坏等 5s」提前到「切回即最新」。
  useEffect(() => {
    let last = 0;
    const refresh = () => {
      const now = Date.now();
      if (now - last < 800) return; // 轻防抖：focus 与 visibilitychange 可能同刻触发
      last = now;
      void refreshCategory();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refreshCategory]);

  // 跟随系统主题变化
  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyTheme("system");
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme]);

  /**
   * 切页。包在视图过渡里：主区内容交叉淡化 + 8px 位移，页头图标/标题与侧栏选中条
   * 作为**共享元素**连续移动（编排见 styles.css 末尾的 ::view-transition-* 段）。
   *
   * 🔴 两个状态更新必须在**同一个** mutate 里：分开调会让过渡截到中间态
   *（页头已经换了、列表还是旧分类的），那比没有过渡更糟。
   *
   * 不支持 / 用户要求减少动态效果 / 已有过渡在跑时，`startViewTransition` 直接
   * 同步执行回调，导航照常生效 —— 动效是附加层，不是功能的前置条件。
   */
  const handleNav = (key: NavKey) => {
    startViewTransition(() => {
      setNav(key);
      if (CATEGORY_KEYS.includes(key)) {
        setActiveCategory(key as CategoryType);
      }
    });
  };

  // useCallback 包住（PERF-2）：这两个回调会一路传到 KeyCard 的 props 上，
  // 而 KeyCard 是 memo 组件 —— 每次 App 重渲染都造新函数的话，memo 的浅比较在
  // onEdit 这一项上就失败，N 张卡片照样全量重渲染。App 订阅了多个 store 字段
  // （theme/onboarding/activeCategory…），它的重渲染并不罕见，所以这里必须稳。
  // setState 函数本身是稳定的，故依赖数组为空。
  const openAdd = React.useCallback(() => {
    setEditingKey(null);
    setEditorSeq((s) => s + 1);
    setEditorOpen(true);
  }, []);
  const openEdit = React.useCallback((k: ProviderKey) => {
    setEditingKey(k);
    setEditorSeq((s) => s + 1);
    setEditorOpen(true);
  }, []);
  /**
   * 复制一条 Key：打开一个**预填好**的编辑器（密钥留空），用户填上新密钥即可保存。
   *
   * 刻意不做成「点一下就落盘一条副本」：那样会立刻多出一条 `hasSecret: false` 的启用 Key，
   * 它进候选池后每次请求都取不到密钥。而用户点复制的下一步本来就是填密钥 ——
   * 开编辑器既省了那趟无效路由，也留了「看一眼再改名/改模型」的余地。
   *
   * 规则在 [`makeKeyCopy`]（哪些字段沿用、哪四项必须覆盖、以及为什么 priority 不动）。
   */
  const openDuplicate = React.useCallback(
    (k: ProviderKey) => {
      setEditingKey(makeKeyCopy(k, t("key.copySuffix")));
      setEditorSeq((s) => s + 1);
      setEditorOpen(true);
    },
    [t],
  );

  const renderMain = () => {
    if (nav === "policies") return <RoutingPoliciesPage />;
    if (nav === "overview") return <RoutingOverviewPage onManage={handleNav} onOpenLogs={() => handleNav("logs")} onOpenReliability={() => handleNav("resilience")} onOpenPolicies={() => handleNav("policies")} />;
    if (nav === "brain") return <BrainPage />;
    if (nav === "skills") return <SkillsPage />;
    if (nav === "sessions") return <SessionsPage />;
    if (nav === "logs") return <LogsPage />;
    if (nav === "usage") return <UsagePage />;
    if (nav === "resilience") return <ReliabilityPage />;
    if (nav === "vendors") return <VendorPage />;
    if (nav === "settings") return <SettingsPage />;
    if (nav === "about") return <AboutPage />;
    // onOpenLogs：分类页的「最近失败原因」横幅要能一键跳到运行日志页看详情
    // （与 UpdateBanner 的 onOpenSettings 同一模式——nav 是 App 的局部状态，靠回调上抛）。
    return <CategoryPage onAddKey={openAdd} onEditKey={openEdit} onDuplicateKey={openDuplicate} onOpenLogs={() => handleNav("logs")} />;
  };

  return (
    <div className="sr-app-frame relative flex h-screen w-screen flex-col overflow-hidden bg-background text-text-primary">
      {/* 更新横幅：整宽置顶、跨所有页面。原先只有侧栏 Logo 右上角一个小角标，不显眼。 */}
      <UpdateBanner onOpenSettings={() => handleNav("settings")} />

      <div className="flex min-h-0 flex-1 gap-3 p-3 pt-2">
        <Sidebar active={nav} onSelect={handleNav} onOpenPalette={() => setPaletteOpen(true)} />

        <div className="sr-workspace-panel flex min-w-0 flex-1 flex-col overflow-hidden">
        <WorkspaceChrome active={nav} onOpenPalette={() => setPaletteOpen(true)} />
        {/* 页面级错误边界：任何一个页面 render 抛异常时，此前会**整窗口白屏**
            （React 卸载整棵树，连侧栏都没了）—— 真机反馈的「用量统计整页空白」就是
            这个形态。套上边界后异常收敛成一张可读的错误卡片，侧栏与导航照常可用，
            用户能切走、也能把错误信息截图反馈。`resetKey={nav}` 使切页自动复位。 */}
        {/* `view-transition-name` 挂在 <main> 上而不是各页根节点上：切页时新旧页面是
            两个不同的组件，只有这个**始终存在的容器**才能被浏览器认成「同一个元素的
            前后两态」。名字全局唯一（同一时刻只渲染一个 main），重名会让整场过渡被中止。 */}
        <main className="min-h-0 flex-1 overflow-hidden" style={{ viewTransitionName: "page-main" }}>
          <ErrorBoundary resetKey={nav} label={t(`nav.${nav}`)}>
            <React.Suspense fallback={<div role="status" className="p-6 text-sm text-text-muted">{t("common.loading")}</div>}>
              {renderMain()}
            </React.Suspense>
          </ErrorBoundary>
        </main>
        </div>
      </div>

      {editorOpen && (
        // key 强制重挂载：命令面板造出了「编辑器已开着、再从面板挑另一条 Key」这条路径。
        // React 18 会把 setEditorOpen(false) 与 openEdit(k) 批处理成 editorOpen 恒为 true，
        // 同类型同位置的元素不会重新挂载，而 KeyEditor 的字段全是 useState(initial?.x)
        // 只在挂载时取一次 —— 结果是抽屉标题换了、表单里还是上一条 Key 的 baseUrl 与密钥态。
        <ErrorBoundary resetKey={String(editorSeq)} label={t(editingKey ? "editor.titleEdit" : "editor.titleNew")}>
        <React.Suspense fallback={<div role="status" className="fixed inset-0 z-50 grid place-items-center bg-background/80">{t("common.loading")}</div>}>
        <KeyEditor
          key={`${editingKey?.id ?? "new"}-${editorSeq}`}
          initial={editingKey}
          onClose={() => setEditorOpen(false)}
          onSaved={() => {
            // ⚠️ 这里**不能** setEditingKey(saved)：新建路径下那会让上面的 key prop 从
            // "new" 变成后端 uuid → KeyEditor 整个重挂载 → 「测试查询」的结果与所有
            // 未提交草稿在同一帧被清空（用户看到按钮转完什么都不出现）。
            // 防「测完再保存插重复 Key」由 KeyEditor 内部的 persistedId 机制负责
            // （probeBalance/save 落盘后保活真实 uuid），不再依赖重挂载。
            // 这里只刷新列表，让新 Key 立即出现在分类页（不等 5s 轮询）。
            void loadCategory(activeCategory);
          }}
        />
        </React.Suspense>
        </ErrorBoundary>
      )}

      {paletteOpen && (
        <CommandPalette
          onClose={() => setPaletteOpen(false)}
          // 每个动作都先关掉编辑器：面板可以跨分类跳转，而开着的编辑器属于旧分类，
          // 留着它会让用户在 A 分类的页面上对着 B 分类的 Key 表单。
          onNavigate={(k) => {
            setEditorOpen(false);
            handleNav(k);
          }}
          onEditKey={(k) => {
            setEditorOpen(false);
            openEdit(k);
          }}
          onAddKey={() => {
            setEditorOpen(false);
            openAdd();
          }}
        />
      )}

      <Toast />
      <ConfigAppliedDialog />
      <ImportConfirmDialog />
      {/*
        本项目**不做任何形态的悬浮球**（历史上试过两种，都已删除）：

        1. 应用内右下角悬浮球（`QuickPanel`）—— 与桌面悬浮窗职责重合，且用户点名不要
           应用内的那种形态；
        2. 桌面独立悬浮窗（`FloatingWidget` + `floating.rs`，2026-08-15 删除）——
           真机实测其子 WebView 从未初始化，用户彻底看不见，而后端却打出「已显示」。
           详见 docs/14 第十八节。

        软件内需要快捷入口走命令面板（Ctrl/Cmd+K）。要再做桌面浮层需重新立项，
        并先解决 WebView 初始化问题 —— 不要只把 UI 加回来。
      */}

      {/* 首启向导（UX#1）：仅在「标记未完成 且 一条 Key 都没有」时显示，可跳过。
          必须传 handleNav 本体——它同时做 setNav 与 setActiveCategory，
          只传 setActiveCategory 会让侧栏高亮与向导选的客户端对不上。 */}
      {onboarding?.shouldShow && (
        <ErrorBoundary label={t("onboarding.title")}>
        <React.Suspense fallback={<div role="status" className="fixed inset-0 z-50 grid place-items-center bg-background/80">{t("common.loading")}</div>}>
        <OnboardingWizard
          onPickCategory={handleNav}
          onOpenLogs={() => handleNav("logs")}
        />
        </React.Suspense>
        </ErrorBoundary>
      )}

      {/* 浏览器预览模式提示（Tauri 环境不显示） */}
      {!isTauri() && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-warning/90 px-3 py-1 text-[11px] font-medium text-white shadow-lg">
          {t("app.browserPreview")}
        </div>
      )}
    </div>
  );
}
