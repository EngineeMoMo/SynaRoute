import { Activity, AlertCircle, ChevronRight, Command, Waypoints } from "lucide-react";
import { QuickToggles } from "@/components/QuickToggles";
import { Kbd } from "@/components/ui/Kbd";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import { useProxyStates } from "@/lib/proxyStates";
import type { NavKey } from "@/components/Sidebar";

export function WorkspaceChrome({ active, onOpenPalette }: { active: NavKey; onOpenPalette: () => void }) {
  const t = useT();
  const category = useStore((s) => s.activeCategory);
  const proxy = useProxyStates((states) => states[category]);
  const status = proxy?.status ?? "unknown";
  const StatusIcon = status === "error" ? AlertCircle : status === "running" ? Activity : Waypoints;
  const statusLabel = t(`sidebar.proxy.${status}`);

  return (
    <header className="sr-workspace-chrome shrink-0">
      <div className="flex min-w-0 items-center gap-3">
        <span className="sr-workspace-mark" aria-hidden="true">
          <Waypoints size={16} strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-text-muted">
            <span>{t("overview.signalHubHint")}</span>
            <ChevronRight size={13} aria-hidden="true" />
            <span className="truncate text-text-secondary">{t(`nav.${active}`)}</span>
          </div>
          <p className="mt-0.5 truncate text-sm font-semibold tracking-[-0.01em] text-text-primary">SynaRoute</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenPalette}
          className="sr-command-button flex min-h-8 items-center gap-2 rounded-control border border-border bg-surface/70 px-2.5 text-xs text-text-secondary transition-colors hover:border-border-strong hover:bg-surface hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
          aria-label={t("palette.launcher")}
          title={`${t("palette.launcher")} (Ctrl K)`}
        >
          <Command size={14} aria-hidden="true" />
          <span>{t("palette.launcher")}</span>
          <Kbd>Ctrl K</Kbd>
        </button>

        {active !== category && <div className={`sr-proxy-chip sr-proxy-chip--${status}`} role="status" aria-live="polite">
          <StatusIcon size={14} aria-hidden="true" />
          <span>{statusLabel}</span>
          {proxy?.port && <span className="font-mono text-[11px] opacity-70">:{proxy.port}</span>}
        </div>}

        <QuickToggles />
      </div>
    </header>
  );
}
