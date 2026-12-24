import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/useT";
import { Tooltip } from "@/components/ui/Tooltip";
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
  Sparkles,
  ChevronRight,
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
  /** 图标小方块的底色（RGB）。客户端没有：它们用自己的图标。 */
  tint?: string;
}

const BLUE = "47 125 246";
const GRAY = "113 113 122";

const NAV: NavItem[] = [
  { key: "overview", tKey: "nav.overview", icon: LayoutDashboard, group: "feature", tint: BLUE },
  ...ROUTING_CATEGORIES.map((key): NavItem => ({ key, tKey: `nav.${key}`, icon: CATEGORY_ICONS[key], group: "category" })),
  { key: "policies", tKey: "nav.policies", icon: Workflow, group: "feature", tint: "101 85 242" },
  { key: "brain", tKey: "nav.brain", icon: Brain, group: "feature", tint: "217 70 143" },
  { key: "skills", tKey: "nav.skills", icon: Sparkles, group: "feature", tint: "232 113 10" },
  // Codex 专属：本地历史对话（每条自带 provider，与当前不一致时打开会走错上游）
  { key: "sessions", tKey: "nav.sessions", icon: History, group: "feature", tint: "13 148 136" },
  { key: "logs", tKey: "nav.logs", icon: ScrollText, group: "feature", tint: GRAY },
  { key: "usage", tKey: "nav.usage", icon: Gauge, group: "feature", tint: "22 160 90" },
  { key: "resilience", tKey: "nav.resilience", icon: ShieldCheck, group: "feature", tint: "14 143 203" },
  { key: "apps", tKey: "nav.apps", icon: LayoutGrid, group: "system", tint: BLUE },
  { key: "vendors", tKey: "nav.vendors", icon: Building2, group: "system", tint: "161 98 7" },
  { key: "settings", tKey: "nav.settings", icon: Settings, group: "system", tint: GRAY },
  { key: "about", tKey: "nav.about", icon: UserRound, group: "system", tint: "101 85 242" },
];

/** 所有页面，按侧栏里从上到下的顺序；命令面板也用这一份。 */
export const NAV_KEYS = (["feature", "category", "system"] as const).flatMap((group) =>
  NAV.filter((item) => item.group === group).map((item) => item.key),
);
export const NAV_ICONS = Object.fromEntries(NAV.map((item) => [item.key, item.icon])) as Record<NavKey, CategoryIcon>;
export const NAV_TINTS = Object.fromEntries(NAV.map((item) => [item.key, item.tint])) as Record<NavKey, string | undefined>;

/** 彩色小方块上一个白色图形。`tint` 是底色（RGB），不传就是灰色。 */
export function NavTile({ icon: Icon, tint = GRAY }: { icon: CategoryIcon; tint?: string }) {
  return <span aria-hidden className="sr-nav-tile" style={{ "--tint": tint } as CSSProperties}><Icon size={13} strokeWidth={2.2} /></span>;
}

interface SidebarProps {
  active: NavKey;
  onSelect: (key: NavKey) => void;
  collapsed?: boolean;
}

/** 代理状态的小圆点。停着的和还不知道的不画：一列里只有要看的才有颜色。 */
export const PROXY_DOT = { running: "bg-success", error: "bg-danger", stale: "bg-warning", restorePending: "bg-warning", stopped: "", unknown: "" };
/** 名字后面写状态的只有这几种；运行中写端口，停着的不写。 */
const NEEDS_LOOK: Record<string, string> = { error: "text-danger", stale: "text-warning", restorePending: "text-warning" };

/**
 * 侧栏：品牌、页面、客户端、系统。
 *
 * 客户端那一组单独滚动，上下两组一直在原位。选中项的底色是独立的一个元素，
 * 切页时由视图过渡把它滑到新的一项。
 */
export function Sidebar({ active, onSelect, collapsed = false }: SidebarProps) {
  const t = useT();
  const states = useProxyStates();
  const clientsRef = useRef<HTMLDivElement>(null);
  const updateCheck = useStore((s) => s.updateCheck);
  const hiddenSidebarApps = useStore((s) => s.settings?.sidebarHiddenApps);
  const visible = visibleSidebarCategories(hiddenSidebarApps ?? []);
  const clients = splitByUse(visible, useClientsInUse((s) => s.ids));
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
      const dot = updated ? "bg-primary" : client ? PROXY_DOT[status] : "";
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
            className="sr-nav-item"
          >
            {isActive && <span aria-hidden className="sr-nav-mark" />}
            <span className="sr-nav-icon">
              {item.tint
                ? <NavTile icon={Icon} tint={item.tint} />
                : <Icon size={18} aria-hidden />}
              {dot && <span aria-hidden className={cn("sr-nav-dot", dot)} />}
            </span>
            {!collapsed && (
              <>
                <span className="truncate">{label}</span>
                {port != null && <span className="ml-auto shrink-0 text-[12px] font-normal tabular-nums text-text-muted">:{port}</span>}
                {client && NEEDS_LOOK[status] && (
                  <span className={cn("ml-auto shrink-0 text-[12px] font-medium", NEEDS_LOOK[status])}>{state}</span>
                )}
                {updated && (
                  <span className="ml-auto shrink-0 rounded-full bg-primary/12 px-2 py-1 text-[12px] font-medium leading-none text-primary forced-colors:border">
                    {updateCheck?.version ? `v${updateCheck.version}` : t("settings.updateBadge")}
                  </span>
                )}
              </>
            )}
          </button>
        </Tooltip>
      );
    });

  return (
    <aside id="workspace-sidebar" data-collapsed={collapsed} className="sr-sidebar flex h-full shrink-0 flex-col">
      <div className="sr-brand">
        <img src="/app-icon.png" alt="" width={30} height={30} className="shrink-0" />
        {!collapsed && <span className="text-[15px] font-semibold tracking-[-0.01em]">SynaRoute</span>}
      </div>
      <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div role="group" aria-label={t("sidebar.groupFeature")} className="sr-nav-group">{renderGroup("feature")}</div>
        <div role="group" aria-label={t("sidebar.groupTools")} className="sr-nav-clients">
          <div className="sr-nav-caption" aria-hidden>
            <span>{t("sidebar.groupTools")}</span>
            <span className="tabular-nums">{visible.length}</span>
          </div>
          <div ref={clientsRef} className="sr-nav-group">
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
                <span className="sr-nav-icon">
                  <ChevronRight size={16} className={cn("transition-transform motion-reduce:transition-none", showUnused && "rotate-90")} aria-hidden />
                </span>
                {!collapsed && <>
                  <span className="truncate">{t("overview.unused")}</span>
                  <span className="ml-auto shrink-0 text-[12px] tabular-nums text-text-muted">{clients.unused.length}</span>
                </>}
              </button>
            </Tooltip>
            <div id="sidebar-unused-clients" hidden={!showUnused}>{showUnused && renderGroup("category", clients.unused)}</div>
          </>}
          </div>
        </div>
        <div role="group" aria-label={t("sidebar.groupSystem")} className="sr-nav-group">{renderGroup("system")}</div>
      </nav>
    </aside>
  );
}

function TooltipLines({ label, description }: { label: string; description?: string }) {
  return <>{label}{description && <span className="block opacity-80">{description}</span>}</>;
}
