import { useProxyStates } from "@/lib/proxyStates";
import { ROUTING_CATEGORIES } from "@/lib/routingPolicies";
import { useT } from "@/lib/useT";

const indicator = {
  running: "bg-success", stopped: "bg-text-muted", error: "bg-danger", unknown: "border border-text-muted", stale: "bg-warning", restorePending: "bg-warning",
};

export function SidebarProxyStatus() {
  const states = useProxyStates();
  const t = useT();
  return (
    <section aria-labelledby="sidebar-proxy-title" className="sr-sidebar-status mx-2 mb-2 shrink-0 rounded-card border border-border px-2 py-2">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 id="sidebar-proxy-title" className="text-[11px] font-medium text-text-secondary">{t("overview.signalHubHint")}</h2>
        <span className="font-mono text-[10px] text-text-muted">127.0.0.1</span>
      </div>
      <ul aria-labelledby="sidebar-proxy-title" tabIndex={0} className="max-h-[min(6rem,18vh)] overflow-y-auto overscroll-contain rounded-sm focus-visible:outline-primary">
        {ROUTING_CATEGORIES.map((category) => {
          const proxy = states[category];
          const status = proxy?.restorePending ? "restorePending" : proxy?.status ?? "unknown";
          const name = t(`nav.${category}`);
          const port = status === "running" ? proxy?.port : null;
          return (
            <li key={category} className="flex h-6 items-center gap-1 text-[11px]">
              <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${indicator[status]}`} />
              <span className="min-w-0 flex-1 truncate text-text-primary" title={name}>{name}</span>
              <span className="shrink-0 text-[11px] text-text-secondary">{t(`sidebar.proxy.${status}`)}</span>
              <span className="w-[5ch] shrink-0 text-right font-mono text-[11px] text-text-muted" title={port != null ? `127.0.0.1:${port}` : undefined}>
                {port != null ? `:${port}` : "—"}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
