import { Activity, ArrowRight, CheckCircle2, Circle, CircleAlert, Clock3, FileCheck2, LockKeyhole, RefreshCw, ScrollText, ShieldCheck, Waypoints } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { CATEGORY_ICONS } from "@/lib/categoryIcons";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import { useRoutingOverview } from "@/lib/useRoutingOverview";
import { attemptLabel, connectionReason, type CategoryOverview, type LatestAttempt, type RoutingOverview } from "@/lib/routingOverview";
import type { CategoryType } from "@/types";
import { RoutePulse } from "@/components/RoutePulse";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid grid-cols-[minmax(110px,0.7fr)_minmax(0,1fr)] gap-3 text-xs leading-5">
    <dt className="text-text-secondary">{label}</dt>
    <dd className="min-w-0 break-words font-medium text-text-primary [overflow-wrap:anywhere]">{children}</dd>
  </div>;
}

function Attempt({ attempt }: { attempt: LatestAttempt | null }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  if (!attempt) return <div className="flex min-h-36 items-center gap-3 rounded-control border border-dashed border-border-strong px-4 py-5">
    <Activity size={21} className="shrink-0 text-text-secondary" aria-hidden />
    <div><p className="text-sm font-medium">{t("overview.empty")}</p><p className="mt-1 max-w-lg text-xs leading-5 text-text-secondary">{t("overview.emptyHint")}</p></div>
  </div>;
  const Icon = !attempt.ok ? CircleAlert : attempt.streaming ? Activity : CheckCircle2;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <span className="min-w-0 break-all text-base font-semibold" title={t("overview.keyId", { id: attempt.keyId })}>{attempt.keyName}</span>
      <span className={`inline-flex items-center gap-1.5 rounded-pill border px-2 py-1 text-[11px] font-medium ${attempt.ok ? "border-primary/20 bg-primary/8 text-primary" : "border-danger/25 bg-danger/8 text-danger"}`}><Icon size={14} aria-hidden />{t(`overview.${attemptLabel(attempt)}`)}</span>
    </div>
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-control bg-surface-hover px-3 py-3">
      <div className="min-w-0"><p className="mb-1 text-xs text-text-secondary">{t("overview.requested")}</p><p className="break-all text-sm font-medium">{attempt.requestedModel || "—"}</p></div>
      <ArrowRight size={16} className="text-text-secondary" aria-hidden />
      <div className="min-w-0"><p className="mb-1 text-xs text-text-secondary">{t("overview.actual")}</p><p className="break-all text-sm font-medium">{attempt.realModel || "—"}</p></div>
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
      <span>{attempt.status === null ? t("overview.noStatus") : `HTTP ${attempt.status}`}</span>
      <span className="tabular-nums">{t("overview.latency", { ms: attempt.latencyMs })}</span>
      <time dateTime={new Date(attempt.observedAt).toISOString()}>{t("overview.observed", { time: new Date(attempt.observedAt).toLocaleString(lang === "zh" ? "zh-CN" : "en-US") })}</time>
    </div>
  </div>;
}

function ClientRow({ row, onManage }: { row: CategoryOverview; onManage: (category: CategoryType) => void }) {
  const t = useT();
  const Icon = CATEGORY_ICONS[row.categoryId];
  const connection = row.connection;
  const warning = connection.state === "needs_attention" || connection.state === "unknown";
  const ConnectionIcon = warning ? CircleAlert : connection.state === "configured" ? FileCheck2 : Circle;
  return <article className="group overflow-hidden rounded-card border border-border bg-surface transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-card-hover motion-reduce:transform-none" aria-labelledby={`overview-${row.categoryId}`} data-category={row.categoryId}>
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id={`overview-${row.categoryId}`} className="flex items-center gap-2.5 text-base font-semibold"><Icon size={19} className="text-primary" aria-hidden />{t(`nav.${row.categoryId}`)}</h2>
        <span className={`inline-flex items-center gap-1.5 rounded-pill border px-2 py-1 text-[11px] ${row.running ? "border-primary/20 bg-primary/8 text-primary" : "border-border bg-surface-hover text-text-secondary"}`} aria-live="polite"><span className={`h-1.5 w-1.5 rounded-full ${row.running ? "bg-primary status-pulse" : "bg-text-secondary"}`} aria-hidden />{t(row.running ? "overview.running" : "overview.stopped")}</span>
        <code className="break-all text-xs text-text-secondary">{row.endpoint}</code>
      </div>
      <Button size="sm" variant="outline" onClick={() => onManage(row.categoryId)} aria-label={`${t("overview.manage")} · ${t(`nav.${row.categoryId}`)}`}>{t("overview.manage")}</Button>
    </header>
    <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:divide-x lg:divide-y-0">
      <section className="min-w-0 px-5 py-4" aria-label={t("overview.configTitle")}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{t("overview.configTitle")}</h3><span className="text-xs tabular-nums text-text-secondary">{t("overview.keys", { enabled: row.enabledCount, total: row.keyCount })}</span></div>
        <div className={`mb-4 rounded-control px-3 py-2.5 ${warning ? "bg-warning/8" : "bg-surface-hover"}`}>
          <p className="flex items-center gap-2 text-xs font-medium"><ConnectionIcon size={15} className={warning ? "text-warning" : "text-text-secondary"} aria-hidden />{t(`overview.${connection.state}`)}</p>
          <p className="mt-1 text-xs leading-5 text-text-secondary">{t(connectionReason(connection.reason))}</p>
        </div>
        <dl className="space-y-1.5">
          <Field label={t("overview.primary")}>{row.primaryKey ?? t("overview.noPrimary")}</Field>
          <Field label={t(row.categoryId === "codex" ? "overview.modelFallback" : "overview.model")}>{row.configuredModel ?? t("overview.followClient")}</Field>
          {row.categoryId === "codex" && <Field label={t("overview.effort")}>{row.configuredEffort ?? t("overview.followClient")}</Field>}
          <Field label={t("overview.clientModel")}>{connection.clientModel ?? t(connection.state === "unknown" ? "overview.clientUnknown" : row.categoryId === "claude-desktop" ? "overview.clientChoice" : "overview.clientUnset")}</Field>
        </dl>
      </section>
      <section className="min-w-0 px-5 py-4" aria-label={t("overview.latestTitle")}>
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><Clock3 size={15} className="text-text-secondary" aria-hidden />{t("overview.latestTitle")}</h3>
        <Attempt attempt={row.latest} />
      </section>
    </div>
  </article>;
}

export function RoutingOverviewPage({ onManage, onOpenLogs, onOpenReliability, onOpenPolicies }: {
  onOpenPolicies: () => void;
  onManage: (category: CategoryType) => void;
  onOpenLogs: () => void;
  onOpenReliability: () => void;
}) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const { data, failed, loading, refresh, activeRoutes } = useRoutingOverview();
  return <div className="h-full overflow-y-auto" data-testid="routing-overview">
    <PageHeader icon={Waypoints} title={t("nav.overview")} description={t("overview.description")} actions={
      <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} className={loading ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden />{t("overview.refresh")}</Button>
    } />
    <div className="sr-overview-content mx-auto max-w-7xl space-y-4 px-6 pb-8">
      {failed && <InlineAlert tone="warning" className="text-text-primary" role="alert">{t(data ? "overview.stale" : "overview.error")}</InlineAlert>}
      {data?.vaultLocked && <InlineAlert tone="warning" className="text-text-primary" icon={LockKeyhole}>{t("overview.vaultLocked")}</InlineAlert>}
      {!data && !failed && <OverviewSkeleton label={t("common.loading")} />}
      {data && <>
        <OverviewSummary data={data} activeRoutes={activeRoutes} onOpenPolicies={onOpenPolicies} onOpenLogs={onOpenLogs} onOpenReliability={onOpenReliability} />
        <RoutePulse categories={data.categories} vaultLocked={data.vaultLocked} activeRoutes={activeRoutes} refreshing={loading} />
        <section aria-label={t("overview.configTitle")} className="sr-client-grid">
          {data.categories.map((row) => <ClientRow key={row.categoryId} row={row} onManage={onManage} />)}
        </section>
        <div className="grid gap-3 text-xs leading-5 text-text-secondary lg:grid-cols-2"><p>{t("overview.configNote")}</p><p>{t("overview.latestNote")}</p></div>
        <p className="text-xs tabular-nums text-text-secondary">{t("overview.updated", { time: new Date(data.capturedAt).toLocaleString(lang === "zh" ? "zh-CN" : "en-US") })}</p>
      </>}
    </div>
  </div>;
}

function OverviewSummary({
  data,
  activeRoutes,
  onOpenPolicies,
  onOpenLogs,
  onOpenReliability,
}: {
  data: RoutingOverview;
  activeRoutes: ReadonlySet<CategoryType>;
  onOpenPolicies: () => void;
  onOpenLogs: () => void;
  onOpenReliability: () => void;
}) {
  const t = useT();
  const running = data.categories.filter((category) => category.running).length;
  const configured = data.categories.filter((category) => category.connection.state === "configured").length;
  const enabledKeys = data.categories.reduce((sum, category) => sum + category.enabledCount, 0);
  const active = activeRoutes.size;
  const statusKey = data.vaultLocked
    ? "overview.signalLocked"
    : active > 0
      ? "overview.signalTraffic"
      : running > 0
        ? "overview.signalLive"
        : "overview.signalIdle";

  return (
    <section className="sr-overview-summary" aria-label={t("overview.signalTitle")}>
      <div className="sr-overview-summary__intro">
        <div className="sr-overview-summary__icon" aria-hidden="true"><Waypoints size={23} strokeWidth={1.7} /></div>
        <div className="min-w-0">
          <p className="sr-section-label">{t("overview.signalEyebrow")}</p>
          <h2 className="mt-1 text-xl font-semibold tracking-[-0.03em] text-text-primary">{t("overview.signalTitle")}</h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-text-secondary">{t("overview.readOnly")}</p>
        </div>
      </div>

      <div className="sr-overview-summary__status">
        <span className="sr-overview-summary__status-dot" aria-hidden="true" />
        <span className="text-xs font-medium text-text-secondary">{t(statusKey)}</span>
        <strong className="text-2xl font-semibold tracking-[-0.04em] text-text-primary tabular-nums">{active}</strong>
        <span className="text-xs text-text-muted">{t(active > 0 ? "overview.signalTraffic" : "overview.signalListening")}</span>
      </div>

      <div className="sr-overview-summary__metrics">
        <div><span>{t("overview.signalListening")}</span><strong>{running}/{data.categories.length}</strong></div>
        <div><span>{t("overview.signalConfigured")}</span><strong>{configured}/{data.categories.length}</strong></div>
        <div><span>{t("overview.signalKeys")}</span><strong>{enabledKeys}</strong></div>
      </div>

      <div className="sr-overview-summary__actions">
        <Button size="sm" onClick={onOpenPolicies}>{t("routing.manage")}</Button>
        <Button size="sm" variant="outline" onClick={onOpenLogs}><ScrollText size={14} aria-hidden />{t("overview.logs")}</Button>
        <Button size="sm" variant="ghost" onClick={onOpenReliability}><ShieldCheck size={14} aria-hidden />{t("overview.reliability")}</Button>
      </div>
    </section>
  );
}

function OverviewSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-4">
      <div className="route-pulse-shell route-pulse-skeleton rounded-card border border-border bg-surface p-5">
        <div className="h-3 w-24 rounded bg-surface-hover" />
        <div className="mt-3 h-5 w-48 rounded bg-surface-hover" />
        <div className="mt-2 h-3 w-80 max-w-full rounded bg-surface-hover" />
        <div className="mt-6">
          <div className="mx-auto h-20 w-60 max-w-full rounded-control bg-surface-hover" />
          <div className="route-pulse-clients mt-8">
            {Array.from({ length: 3 }, (_, index) => <div key={index} className="h-20 rounded-control bg-surface-hover" />)}
          </div>
          <div className="route-pulse-metrics mt-5 gap-4 border-0 pt-4">
            {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-16 rounded-control bg-surface-hover" />)}
          </div>
        </div>
      </div>
      {Array.from({ length: 3 }, (_, index) => <div key={index} className="h-52 rounded-card border border-border bg-surface" />)}
    </div>
  );
}
