import { useMemo, useState } from "react";
import type { ResilienceOverview } from "@/lib/resilience";
import { formatLatency } from "@/lib/utils";
import { profileHint, summarizeProfiles } from "@/lib/routeProfiles";
import { useT } from "@/lib/useT";
import { InlineAlert } from "./ui/InlineAlert";
import { Section } from "./ui/Section";

/** 每条线路在真实请求里的历史表现：成功率、耗时、是否常被限流。 */
export function RouteProfiles({ data }: { data: ResilienceOverview }) {
  const t = useT();
  const [days, setDays] = useState(7);
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("all");
  const names = new Map(data.categories.flatMap(c => c.keys.map(k => [k.keyId, k.keyName] as const)));
  const snapshot = data.profiles;
  const rows = useMemo(() => summarizeProfiles(snapshot, days), [snapshot, days]);
  const visible = rows.filter(r => (mode === "all" || r.streaming === (mode === "stream")) &&
    [names.get(r.keyId) ?? r.keyId, r.requestedModel, r.realModel, t(`nav.${r.categoryId}`)].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const recent = data.recent;
  return <Section plain title={t("profiles.title")}>
    <div className="max-w-[46rem] space-y-1 text-xs leading-relaxed text-text-secondary">
      {recent.totalEvents > 0 && <p>{t("resilience.recent", {
        n: recent.totalEvents, routes: recent.routes, failovers: recent.failovers, errors: recent.errors, warnings: recent.warnings,
      })}</p>}
      <p>{t("profiles.description", { date: new Date(snapshot.since).toLocaleDateString() })}</p>
    </div>
    {(snapshot.readOnly || snapshot.dropped > 0) && <InlineAlert tone="warning">{snapshot.readOnly ? t("profiles.readOnly") : t("profiles.dropped", { n: snapshot.dropped })}</InlineAlert>}
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={t("profiles.window")} className="sr-control h-9 px-2 text-xs" value={days} onChange={e => setDays(Number(e.target.value))}>
        {[1, 7, 30].map(n => <option key={n} value={n}>{t("profiles.days", { n })}</option>)}
      </select>
      <select aria-label={t("profiles.mode")} className="sr-control h-9 px-2 text-xs" value={mode} onChange={e => setMode(e.target.value)}>
        <option value="all">{t("profiles.all")}</option><option value="stream">{t("profiles.stream")}</option><option value="buffered">{t("profiles.buffered")}</option>
      </select>
      <input type="search" aria-label={t("profiles.search")} placeholder={t("profiles.search")} value={search} onChange={e => setSearch(e.target.value)} className="sr-control h-9 min-w-0 flex-1 basis-44 px-2.5 text-xs placeholder:text-text-muted" />
    </div>
    {visible.length === 0 ? <p className="text-text-secondary">{t(rows.length ? "profiles.noMatch" : "profiles.empty")}</p> : (
      <table className="sr-table">
        <thead className="sticky top-0 z-[1] bg-background"><tr>
          {["route", "model", "success", "latency", "hint"].map(k => <th key={k} scope="col" className="pt-2">{t(`profiles.${k}`)}</th>)}
        </tr></thead>
        <tbody>
          {visible.map(r => <tr key={JSON.stringify([r.categoryId, r.keyId, r.requestedModel, r.realModel, r.streaming])}>
            <th scope="row" className="break-words">
              {names.get(r.keyId) ?? t("profiles.deleted")}
              <span className="block text-xs text-text-secondary">{t(`nav.${r.categoryId}`)}</span>
            </th>
            <td className="break-all">
              {r.requestedModel || "—"}
              {/* 名字一样就不重复；不一样时写明实际用的是哪个。 */}
              {r.realModel && r.realModel !== r.requestedModel && <span className="block text-xs text-text-secondary">{t("profiles.actual", { model: r.realModel })}</span>}
              <span className="block text-xs text-text-secondary">{t(r.streaming ? "profiles.stream" : "profiles.buffered")}</span>
            </td>
            <td className="whitespace-nowrap">
              {r.attempts ? `${(100 * r.successes / r.attempts).toFixed(1)}%` : "—"}
              <span className="block text-xs text-text-secondary">{t("profiles.count", { ok: r.successes, all: r.attempts })}</span>
              {r.rateLimits > 0 && <span className="block text-xs text-text-secondary">{t("profiles.limited", { n: r.rateLimits })}</span>}
            </td>
            <td className="whitespace-nowrap">{r.successes ? formatLatency(r.successLatencyMs / r.successes) : "—"}</td>
            <td className="text-text-secondary">{t(`profiles.hint.${profileHint(r)}`)}</td>
          </tr>)}
        </tbody>
      </table>
    )}
    <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("profiles.metricNote")}</p>
  </Section>;
}
