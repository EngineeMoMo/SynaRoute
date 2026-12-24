import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PageHeader } from "@/components/ui/PageHeader";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { RouteEmptyState } from "@/components/RouteEmptyState";
import { RouteStrip } from "@/components/RouteStrip";
import { isClientInUse } from "@/lib/clientsInUse";
import { attemptLabel, connectionReason, type CategoryOverview, type LatestAttempt, type RoutingOverview } from "@/lib/routingOverview";
import { isBlocked, overviewSummary, overviewTasks } from "@/lib/routeStops";
import { useNow } from "@/lib/useNow";
import { useRoutingOverview } from "@/lib/useRoutingOverview";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";
import type { CategoryType } from "@/types";

/** 「要你处理」先列几条，其余点开再看。 */
const FIRST_TASKS = 5;

const LINK = "shrink-0 font-bold text-primary underline-offset-4 hover:underline";

/** 今天的只写时间，更早的带上日期（托盘里开了好几天时会遇到）。 */
function clock(ms: number, now: number, lang: string) {
  const at = new Date(ms);
  const time = at.toLocaleTimeString("en-GB");
  return at.toDateString() === new Date(now).toDateString() ? time : `${at.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", { month: "numeric", day: "numeric" })} ${time}`;
}

export function RoutingOverviewPage({ onManage, onOpenLogs, onOpenReliability }: {
  onManage: (target: CategoryType | "settings") => void;
  onOpenLogs: () => void;
  onOpenReliability: () => void;
}) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const { data, failed, refresh, activeRoutes } = useRoutingOverview();
  const inUse = data?.categories.filter(isClientInUse) ?? [];
  const unused = data?.categories.filter((client) => !isClientInUse(client)) ?? [];
  const now = useNow(inUse.some((row) => row.stops.some(isBlocked)));

  // 停车标到点就该撤掉，不等下一次轮询。
  const nextResume = Math.min(...inUse.flatMap((row) => row.stops.map((stop) => stop.resumeAt ?? Infinity)));
  useEffect(() => {
    if (!Number.isFinite(nextResume)) return;
    const timer = setTimeout(() => void refresh(), Math.max(0, nextResume - Date.now()) + 300);
    return () => clearTimeout(timer);
  }, [nextResume, refresh]);

  return (
    <div className="h-full overflow-y-auto" data-testid="routing-overview">
      <div className="flex min-h-full flex-col">
        <PageHeader
          title={t("nav.overview")}
          description={data && inUse.length > 0 ? <Summary data={data} inUse={inUse} /> : undefined}
          actions={<>
            {data && <span className="mr-1 text-xs tabular-nums text-text-secondary">{t("overview.updated", { time: clock(data.capturedAt, now, lang) })}</span>}
            <RefreshButton onRefresh={refresh} idleLabel={t("common.refresh")} busyLabel={t("usage.refreshing")} />
          </>}
        />
        <div className="sr-page-body flex flex-1 flex-col">
          {failed && <InlineAlert tone="warning" role="alert" className="mb-4">{t(data ? "overview.stale" : "overview.error")}</InlineAlert>}
          {!data && !failed && <Placeholder label={t("common.loading")} />}
          {data && inUse.length === 0 && (
            <RouteEmptyState title={t("overview.emptyTitle")} description={t("overview.emptyStart")} action={<UnusedClients clients={unused} onManage={onManage} />} />
          )}
          {data && inUse.length > 0 && <>
            <section aria-label={t("overview.linesTitle")}>
              {inUse.map((row) => (
                <ClientLine key={row.categoryId} row={row} vaultLocked={data.vaultLocked} moving={activeRoutes.has(row.categoryId)} now={now} onManage={onManage} />
              ))}
            </section>
            <div className="sr-split border-t border-border pt-4">
              <Recent rows={inUse} now={now} lang={lang} onOpenLogs={onOpenLogs} />
              <Tasks data={data} inUse={inUse} onManage={onManage} onOpenReliability={onOpenReliability} />
            </div>
            {unused.length > 0 && (
              <div className="mt-auto pt-6">
                <section aria-labelledby="overview-unused" className="flex items-baseline gap-x-5 border-t border-border pt-3 text-xs">
                  <h2 id="overview-unused" className="shrink-0 text-text-secondary">{t("overview.unused")}</h2>
                  <UnusedClients clients={unused} onManage={onManage} />
                </section>
              </div>
            )}
          </>}
        </div>
      </div>
    </div>
  );
}

/** 页头那一句：几个客户端在跑、有没有断的、断了之后谁在接。 */
function Summary({ data, inUse }: { data: RoutingOverview; inUse: CategoryOverview[] }) {
  const t = useT();
  if (data.vaultLocked) return <p className="text-sm"><strong className="text-danger">{t("overview.vaultLocked")}</strong></p>;
  const { running, paused, detour } = overviewSummary(data, inUse);
  const parts: ReactNode[] = [t(running === 0 ? "overview.sum.none" : running === 1 ? "overview.sum.runningOne" : "overview.sum.running", { n: running })];
  if (paused > 0) parts.push(<strong key="paused" className="text-danger">{t(paused === 1 ? "overview.sum.pausedOne" : "overview.sum.paused", { n: paused })}</strong>);
  if (detour) parts.push(t("overview.sum.detour", { client: t(`nav.${detour.categoryId}`), n: detour.position }));
  return (
    <p className="text-sm">
      {parts.map((part, index) => <span key={index}>{index > 0 && t("overview.sum.sep")}{part}</span>)}
      {t("overview.sum.end")}
    </p>
  );
}

function ClientLine({ row, vaultLocked, moving, now, onManage }: {
  row: CategoryOverview;
  vaultLocked: boolean;
  moving: boolean;
  now: number;
  onManage: (target: CategoryType) => void;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const name = t(`nav.${row.categoryId}`);
  const live = row.running && !vaultLocked;
  const note = !row.running
    ? t("overview.line.stopped")
    : vaultLocked ? t("overview.line.locked")
    : row.stops.length === 0 ? t("overview.noPrimary")
    : row.stops.length === 1 ? t("overview.line.single")
    : t("overview.line.ordered", { n: row.stops.length });
  return (
    <article className="sr-route" aria-labelledby={id} data-moving={(live && moving) || undefined}>
      <div className="min-w-0 self-center">
        <h2 id={id} className="font-label text-[19px] font-semibold leading-tight">
          <button type="button" className="text-left underline-offset-4 hover:underline" aria-label={`${name} · ${t("overview.manage")}`} onClick={() => onManage(row.categoryId)}>{name}</button>
        </h2>
        <p className="mt-1 text-xs leading-normal tabular-nums text-text-secondary [overflow-wrap:anywhere]">{row.endpoint.replace(/^https?:\/\//, "")}</p>
        <p className={cn("text-xs leading-normal [text-wrap:balance]", live && row.stops.length === 0 ? "font-bold text-danger" : "text-text-secondary")}>{note}</p>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-details`}
          aria-label={`${name} · ${t("overview.details")}`}
          className="-ml-0.5 mt-0.5 inline-flex items-center gap-0.5 text-xs text-text-secondary hover:text-text-primary"
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronRight size={13} className={cn("transition-transform motion-reduce:transition-none", open && "rotate-90")} aria-hidden />
          {t("overview.details")}
        </button>
      </div>
      <RouteStrip row={row} vaultLocked={vaultLocked} moving={live && moving} now={now} />
      <div id={`${id}-details`} hidden={!open} className="col-span-full pb-2 pt-1">
        <div className="sr-split">
          <Configuration row={row} />
          <Attempt attempt={row.latest} now={now} />
        </div>
      </div>
    </article>
  );
}

function Facts({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="min-w-0 text-xs leading-relaxed">
      <h3 className="mb-1.5 font-bold">{title}</h3>
      {children}
      <p className="mt-2 max-w-[46rem] text-text-secondary">{note}</p>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-3 py-0.5">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Configuration({ row }: { row: CategoryOverview }) {
  const t = useT();
  const { state, reason, clientModel } = row.connection;
  const attention = state === "needs_attention" || state === "unknown";
  return (
    <Facts title={t("overview.configTitle")} note={t("overview.configNote")}>
      <dl>
        <Fact label={t("overview.connection")}>
          <span className={cn(attention && "font-bold text-warning")}>{t(`overview.${state}`)}</span>
          <span className="block text-text-secondary">{t(connectionReason(reason))}</span>
        </Fact>
        <Fact label={t("overview.primary")}>{row.primaryKey ?? t("overview.noPrimary")}</Fact>
        <Fact label={t("overview.keysLabel")}>{t("overview.keys", { enabled: row.enabledCount, total: row.keyCount })}</Fact>
        <Fact label={t(row.categoryId === "codex" ? "overview.modelFallback" : "overview.model")}>{row.configuredModel ?? t("overview.followClient")}</Fact>
        {row.categoryId === "codex" && <Fact label={t("overview.effort")}>{row.configuredEffort ?? t("overview.followClient")}</Fact>}
        <Fact label={t("overview.clientModel")}>
          {clientModel ?? t(state === "unknown" ? "overview.clientUnknown" : row.categoryId === "claude-desktop" ? "overview.clientChoice" : "overview.clientUnset")}
        </Fact>
      </dl>
    </Facts>
  );
}

function Attempt({ attempt, now }: { attempt: LatestAttempt | null; now: number }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  if (!attempt) return <Facts title={t("overview.latestTitle")} note={t("overview.emptyHint")}><p>{t("overview.empty")}</p></Facts>;
  return (
    <Facts title={t("overview.latestTitle")} note={t("overview.latestNote")}>
      <dl>
        <Fact label={t("overview.usedKey")}><span title={t("overview.keyId", { id: attempt.keyId })}>{attempt.keyName}</span></Fact>
        <Fact label={t("overview.result")}>
          <span className={cn(!attempt.ok && "font-bold text-danger")}>{t(`overview.${attemptLabel(attempt)}`)}</span>
          <span className="ml-3 text-text-secondary">{attempt.status === null ? t("overview.noStatus") : `HTTP ${attempt.status}`}</span>
        </Fact>
        <Fact label={t("overview.requested")}>{attempt.requestedModel || "—"}</Fact>
        <Fact label={t("overview.actual")}>{attempt.realModel || "—"}</Fact>
        <Fact label={t("overview.latency")}>{attempt.latencyMs} ms</Fact>
        <Fact label={t("overview.observed")}><time dateTime={new Date(attempt.observedAt).toISOString()}>{clock(attempt.observedAt, now, lang)}</time></Fact>
      </dl>
    </Facts>
  );
}

/** 每个客户端最近一次请求，新的在上。 */
function Recent({ rows, now, lang, onOpenLogs }: { rows: CategoryOverview[]; now: number; lang: string; onOpenLogs: () => void }) {
  const t = useT();
  const attempts = rows.flatMap((row) => (row.latest ? [row.latest] : [])).sort((a, b) => b.observedAt - a.observedAt);
  return (
    <section aria-labelledby="overview-recent" className="min-w-0">
      <div className="flex items-baseline justify-between gap-4 pb-1">
        <h2 id="overview-recent" className="text-sm font-bold">{t("overview.recentTitle")}</h2>
        <button type="button" className="shrink-0 text-xs text-text-secondary underline-offset-4 hover:text-text-primary hover:underline" onClick={onOpenLogs}>{t("overview.logs")}</button>
      </div>
      {attempts.length === 0 && <p className="py-1.5 text-text-secondary">{t("overview.recentEmpty")}</p>}
      <ul>
        {attempts.map((attempt) => {
          const vars = { client: t(`nav.${attempt.categoryId}`), model: attempt.requestedModel || attempt.realModel || "—", key: attempt.keyName, status: attempt.status ?? "" };
          return (
            <li key={attempt.categoryId} className="flex items-baseline gap-3 py-1.5">
              <time className="shrink-0 font-label text-xs tabular-nums text-text-secondary" dateTime={new Date(attempt.observedAt).toISOString()}>{clock(attempt.observedAt, now, lang)}</time>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {t(attempt.ok ? "overview.recentTaken" : attempt.status === null ? "overview.recentSilent" : "overview.recentFailed", vars)}
              </span>
              <span className="shrink-0 font-label text-xs tabular-nums text-text-secondary">{attempt.latencyMs} ms</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Tasks({ data, inUse, onManage, onOpenReliability }: {
  data: RoutingOverview;
  inUse: CategoryOverview[];
  onManage: (target: CategoryType | "settings") => void;
  onOpenReliability: () => void;
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  const tasks = overviewTasks(data, inUse, t);
  const shown = all ? tasks : tasks.slice(0, FIRST_TASKS);
  return (
    <section aria-labelledby="overview-todo" className="min-w-0">
      <div className="flex items-baseline justify-between gap-4 pb-1">
        <h2 id="overview-todo" className="text-sm font-bold">{t("overview.todoTitle")}</h2>
        <button type="button" className="shrink-0 text-xs text-text-secondary underline-offset-4 hover:text-text-primary hover:underline" onClick={onOpenReliability}>{t("overview.reliability")}</button>
      </div>
      {tasks.length === 0 && <p className="py-1.5 text-text-secondary">{t("overview.todo.none")}</p>}
      <ul>
        {shown.map((task) => (
          <li key={task.id} className="flex items-baseline gap-4 py-1.5">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{task.text}</span>
            <button type="button" className={LINK} aria-label={`${task.action}${t("overview.sum.sep")}${task.text}`} onClick={() => onManage(task.target)}>{task.action}</button>
          </li>
        ))}
      </ul>
      {tasks.length > shown.length && (
        <button type="button" className="py-1.5 text-xs text-text-secondary underline-offset-4 hover:text-text-primary hover:underline" onClick={() => setAll(true)}>{t("overview.todo.more", { n: tasks.length - shown.length })}</button>
      )}
    </section>
  );
}

function UnusedClients({ clients, onManage }: { clients: CategoryOverview[]; onManage: (target: CategoryType) => void }) {
  const t = useT();
  return (
    <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
      {clients.map(({ categoryId }) => (
        <button key={categoryId} type="button" className="whitespace-nowrap underline-offset-4 hover:underline" onClick={() => onManage(categoryId)}>{t(`nav.${categoryId}`)}</button>
      ))}
    </div>
  );
}

/** 读取中：几条还没亮起来的线路，不闪动。 */
function Placeholder({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} data-testid="overview-placeholder">
      {[72, 40].map((depth) => (
        <div key={depth} className="sr-route">
          <div className="space-y-3 self-center">
            <div className="sr-placeholder w-24" />
            <div className="sr-placeholder w-16" />
          </div>
          <div className="sr-strip" style={{ height: depth + 70 }}>
            <div className="sr-placeholder absolute inset-x-0" style={{ top: depth }} />
          </div>
        </div>
      ))}
    </div>
  );
}
