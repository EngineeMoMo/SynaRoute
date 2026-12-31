import { useMemo, useState } from "react";
import { api } from "@/lib/bridge";
import { groupBills, type Report } from "@/lib/agentHub";
import { attempts, billCsv, billDate, costBuckets, dimensions, dimensionValue, filterBills, totals, type Filters, type Period } from "@/lib/workbench";
import { RoutingField, RoutingSelect, routingInput } from "./RoutingFields";
import { useStore } from "@/store";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

const money = (nano: number | null) => nano === null ? "—" : `$${(nano / 1e9).toFixed(5)}`;

export function SessionBills({ keys }: { keys: { keyId: string; keyName?: string | null }[] }) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const [report, setReport] = useState<Report>({ rows: [], windows: {}, observations: {} });
  const [note, setNote] = useState("");
  const [period, setPeriod] = useState<Period>("day");
  const [filters, setFilters] = useState<Filters>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(12);
  const [confirm, setConfirm] = useState(false);
  const names = useMemo(() => new Map(keys.map(key => [key.keyId, key.keyName])), [keys]);
  const label = (id: string) => names.get(id) || id;
  const project = (id?: string | null) => !id || id === "-" ? text("未关联项目", "Unassigned") : report.projects?.[id] || id;
  const change = (patch: Filters) => { setFilters({ ...filters, ...patch }); setLimit(12); setNote(""); };
  const filtered = useMemo(() => filterBills(report.rows, filters), [report, filters]);
  const groups = useMemo(() => groupBills(filtered), [filtered]);
  const total = useMemo(() => totals(filtered), [filtered]);
  const chart = useMemo(() => costBuckets(filtered, period), [filtered, period]);
  const ranking = useMemo(() => costBuckets(filtered, "keyId").slice(0, 8), [filtered]);
  const peak = Math.max(1, ...chart.map(item => item.cost ?? 0));
  const titles = { project: text("项目", "Project"), category: text("客户端", "Client"), model: text("模型", "Model"), keyId: "Key" };
  const exportCsv = async () => {
    setError(""); setBusy(true); setNote("");
    try {
      const path = await api.saveCostReport(billCsv(filtered));
      setNote(path ? `${text("已导出", "Exported")} · ${path}` : text("已取消导出", "Export cancelled"));
    } catch (reason) { setError(String(reason)); } finally { setBusy(false); }
  };
  const refresh = async (clear = false) => {
    if (busy) return;
    setError(""); setBusy(true); setNote("");
    try {
      const report = await api.routingInsights(clear);
      setReport(report); setLimit(12);
      if (clear) setFilters({});
    }
    catch (reason) { setError(String(reason)); }
    finally { setBusy(false); setConfirm(false); }
  };
  return <details className="sr-group px-4 py-3" onToggle={event => { if (event.target === event.currentTarget && event.currentTarget.open) void refresh(); }}>
    <summary className="cursor-pointer font-semibold">{text("会话账单与缓存节省", "Session costs and cache savings")}</summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs leading-relaxed text-text-secondary">{text("在「路由策略 → 智能调度」按客户端开启。只统计有可靠会话标识的代理请求，保留最近 2048 条按本地日期、项目、会话、Key 和模型拆分的记录。仅汇总已知费用，未定价或缺少用量不按免费处理。无日期的旧记录不计入趋势及日期筛选。", "Enable per client under Routing → Dispatch. Last 2,048 identifiable records by local day, project, session, key and model. Only known estimates are summed. Undated legacy records are excluded from trends and date filters.")}</p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {dimensions.map(field => <RoutingField key={field} label={titles[field]}><RoutingSelect value={filters[field] ?? ""} onChange={event => change({ [field]: event.target.value })} options={[
          { value: "", label: text("全部", "All") }, ...[...new Set(report.rows.map(row => dimensionValue(row, field)))].sort().map(value => ({ value, label: field === "keyId" ? label(value) : field === "project" ? project(value) : value })),
        ]} /></RoutingField>)}
        <RoutingField label={text("月报", "Monthly report")}><input type="month" className={routingInput} value={filters.month ?? ""} onChange={event => change({ month: event.target.value, from: "", to: "" })} /></RoutingField>
        {(["from", "to"] as const).map(field => <RoutingField key={field} label={field === "from" ? text("起始日期", "From") : text("截止日期", "To")}><input type="date" className={routingInput} value={filters[field] ?? ""} onChange={event => change({ [field]: event.target.value, month: "" })} /></RoutingField>)}
        <RoutingField label={text("会话摘要", "Session digest")}><input className={routingInput} value={filters.session ?? ""} onChange={event => change({ session: event.target.value })} /></RoutingField>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy || !filtered.length} onClick={() => void exportCsv()}>{text("导出筛选结果 CSV", "Export filtered CSV")}</Button>
        <Button size="sm" variant="ghost" onClick={() => { setFilters({}); setLimit(12); setNote(""); }}>{text("重置筛选", "Reset filters")}</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void refresh()}>{text("刷新", "Refresh")}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm(true)}>{text("清空记录", "Clear records")}</Button>
      </div>
      {error && <InlineAlert tone="danger">{error}</InlineAlert>}
      {note && <p role="status" className="break-all text-xs">{note}</p>}
      {report.writeFailed && <InlineAlert tone="warning">{text("上次账本写入失败，以下记录可能尚未保存。请检查磁盘空间和目录权限。", "The last save failed. Check disk space and directory permissions. Some records are in memory only.")}</InlineAlert>}
      {filtered.length > 0 && <div className="space-y-2 text-xs tabular-nums">
        <h4 className="font-semibold">{filters.month ? `${filters.month} · ${text("月报", "Monthly report")}` : text("筛选汇总", "Filtered totals")} · {groups.length} {text("个会话", "sessions")} · {total.requests} {text("次尝试", "attempts")} · {total.tokens.toLocaleString()} Token</h4>
        <p>{text("已知估价", "Known estimates")} {money(total.cost)} · {text("净节省", "Net savings")} {money(total.savings)} · {text("每百万 Token", "Per million tokens")} {money(total.unit)} · {text("费用未知", "Unknown cost")} {total.missing}</p>
        <p>{text("其中失败尝试", "Including failed attempts")} {total.failed} · {money(total.retry)} · {text("失败费用未知", "Unknown failed cost")} {total.retryUnknown} · {text("主动停止 / 异常断流", "Stopped / interrupted")} {total.cancelled} / {total.interrupted}</p>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2"><RoutingField label={text("已知费用趋势", "Known cost trend")}><RoutingSelect value={period} onChange={event => setPeriod(event.target.value as Period)} options={[{ value: "day", label: text("按日", "Daily") }, { value: "week", label: text("按周（周一开始）", "Weekly (Monday)") }, { value: "month", label: text("按月", "Monthly") }]} /></RoutingField>
            <div className="max-h-48 space-y-1 overflow-auto">{chart.length === 0 ? "—" : chart.map(item => <div key={item.name} className="flex items-center gap-2"><span>{item.name}</span><div className="flex-1"><div className="h-1.5 rounded bg-current opacity-40" style={{ width: `${100 * (item.cost ?? 0) / peak}%` }} /></div><span>{money(item.cost)}{item.missing > 0 && ` + ${item.missing} ?`}</span></div>)}</div>
          </div>
          <div className="space-y-2"><p className="font-semibold">{text("缓存净节省排行（已知部分）", "Cache savings by key (known only)")}</p>{ranking.length === 0 ? "—" : ranking.map(item => <p key={item.name} className="flex justify-between gap-2"><span className="break-all">{label(item.name)}</span>{money(item.savings)}</p>)}</div>
        </div>
      </div>}
      {!busy && !error && !groups.length && <p className="text-text-secondary">{text("暂无匹配会话", "No matching sessions")}</p>}
      {groups.slice(0, limit).map(group => <details key={group.id} className="border-t border-border pt-2 text-xs">
        <summary className="cursor-pointer space-y-1">
          <span className="break-all font-semibold">{project(group.parts[0].project)} · {group.parts[0].category} · {group.parts[0].session.slice(0, 12)}</span> · {new Date(group.parts[0].updatedAt).toLocaleString()}
          <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
            <span>{text("尝试 / 切换", "Attempts / failovers")} {group.requests} / {group.failovers}</span>
            <span>{text("输入 / 输出", "In / out")} {group.input.toLocaleString()} / {group.output.toLocaleString()}</span>
            <span>{text("缓存读取占比", "Cache read")} {group.hit === null ? "—" : `${(group.hit * 100).toFixed(1)}%`}</span>
            <span>{text("估算", "Est.")} {money(group.cost)} · {text("净节省", "Net savings")} {money(group.savings)}</span>
            {group.unknown > 0 && <span>{text("缺少用量或价格", "Missing usage or price")} {group.unknown}</span>}
          </div>
        </summary>
        {group.parts.map(part => <p key={JSON.stringify([part.keyId, part.model, part.day, part.project])} className="break-all py-1 text-text-secondary">{billDate(part) || "—"} · {label(part.keyId)} · {part.model} × {attempts(part)} · {money(totals([part]).cost)} · {text("缺用量 / 未定价", "No usage / unpriced")} {part.missing} / {part.unpriced}</p>)}
      </details>)}
      {groups.length > limit && <Button size="sm" variant="ghost" onClick={() => setLimit(limit + 24)}>{text("加载更多", "Show more")}</Button>}
    </div>
    {confirm && <ConfirmDialog title={text("清空全部客户端的会话账单？", "Clear session records for all clients?")} description={text("同时清空扩展计数，不影响累计用量、额度窗口和缓存保持。", "Also clears extension counters. Usage totals, quota windows and affinity are unaffected.")} confirmLabel={text("清空", "Clear")} cancelLabel={text("取消", "Cancel")} busy={busy} onCancel={() => setConfirm(false)} onConfirm={() => void refresh(true)} />}
  </details>;
}
