import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown, KeyRound, PauseCircle, Radio, Timer } from "lucide-react";
import { Status } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Metric } from "@/components/ui/Metric";
import { PageHeader } from "@/components/ui/PageHeader";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { Section } from "@/components/ui/Section";
import { KeySteps } from "@/components/KeySteps";
import { RouteEmptyState } from "@/components/RouteEmptyState";
import { CATEGORY_ICONS } from "@/lib/categoryIcons";
import { ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { isClientInUse } from "@/lib/clientsInUse";
import { attemptLabel, connectionReason, type CategoryOverview, type LatestAttempt, type RoutingOverview } from "@/lib/routingOverview";
import { detourAt, isBlocked, overviewNumbers, overviewTasks } from "@/lib/routeStops";
import { useNow } from "@/lib/useNow";
import { useRoutingOverview } from "@/lib/useRoutingOverview";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";
import type { CategoryType } from "@/types";

/** 「要你处理」先列几条，其余点开再看。 */
const FIRST_TASKS = 5;

const LINK = "shrink-0 text-xs font-medium text-primary underline-offset-4 hover:underline";

/** 今天的只写时间，更早的带上日期（托盘里开了好几天时会遇到）。 */
function clock(ms: number, now: number, lang: string) {
  const at = new Date(ms);
  const time = at.toLocaleTimeString("en-GB");
  return at.toDateString() === new Date(now).toDateString() ? time : `${at.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", { month: "numeric", day: "numeric" })} ${time}`;
}

export function RoutingOverviewPage({ onManage, onOpenPolicies, onOpenLogs, onOpenReliability }: {
  onManage: (target: CategoryType | "settings") => void;
  onOpenPolicies: () => void;
  onOpenLogs: () => void;
  onOpenReliability: () => void;
}) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const { data, failed, refresh, activeRoutes } = useRoutingOverview();
  const inUse = data?.categories.filter(isClientInUse) ?? [];
  const now = useNow(inUse.some((row) => row.stops.some(isBlocked)));

  // 暂停到点就该恢复，不等下一次轮询。
  const nextResume = Math.min(...inUse.flatMap((row) => row.stops.map((stop) => stop.resumeAt ?? Infinity)));
  useEffect(() => {
    if (!Number.isFinite(nextResume)) return;
    const timer = setTimeout(() => void refresh(), Math.max(0, nextResume - Date.now()) + 300);
    return () => clearTimeout(timer);
  }, [nextResume, refresh]);

  return (
    <div className="sr-scroll h-full" data-testid="routing-overview">
      <PageHeader
        title={t("nav.overview")}
        description={data && <span className="tabular-nums">{t("overview.updated", { time: clock(data.capturedAt, now, lang) })}</span>}
        actions={<RefreshButton onRefresh={refresh} idleLabel={t("common.refresh")} busyLabel={t("usage.refreshing")} />}
      />
      <div className="sr-page-body space-y-7">
        {failed && <InlineAlert tone="warning" role="alert">{t(data ? "overview.stale" : "overview.error")}</InlineAlert>}
        {data?.vaultLocked && (
          <InlineAlert tone="danger" action={<Button size="sm" variant="outline" onClick={() => onManage("settings")}>{t("overview.do.unlock")}</Button>}>
            {t("overview.vaultLocked")}
          </InlineAlert>
        )}
        {!data && !failed && <Placeholder label={t("common.loading")} />}
        {data && inUse.length === 0 && (
          <RouteEmptyState
            title={t("overview.emptyTitle")}
            description={t("overview.emptyStart")}
            action={<ClientTiles clients={data.categories} onManage={onManage} />}
          />
        )}
        {data && inUse.length > 0 && <>
          <Numbers data={data} inUse={inUse} />
          <Section plain title={t("overview.hubTitle")} actions={<button type="button" className={LINK} onClick={onOpenPolicies}>{t("routing.manage")}</button>}>
            <ClientTiles clients={data.categories} vaultLocked={data.vaultLocked} onManage={onManage} />
          </Section>
          <section aria-label={t("overview.linesTitle")} className="space-y-2.5">
            {inUse.map((row) => (
              <ClientCard key={row.categoryId} row={row} vaultLocked={data.vaultLocked} moving={activeRoutes.has(row.categoryId)} now={now} onManage={onManage} />
            ))}
          </section>
          <div className="sr-split">
            <Recent rows={inUse} now={now} lang={lang} onOpenLogs={onOpenLogs} />
            <Tasks data={data} inUse={inUse} onManage={onManage} onOpenReliability={onOpenReliability} />
          </div>
        </>}
      </div>
    </div>
  );
}

function Numbers({ data, inUse }: { data: RoutingOverview; inUse: CategoryOverview[] }) {
  const t = useT();
  const { running, keys, blocked, latest } = overviewNumbers(inUse);
  return (
    <div className="sr-metrics">
      <Metric icon={Radio} label={t("overview.metric.running")} value={`${running}/${data.categories.length}`} tone={running > 0 ? "success" : "neutral"} />
      <Metric icon={KeyRound} label={t("overview.metric.keys")} value={keys} />
      <Metric icon={PauseCircle} label={t("overview.metric.blocked")} value={blocked} tone={blocked > 0 ? "danger" : "neutral"} />
      <Metric icon={Timer} label={t("overview.metric.latest")} value={latest ? `${latest.latencyMs} ms` : "—"} tone="info" />
    </div>
  );
}

function ClientCard({ row, vaultLocked, moving, now, onManage }: {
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
  const Icon = CATEGORY_ICONS[row.categoryId];
  const live = row.running && !vaultLocked;
  const detour = detourAt(row, vaultLocked);
  const note = !row.running ? null
    : vaultLocked ? t("overview.line.locked")
    : row.stops.length === 0 ? t("overview.noPrimary")
    : detour !== null ? t("overview.line.detour", { n: detour })
    : row.stops.length === 1 ? t("overview.line.single")
    : t("overview.line.ordered", { n: row.stops.length });
  return (
    <article className="sr-group px-4 py-3.5" aria-labelledby={id}>
      <div className="flex items-center gap-3">
        <span aria-hidden className="sr-app-tile"><Icon size={25} /></span>
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-[15px] font-semibold leading-6">{name}</h2>
          <p className="flex flex-wrap gap-x-3 text-xs text-text-secondary">
            <Status tone={row.running ? "success" : "neutral"}>{t(row.running ? "sidebar.proxy.running" : "sidebar.proxy.stopped")}</Status>
            <span className="tabular-nums [overflow-wrap:anywhere]">{row.endpoint.replace(/^https?:\/\//, "")}</span>
            {note && <span className={cn(live && row.stops.length === 0 && "font-medium text-danger", detour !== null && "text-warning")}>{note}</span>}
          </p>
        </div>
        <Button size="sm" variant="outline" aria-label={`${name} · ${t("overview.manage")}`} onClick={() => onManage(row.categoryId)}>{t("overview.manage")}</Button>
        <IconButton
          variant="ghost"
          className="-ml-1"
          aria-expanded={open}
          aria-controls={`${id}-details`}
          label={`${name} · ${t("overview.details")}`}
          title={t("overview.details")}
          onClick={() => setOpen((value) => !value)}
          icon={<ChevronDown size={17} className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />}
        />
      </div>
      <KeySteps row={row} vaultLocked={vaultLocked} moving={live && moving} now={now} />
      <div id={`${id}-details`} hidden={!open} className="mt-4 border-t border-border pt-4">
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
      <h3 className="mb-1.5 text-sm font-semibold">{title}</h3>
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
          <span className={cn(attention && "font-medium text-warning")}>{t(`overview.${state}`)}</span>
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
          <span className={cn(!attempt.ok && "font-medium text-danger")}>{t(`overview.${attemptLabel(attempt)}`)}</span>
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
    <Section plain title={t("overview.recentTitle")} actions={<button type="button" className={LINK} onClick={onOpenLogs}>{t("overview.logs")}</button>}>
      {attempts.length === 0 && <p className="text-xs text-text-secondary">{t("overview.recentEmpty")}</p>}
      {attempts.length > 0 && (
        <ul className="sr-rows border-t border-border text-[13px]">
          {attempts.map((attempt) => {
            const vars = { client: t(`nav.${attempt.categoryId}`), model: attempt.requestedModel || attempt.realModel || "—", key: attempt.keyName, status: attempt.status ?? "" };
            return (
              <li key={attempt.categoryId} className="flex items-baseline gap-3 py-2.5">
                <time className="shrink-0 tabular-nums text-text-secondary" dateTime={new Date(attempt.observedAt).toISOString()}>{clock(attempt.observedAt, now, lang)}</time>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {t(attempt.ok ? "overview.recentTaken" : attempt.status === null ? "overview.recentSilent" : "overview.recentFailed", vars)}
                </span>
                <span className="shrink-0 tabular-nums text-text-secondary">{attempt.latencyMs} ms</span>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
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
    <Section plain title={t("overview.todoTitle")} actions={<button type="button" className={LINK} onClick={onOpenReliability}>{t("overview.reliability")}</button>}>
      {tasks.length === 0 && <p className="text-xs text-text-secondary">{t("overview.todo.none")}</p>}
      {tasks.length > 0 && (
        <ul className="sr-rows border-t border-border text-[13px]">
          {shown.map((task) => (
            <li key={task.id} className="flex items-baseline gap-4 py-2.5">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{task.text}</span>
              <button type="button" className={LINK} aria-label={`${task.action}${t("common.listSep")}${task.text}`} onClick={() => onManage(task.target)}>{task.action}</button>
            </li>
          ))}
        </ul>
      )}
      {tasks.length > shown.length && (
        <button type="button" className={LINK} onClick={() => setAll(true)}>{t("overview.todo.more", { n: tasks.length - shown.length })}</button>
      )}
    </Section>
  );
}

/** 全部客户端，一个一格，点了去它的页面。在用的写出代理状态，其余的写「还没接入」。 */
function ClientTiles({ clients, vaultLocked = false, onManage }: { clients: CategoryOverview[]; vaultLocked?: boolean; onManage: (target: CategoryType) => void }) {
  const t = useT();
  return (
    <div className="sr-clients">
      {clients.map((client) => {
        const Icon = CATEGORY_ICONS[client.categoryId];
        const live = client.running && !vaultLocked;
        const attention = !live && (client.running || client.connection.state === "needs_attention");
        return (
          <button key={client.categoryId} type="button" className="sr-client-tile" data-live={live || undefined} title={t("overview.manage")} onClick={() => onManage(client.categoryId)}>
            <span aria-hidden className="sr-app-tile"><Icon size={25} /></span>
            <span className="min-w-0">
              <span className="block truncate font-medium leading-5">{t(`nav.${client.categoryId}`)}</span>
              <span className="flex items-center gap-1.5 text-xs text-text-secondary">
                <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", live ? "bg-success" : attention ? "bg-warning" : "bg-border-strong")} />
                <span className="truncate">{t(clientState(client, vaultLocked))}</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function clientState(client: CategoryOverview, vaultLocked: boolean) {
  if (client.running) return vaultLocked ? "overview.line.locked" : "sidebar.proxy.running";
  if (client.connection.state === "needs_attention") return "overview.needs_attention";
  return isClientInUse(client) ? "sidebar.proxy.stopped" : "overview.unused";
}

/** 读取中：先画出格子，数字和名字的位置留空，不闪动。 */
function Placeholder({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} data-testid="overview-placeholder" className="space-y-7">
      <div className="sr-metrics">
        {[56, 44, 60, 52].map((width) => (
          <div key={width} className="sr-metric h-[84px]"><div className="sr-placeholder h-[30px] w-[30px]" /><div /><div className="sr-placeholder col-span-2" style={{ width: `${width}%` }} /></div>
        ))}
      </div>
      <div className="sr-clients">
        {ROUTING_CATEGORIES.map((id) => (
          <div key={id} className="flex h-14 items-center gap-[11px] p-2"><div className="sr-placeholder h-10 w-10 rounded-[23%]" /><div className="sr-placeholder flex-1" /></div>
        ))}
      </div>
      <div className="space-y-2.5">
        {[0, 1].map((index) => (
          <div key={index} className="sr-group space-y-4 p-4">
            <div className="flex items-center gap-3"><div className="sr-placeholder h-10 w-10 rounded-[23%]" /><div className="sr-placeholder w-28" /></div>
            <div className="sr-placeholder h-12 rounded-[10px]" />
          </div>
        ))}
      </div>
    </div>
  );
}
