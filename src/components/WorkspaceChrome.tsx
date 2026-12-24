import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { QuickToggles } from "@/components/QuickToggles";
import { Kbd } from "@/components/ui/Kbd";
import { isTauri } from "@/lib/bridge";
import { proxyStatus, useProxyStates } from "@/lib/proxyStates";
import { MODIFIER, withShortcut } from "@/lib/shortcuts";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";
import { PROXY_DOT, type NavKey } from "@/components/Sidebar";

/** 顶栏：收起侧栏、搜索，右边是上次用的客户端（点了就过去）、语言和主题。 */
export function WorkspaceChrome({ active, onSelect, onOpenPalette, sidebarCollapsed, onToggleSidebar }: {
  active: NavKey;
  onSelect: (key: NavKey) => void;
  onOpenPalette: () => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}) {
  const t = useT();
  const category = useStore((s) => s.activeCategory);
  const proxy = useProxyStates((states) => states[category]);
  const status = proxyStatus(proxy);
  const ToggleIcon = sidebarCollapsed ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = t(sidebarCollapsed ? "sidebar.expand" : "sidebar.collapse");
  const search = t("palette.launcher");
  const port = status === "running" ? proxy?.port : null;

  return (
    <header className="sr-chrome">
      <button
        type="button"
        className="sr-chrome__button"
        onClick={onToggleSidebar}
        aria-label={toggleLabel}
        aria-expanded={!sidebarCollapsed}
        aria-controls="workspace-sidebar"
        aria-keyshortcuts="Control+b Meta+b"
        title={withShortcut(toggleLabel, "B")}
      >
        <ToggleIcon size={18} aria-hidden />
      </button>
      <button
        type="button"
        onClick={onOpenPalette}
        className="sr-chrome__search"
        aria-label={search}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
        title={withShortcut(search, "K")}
      >
        <Search size={15} className="shrink-0" aria-hidden />
        <span className="truncate">{search}</span>
        <Kbd className="ml-auto">{MODIFIER} K</Kbd>
      </button>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {!isTauri() && (
          <span title={t("app.browserPreview")} className="mr-1 inline-flex h-6 items-center rounded-full bg-warning-soft px-2.5 text-[12px] font-medium text-warning">
            {t("app.previewBadge")}
          </span>
        )}
        {active !== category && (
          <button
            type="button"
            className="sr-chrome__client"
            title={t("overview.manage")}
            onClick={() => onSelect(category)}
          >
            <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", PROXY_DOT[status] || "bg-border-strong/70")} />
            {t(`nav.${category}`)}
            <span className="font-normal text-text-secondary" role="status">{t(`sidebar.proxy.${status}`)}</span>
            {port != null && <span className="font-normal tabular-nums text-text-secondary">:{port}</span>}
          </button>
        )}
        <QuickToggles />
      </div>
    </header>
  );
}
