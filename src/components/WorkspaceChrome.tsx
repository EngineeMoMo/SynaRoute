import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { QuickToggles } from "@/components/QuickToggles";
import { Kbd } from "@/components/ui/Kbd";
import { useT } from "@/lib/useT";
import { isTauri } from "@/lib/bridge";
import { useStore } from "@/store";
import { proxyStatus, useProxyStates } from "@/lib/proxyStates";
import type { NavKey } from "@/components/Sidebar";

interface WorkspaceChromeProps {
  active: NavKey;
  onSelect: (key: NavKey) => void;
  onOpenPalette: () => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

export function WorkspaceChrome({ active, onSelect, onOpenPalette, sidebarCollapsed, onToggleSidebar }: WorkspaceChromeProps) {
  const t = useT();
  const category = useStore((s) => s.activeCategory);
  const proxy = useProxyStates((states) => states[category]);
  const status = proxyStatus(proxy);
  const SidebarIcon = sidebarCollapsed ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = t(sidebarCollapsed ? "sidebar.expand" : "sidebar.collapse");
  const modifier = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) ? "⌘" : "Ctrl";

  return (
    <header className="sr-workspace-chrome shrink-0">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-control text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary focus-visible:outline-primary"
          onClick={onToggleSidebar}
          aria-label={toggleLabel}
          aria-expanded={!sidebarCollapsed}
          aria-controls="workspace-sidebar"
          aria-keyshortcuts="Control+b Meta+b"
          title={`${toggleLabel} (${modifier} B)`}
        >
          <SidebarIcon size={17} aria-hidden />
        </button>
        <button
          type="button"
          onClick={onOpenPalette}
          className="flex h-8 min-w-0 max-w-sm flex-1 items-center gap-2 rounded-control border border-border bg-background px-2.5 text-xs text-text-secondary transition-colors hover:border-primary/40 hover:bg-surface hover:text-text-primary focus-visible:outline-primary"
          aria-label={t("palette.launcher")}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+k Meta+k"
          title={`${t("palette.launcher")} (${modifier} K)`}
        >
          <Search className="shrink-0" size={15} aria-hidden />
          <span className="truncate">{t("palette.launcher")}</span>
          <Kbd className="ml-auto text-text-secondary">{modifier} K</Kbd>
        </button>
      </div>
      {!isTauri() && (
        <span title={t("app.browserPreview")} className="shrink-0 rounded-pill border border-warning/30 bg-warning/10 px-2 py-1 text-[11px] font-medium">
          {t("app.previewBadge")}
        </span>
      )}
      {active !== category && (
        <button
          type="button"
          className={`sr-proxy-chip sr-proxy-chip--${status} shrink-0 hover:bg-surface-hover focus-visible:outline-primary`}
          title={`${t("overview.manage")} · ${t(`nav.${category}`)}`}
          onClick={() => onSelect(category)}
        >
          <span aria-hidden className="sr-proxy-dot" />
          {t(`nav.${category}`)}
          <span className="text-text-secondary" role="status">{t(`sidebar.proxy.${status}`)}</span>
          {status === "running" && proxy?.port && <span className="font-mono text-[11px] text-text-secondary">:{proxy.port}</span>}
        </button>
      )}
      <QuickToggles />
    </header>
  );
}
