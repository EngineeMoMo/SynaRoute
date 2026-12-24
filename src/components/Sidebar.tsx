import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/useT";
import { isTauri } from "@/lib/bridge";
import { MODIFIER, withShortcut } from "@/lib/shortcuts";
import { Kbd } from "@/components/ui/Kbd";
import { Tooltip } from "@/components/ui/Tooltip";
import { QuickToggles } from "@/components/QuickToggles";
import { isCategory, ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { visibleSidebarCategories } from "@/lib/apps";
import { splitByUse, useClientsInUse } from "@/lib/clientsInUse";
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
  Search,
  Sparkles,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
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

/** 所有页面，按侧栏里从上到下的顺序；命令面板也用这一份。 */
export const NAV_KEYS = (["feature", "category", "system"] as const).flatMap((group) =>
  NAV.filter((item) => item.group === group).map((item) => item.key),
);

interface SidebarProps {
  active: NavKey;
  onSelect: (key: NavKey) => void;
  collapsed?: boolean;
  onToggle?: () => void;
  onOpenPalette?: () => void;
}

/** 客户端的代理不在正常运行时，名字后面写什么颜色。运行中直接写端口，不用颜色。 */
const statusText = {
  running: "",
  stopped: "text-text-muted",
  unknown: "text-text-muted",
  error: "font-bold text-danger",
  stale: "text-warning",
  restorePending: "text-warning",
};
/** 收起后只剩图标，用图标旁的一个方点表示状态；停着的和还不知道的不标。 */
const statusDot = { running: "bg-primary", error: "bg-danger", stale: "bg-warning", restorePending: "bg-warning", stopped: "", unknown: "" };

/**
 * 侧栏：品牌、搜索、页面、客户端、系统，最下面是语言和主题。
 *
 * 展开时只有文字，图标只在收起后出现：十几行图标并排时谁也认不出来，端口号才是
 * 用户要抄走的东西。当前页的标记是独立的一个元素，切页时由视图过渡把它移到新的一项。
 */
export function Sidebar({ active, onSelect, collapsed = false, onToggle, onOpenPalette }: SidebarProps) {
  const t = useT();
  const states = useProxyStates();
  const clientsRef = useRef<HTMLDivElement>(null);
  const updateCheck = useStore((s) => s.updateCheck);
  const hiddenSidebarApps = useStore((s) => s.settings?.sidebarHiddenApps);
  const clients = splitByUse(visibleSidebarCategories(hiddenSidebarApps ?? []), useClientsInUse((s) => s.ids));
  // 当前页就是还没接入的客户端时（从命令面板、应用页过来），展开让选中项看得见。
  const activeUnused = clients.unused.some((category) => category === active);
  const [showUnused, setShowUnused] = useState(false);
  useEffect(() => {
    if (activeUnused) setShowUnused(true);
  }, [active, activeUnused]);
  const hasUpdate = updateCheck?.status === "available";
  const unusedLabel = t("sidebar.unused", { n: clients.unused.length });

  useEffect(() => {
    const reveal = () => clientsRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
    reveal();
    window.addEventListener("resize", reveal);
    return () => window.removeEventListener("resize", reveal);
  }, [active, collapsed, showUnused]);

  const renderGroup = (group: NavItem["group"], only?: readonly CategoryType[]) =>
    NAV.filter(
      (item) => item.group === group && (!only || only.includes(item.key as CategoryType)),
    ).map((item) => {
      const Icon = item.icon;
      const isActive = active === item.key;
      const updated = item.key === "settings" && hasUpdate;
      const client = isCategory(item.key) ? item.key : null;
      const proxy = client ? states[client] : undefined;
      const status = proxyStatus(proxy);
      const port = status === "running" ? proxy?.port : null;
      const dot = updated ? "bg-primary" : statusDot[status];
      const label = t(item.tKey);
      const state = t(`sidebar.proxy.${status}`);
      const description = client
        ? port != null ? `${state} 127.0.0.1:${port}` : state
        : updated ? t("settings.updateBadge") : undefined;
      return (
        <Tooltip key={item.key} side="right" content={<TooltipLines label={label} description={description} />} disabled={!collapsed} delayMs={120}>
          <button
            type="button"
            aria-label={label}
            aria-description={description}
            aria-current={isActive ? "page" : undefined}
            title={!collapsed ? description : undefined}
            onClick={() => onSelect(item.key)}
            className={cn("sr-nav-item", port != null && "text-text-primary")}
          >
            {isActive && <span aria-hidden className="sr-nav-mark" />}
            {collapsed ? (
              <span className="relative grid place-items-center">
                <Icon size={17} aria-hidden />
                {dot && <span aria-hidden className={cn("absolute -right-1.5 -top-1 h-1.5 w-1.5", dot)} />}
              </span>
            ) : (
              <>
                <span className="truncate">{label}</span>
                {port != null && <span className="ml-auto shrink-0 font-label text-xs font-normal tabular-nums">{port}</span>}
                {client && port == null && status !== "unknown" && (
                  <span className={cn("ml-auto shrink-0 text-xs font-normal", statusText[status])}>{state}</span>
                )}
                {updated && (
                  <span className="ml-auto shrink-0 font-label text-xs font-normal text-primary">
                    {updateCheck?.version ? `v${updateCheck.version}` : t("settings.updateBadge")}
                  </span>
                )}
              </>
            )}
          </button>
        </Tooltip>
      );
    });

  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = t(collapsed ? "sidebar.expand" : "sidebar.collapse");
  const search = t("palette.launcher");
  return (
    <aside id="workspace-sidebar" data-collapsed={collapsed} className="sr-sidebar flex h-full shrink-0 flex-col">
      <div className="sr-brand">
        <img src="/app-icon.png" alt="" width={26} height={26} className="shrink-0" />
        {!collapsed && <span className="font-label text-[17px] font-semibold">SynaRoute</span>}
        <button
          type="button"
          className="grid h-7 w-7 shrink-0 place-items-center text-text-secondary transition-colors hover:text-text-primary"
          onClick={onToggle}
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          aria-controls="workspace-sidebar"
          aria-keyshortcuts="Control+b Meta+b"
          title={withShortcut(toggleLabel, "B")}
        >
          <ToggleIcon size={16} aria-hidden />
        </button>
      </div>
      <Tooltip side="right" content={withShortcut(search, "K")} disabled={!collapsed} delayMs={120}>
        <button type="button" onClick={onOpenPalette} className="sr-nav-item" aria-label={search} aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k">
          {collapsed ? <Search size={17} aria-hidden /> : <>
            <span className="truncate">{search}</span>
            <Kbd className="ml-auto">{MODIFIER} K</Kbd>
          </>}
        </button>
      </Tooltip>
      <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div role="group" aria-label={t("sidebar.groupFeature")} className="shrink-0">{renderGroup("feature")}</div>
        <hr className="sr-nav-rule" />
        <div ref={clientsRef} role="group" aria-label={t("sidebar.groupTools")} className="sr-nav-clients flex-1">
          {renderGroup("category", clients.used)}
          {clients.unused.length > 0 && <>
            <Tooltip side="right" content={unusedLabel} disabled={!collapsed} delayMs={120}>
              <button
                type="button"
                aria-label={unusedLabel}
                aria-expanded={showUnused}
                aria-controls="sidebar-unused-clients"
                onClick={() => setShowUnused((open) => !open)}
                className="sr-nav-item"
              >
                {!collapsed && <span className="truncate">{t("overview.unused")}</span>}
                <ChevronRight size={collapsed ? 17 : 14} className={cn("shrink-0 transition-transform motion-reduce:transition-none", showUnused && "rotate-90")} aria-hidden />
                {!collapsed && <span className="ml-auto shrink-0 font-label text-xs tabular-nums">{clients.unused.length}</span>}
              </button>
            </Tooltip>
            <div id="sidebar-unused-clients" hidden={!showUnused}>{showUnused && renderGroup("category", clients.unused)}</div>
          </>}
        </div>
        <hr className="sr-nav-rule" />
        <div role="group" aria-label={t("sidebar.groupSystem")} className="shrink-0">{renderGroup("system")}</div>
      </nav>
      <div className="sr-nav-foot">
        <QuickToggles />
        {!isTauri() && <span title={t("app.browserPreview")} className="text-xs text-warning">{t("app.previewBadge")}</span>}
      </div>
    </aside>
  );
}

function TooltipLines({ label, description }: { label: string; description?: string }) {
  return <>{label}{description && <span className="block opacity-80">{description}</span>}</>;
}
