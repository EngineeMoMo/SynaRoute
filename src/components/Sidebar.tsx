import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/useT";
import { Tooltip } from "@/components/ui/Tooltip";
import { isCategory, ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { visibleSidebarCategories } from "@/lib/apps";
import { proxyStatus, useProxyStates } from "@/lib/proxyStates";
import { useStore } from "@/store";
import type { CategoryType } from "@/types";
import {
  Brain,
  ScrollText,
  Settings,
  Building2,
  UserRound,
  Gauge,
  ShieldCheck,
  History,
  LayoutDashboard,
  LayoutGrid,
  Workflow,
  Sparkles,
} from "lucide-react";
import { CATEGORY_ICONS, type CategoryIcon } from "@/lib/categoryIcons";

export type NavKey =
  | CategoryType
  | "overview"
  | "policies"
  | "brain"
  | "skills"
  | "sessions"
  | "logs"
  | "usage"
  | "resilience"
  | "vendors"
  | "settings"
  | "about"
  | "apps";

interface NavItem {
  key: NavKey;
  tKey: string;
  icon: CategoryIcon;
  group: "category" | "feature" | "system";
}

const NAV: NavItem[] = [
  { key: "overview", tKey: "nav.overview", icon: LayoutDashboard, group: "feature" },
  ...ROUTING_CATEGORIES.map((key): NavItem => ({ key, tKey: `nav.${key}`, icon: CATEGORY_ICONS[key], group: "category" })),
  { key: "policies", tKey: "nav.policies", icon: Workflow, group: "feature" },
  { key: "brain", tKey: "nav.brain", icon: Brain, group: "feature" },
  { key: "skills", tKey: "nav.skills", icon: Sparkles, group: "feature" },
  // Codex 专属：本地历史对话（每条自带 provider，与当前不一致时打开会走错上游）
  { key: "sessions", tKey: "nav.sessions", icon: History, group: "feature" },
  { key: "logs", tKey: "nav.logs", icon: ScrollText, group: "feature" },
  { key: "usage", tKey: "nav.usage", icon: Gauge, group: "feature" },
  { key: "resilience", tKey: "nav.resilience", icon: ShieldCheck, group: "feature" },
  { key: "apps", tKey: "nav.apps", icon: LayoutGrid, group: "system" },
  { key: "vendors", tKey: "nav.vendors", icon: Building2, group: "system" },
  { key: "settings", tKey: "nav.settings", icon: Settings, group: "system" },
  { key: "about", tKey: "nav.about", icon: UserRound, group: "system" },
];

interface SidebarProps {
  active: NavKey;
  onSelect: (key: NavKey) => void;
  collapsed?: boolean;
}

const indicator = {
  running: "bg-success", stopped: "bg-text-muted", error: "bg-danger", unknown: "border border-text-muted", stale: "bg-warning", restorePending: "bg-warning",
};

export function Sidebar({ active, onSelect, collapsed = false }: SidebarProps) {
  const t = useT();
  const states = useProxyStates();
  const clientsRef = useRef<HTMLDivElement>(null);
  const updateCheck = useStore((s) => s.updateCheck);
  const hiddenSidebarApps = useStore((s) => s.settings?.sidebarHiddenApps);
  const visibleCategories = visibleSidebarCategories(hiddenSidebarApps ?? []);
  const hasUpdate = updateCheck?.status === "available";
  const updateVer = updateCheck?.version;

  useEffect(() => {
    const reveal = () => clientsRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
    reveal();
    window.addEventListener("resize", reveal);
    return () => window.removeEventListener("resize", reveal);
  }, [active, collapsed]);

  const renderGroup = (group: NavItem["group"]) =>
    NAV.filter(
      (item) => item.group === group && (group !== "category" || visibleCategories.includes(item.key as CategoryType)),
    ).map((item) => {
      const Icon = item.icon;
      const isActive = active === item.key;
      const showDot = item.key === "settings" && hasUpdate;
      const client = isCategory(item.key) ? item.key : null;
      const proxy = client ? states[client] : undefined;
      const status = proxyStatus(proxy);
      const port = status === "running" ? proxy?.port : null;
      const label = t(item.tKey);
      const description = client
        ? `${t(`sidebar.proxy.${status}`)}${port != null ? ` · 127.0.0.1:${port}` : ""}`
        : showDot ? t("settings.updateBadge") : undefined;
      const hint = description ? `${label} · ${description}` : label;
      return (
        <Tooltip key={item.key} side="right" content={hint} disabled={!collapsed} delayMs={120}>
          <button
            type="button"
            aria-label={label}
            aria-description={description}
            aria-current={isActive ? "page" : undefined}
            title={!collapsed && description ? hint : undefined}
            onClick={() => onSelect(item.key)}
            className={cn(
              "sr-nav-item relative flex w-full items-center rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50",
              isActive
                ? "bg-primary/10 font-semibold text-primary-deep dark:text-primary"
                : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
            )}
          >
            {/* 选中态的背景条是一个**独立元素**，只在选中项上渲染，并带
                `view-transition-name: nav-pill`。于是切页时浏览器把它当成同一个元素
                的前后两态，**自己**把它从旧行平滑移动到新行 —— 不需要 JS 算坐标、
                不需要 FLIP 库、不需要测量 DOM。

                🔴 为什么不直接把名字挂在 <button> 上：那样整个按钮（含图标与文字）
                都成了共享元素，两个不同的标签会在移动过程中交叉淡化，读起来像重影。
                只让背景条参与过渡，文字各自淡入淡出，视觉上就是「滑块滑过去」。 */}
            {isActive && (
              <span
                aria-hidden
                className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-primary"
                style={{ viewTransitionName: "nav-pill" }}
              />
            )}
            <span className="relative grid h-6 w-6 shrink-0 place-items-center">
              <Icon size={17} aria-hidden />
              {client && <span aria-hidden className={cn("sr-nav-indicator", indicator[status])} />}
              {showDot && (
                <span
                   className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-primary ring-2 ring-surface"
                  aria-hidden
                />
              )}
            </span>
            <span className="sr-nav-label truncate">{label}</span>
            {!collapsed && port != null && <span className="ml-auto shrink-0 font-mono text-[11px] font-normal">:{port}</span>}
            {!collapsed && showDot && (
              <span className="ml-auto shrink-0 rounded-full border border-primary/20 bg-primary/12 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                {updateVer ? `v${updateVer}` : t("settings.updateBadge")}
              </span>
            )}
          </button>
        </Tooltip>
      );
    });

  return (
    <aside id="workspace-sidebar" data-collapsed={collapsed} className="sr-sidebar flex h-full shrink-0 flex-col">
      <div className="sr-brand-card">
        <img src="/app-icon.png" alt="" width={32} height={32} className="shrink-0" />
        <span className="sr-nav-label text-base font-semibold tracking-tight">SynaRoute</span>
      </div>
      <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div role="group" aria-label={t("sidebar.groupFeature")} className="sr-nav-group">{renderGroup("feature")}</div>
        <div role="group" aria-label={t("sidebar.groupTools")} className="sr-nav-clients flex flex-1 flex-col">
          <div className="sr-nav-caption sr-section-label" aria-hidden>
            <span>{t("sidebar.groupTools")}</span>
            <span className="tabular-nums">{visibleCategories.length}</span>
          </div>
          <div ref={clientsRef} className="sr-nav-group min-h-0 overflow-y-auto">{renderGroup("category")}</div>
        </div>
        <div role="group" aria-label={t("sidebar.groupSystem")} className="sr-nav-group">{renderGroup("system")}</div>
      </nav>
    </aside>
  );
}
