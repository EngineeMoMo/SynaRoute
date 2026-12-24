import { RouteProfiles } from "@/components/RouteProfiles";
import { useRef, useState } from "react";
import { api } from "@/lib/bridge";
import { useBackendEvent, FALLBACK_POLL_MS } from "@/lib/useBackendEvents";
import { usePolling } from "@/lib/usePolling";
import { useT } from "@/lib/useT";
import type { TFunc } from "@/lib/i18n";
import type { CategoryResilience, KeyResilience, ResilienceOverview } from "@/lib/resilience";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PageHeader } from "@/components/ui/PageHeader";

import { Status } from "@/components/ui/Badge";
import { CATEGORY_ICONS } from "@/lib/categoryIcons";
import { cn } from "@/lib/utils";

/**
 * 可靠性：先看每条 Key **现在**能不能用、为什么，再看各线路的历史表现。
 *
 * 数据是后端 `resilience_overview` 的只读快照，与 `candidates_for` 读同几个函数、口径一致。
 * 实时性靠 `logs`/`config` 事件推送 + `usePolling` 兜底（同用量页），窗口不可见时停表。
 */
export function ReliabilityPage() {
  const t = useT();
  const [data, setData] = useState<ResilienceOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const genRef = useRef(0);

  const load = async () => {
    const gen = ++genRef.current;
    try {
      const next = await api.resilienceOverview();
      if (gen !== genRef.current) return; // 只允许最新那轮提交（同用量页的代际号防串台）
      setData(next);
      setError(null);
    } catch (e) {
      if (gen !== genRef.current) return;
      setError(String(e));
    }
  };
  useBackendEvent(["logs", "config"], () => void load());
  usePolling(() => void load(), FALLBACK_POLL_MS);

  const cats = data?.categories ?? [];
  return (
    <div className="sr-scroll h-full">
      <PageHeader
        title={t("resilience.title")}
        description={t("resilience.subtitle")}
        actions={
          <RefreshButton onRefresh={load} idleLabel={t("usage.refresh")} busyLabel={t("usage.refreshing")} />
        }
      />
      <div className="sr-page-body">
        {error && <InlineAlert tone="danger" role="alert" className="mb-3">{error}</InlineAlert>}
        {!data ? (
          !error && <p role="status" className="text-text-secondary">{t("resilience.loading")}</p>
        ) : (
          <div className="space-y-2.5">
            {cats.length === 0 && <p className="sr-group px-4 py-3.5 text-text-secondary">{t("resilience.empty")}</p>}
            {cats.map((c) => <ClientKeys key={c.categoryId} c={c} t={t} />)}
            <div className="pt-4"><RouteProfiles data={data} /></div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 一个客户端：代理是否在跑、几条 Key 各是什么状态。 */
function ClientKeys({ c, t }: { c: CategoryResilience; t: TFunc }) {
  const counts: [string, number][] = [
    ["healthy", c.healthyCount],
    ["breaker", c.breakerCount],
    ["rateLimited", c.rateLimitedCount],
    ["exhausted", c.exhaustedCount],
    ["overBudget", c.overBudgetCount],
  ];
  // 「正常」总要显示（0 条正常本身就是最该看到的一句），其余的只在有的时候说。
  const summary = [
    t("resilience.enabledCount", { n: c.enabledCount }),
    ...counts
      .filter(([state, n]) => state === "healthy" || n > 0)
      .map(([state, n]) => t("resilience.stateCount", { n, state: t(`resilience.state.${state}`) })),
  ];
  const Icon = CATEGORY_ICONS[c.categoryId];
  return (
    <section className="sr-group px-4 pb-1.5 pt-3.5" aria-labelledby={`reliability-${c.categoryId}`}>
      <div className="flex items-center gap-3 pb-3">
        <span aria-hidden className="sr-app-tile"><Icon size={25} strokeWidth={1.8} /></span>
        <div className="min-w-0 flex-1">
          <h2 id={`reliability-${c.categoryId}`} className="text-[15px] font-semibold leading-6">{t(`nav.${c.categoryId}`)}</h2>
          <p className="flex flex-wrap gap-x-4 text-xs text-text-secondary">
            <Status tone={c.proxyRunning ? "success" : "neutral"}>{t(c.proxyRunning ? "resilience.proxyRunning" : "resilience.proxyStopped")}</Status>
            {summary.join(t("common.listSep"))}
          </p>
        </div>
      </div>
      {/* 细线从名字的左边起，和上面的客户端名字对齐。 */}
      <ul className="sr-rows ml-[52px] min-w-0 border-t border-border">
        {c.keys.map((k) => <KeyRow key={k.keyId} k={k} t={t} />)}
      </ul>
    </section>
  );
}

/** 逐 Key 一行：名字、生效中的弹性标记、正在处理的请求。没有标记 = 正常。 */
function KeyRow({ k, t }: { k: KeyResilience; t: TFunc }) {
  const flags: { label: string; tone: "neutral" | "danger" | "warning" }[] = [];
  if (!k.enabled) flags.push({ label: t("resilience.state.disabled"), tone: "neutral" });
  if (k.breakerActive) flags.push({ label: t("resilience.state.breaker"), tone: "danger" });
  if (k.rateLimited) flags.push({ label: t("resilience.state.rateLimited"), tone: "danger" });
  if (k.balanceExhausted) flags.push({ label: t("resilience.state.exhausted"), tone: "warning" });
  if (k.overBudget) flags.push({ label: t("resilience.state.overBudget"), tone: "warning" });
  if (k.status === "down" && k.enabled) flags.push({ label: t("resilience.state.down"), tone: "warning" });
  const healthy = flags.length === 0;
  return (
    <li className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 py-2 text-xs text-text-secondary">
      <span className={cn("min-w-0 max-w-full truncate text-sm sm:w-56", k.enabled && "text-text-primary")} title={k.keyName}>{k.keyName}</span>
      {healthy && <Status tone="success">{t("resilience.state.healthy")}</Status>}
      {flags.map((f) => <Status key={f.label} tone={f.tone}>{f.label}</Status>)}
      {k.failCount > 0 && !healthy && <span>{t("resilience.failCount", { n: k.failCount })}</span>}
      {k.inFlight > 0 && (
        <span className="ml-auto tabular-nums">{t("resilience.inFlight", { n: k.inFlight, max: k.maxInFlight })}</span>
      )}
    </li>
  );
}
