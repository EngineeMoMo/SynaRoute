import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { CategoryType } from "@/types";
import { api } from "@/lib/bridge";
import { ACTIVE_REQUESTS_IDLE_POLL_MS, ACTIVE_REQUESTS_POLL_MS, ActiveRequestFeed, requestBytes, requestDuration, sameActiveRequests, type ActiveRequest } from "@/lib/activeRequests";
import { usePolling } from "@/lib/usePolling";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";
import { Button } from "./ui/Button";
import { ConfirmDialog } from "./ui/ConfirmDialog";

/** 列表展不展开由使用者决定，换客户端后保持。它不自己弹开：每来一个请求就展开一次，会把下面的 Key 往下挤。 */
let keepOpen = false;

/** Keyed by category at the call site: rows, confirmations and pending IPC never cross categories. */
export function ActiveRequestsPanel({ category }: { category: CategoryType }) {
  const t = useT();
  const [rows, setRows] = useState<ActiveRequest[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [expanded, setExpanded] = useState(keepOpen);
  const [confirm, setConfirm] = useState<ActiveRequest | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [requested, setRequested] = useState<Set<string>>(new Set());
  const feed = useRef(new ActiveRequestFeed());
  const alive = useRef(true);
  const actionPending = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; feed.current.invalidate(); };
  }, []);
  const refresh = () => feed.current.refresh(
    () => api.listActiveRequests(category),
    (next) => {
      setRows((previous) => sameActiveRequests(previous, next) ? previous : next);
      setLoaded(true); setError("");
      setRequested((previous) => {
        const activeIds = new Set(next.map((row) => row.requestId));
        const remaining = [...previous].filter((id) => activeIds.has(id));
        return remaining.length === previous.size ? previous : new Set(remaining);
      });
    },
    (reason) => { setLoaded(true); setError(String(reason)); },
  );
  const toggle = () => { keepOpen = !expanded; setExpanded(keepOpen); };
  // 展开着或有请求在走时每秒取一次，其余时候 5 秒一次
  const pollMs = expanded || rows.length > 0 ? ACTIVE_REQUESTS_POLL_MS : ACTIVE_REQUESTS_IDLE_POLL_MS;
  usePolling(() => void refresh(), pollMs);

  const stop = async () => {
    if (!confirm || actionPending.current) return;
    actionPending.current = true;
    const id = confirm.requestId;
    setBusy(id); setNote("");
    try {
      const result = await api.stopActiveRequest(category, id);
      if (!alive.current) return;
      setNote(t(result === "finished" ? "active.finished" : "active.requested"));
      if (result !== "finished") setRequested((previous) => new Set([...previous, id]));
      setConfirm(null);
      void refresh();
    } catch (reason) {
      if (alive.current) { setConfirm(null); setNote(String(reason)); }
    } finally {
      actionPending.current = false;
      if (alive.current) setBusy(null);
    }
  };

  return (
    <section aria-label={t("active.title")} data-active-requests>
      <button type="button" onClick={toggle} aria-expanded={expanded}
        className="flex items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary">
        {/* 黄色只表示正在走的请求，和线路图上那辆车是同一个意思 */}
        {rows.length > 0 && <span aria-hidden className="mr-0.5 h-2 w-3.5 border-2 border-[#15131f] bg-go" />}
        {t("active.title")} <span className={cn("tabular-nums", rows.length > 0 && "font-bold text-text-primary")}>{loaded && !error ? rows.length : "—"}</span>
        <ChevronDown size={13} aria-hidden className={cn("transition-transform motion-reduce:transition-none", expanded && "rotate-180")} />
      </button>
      {error && <p role="alert" className="mt-1 break-words text-xs text-danger">{t("active.error", { error })}</p>}
      {expanded && <div className="mt-2 text-xs">
        <p className="max-w-[46rem] leading-relaxed text-text-secondary">{t("active.scope")}</p>
        {note && <p role="status" className="mt-2 text-text-primary">{note}</p>}
        {!loaded && !error && <p className="mt-2 text-text-secondary">{t("active.loading")}</p>}
        {loaded && !error && rows.length === 0 && <p className="mt-2">{t("active.empty")}</p>}
        {rows.length > 0 && <div className="mt-3 max-h-64 overflow-auto">
          <table className="sr-table min-w-[700px]">
            <thead className="sticky top-0 bg-background">
              <tr>{["active.model", "active.key", "active.phase", "active.time", "active.bytes"].map((key) => <th key={key} scope="col">{t(key)}</th>)}<th scope="col"><span className="sr-only">{t("active.stop")}</span></th></tr>
            </thead>
            <tbody>{rows.map((row) => {
              const stopping = row.phase === "stopping" || requested.has(row.requestId) || busy === row.requestId;
              return <tr key={row.requestId}>
                <td className="max-w-64">
                  <div className="break-all">{row.requestedModel || t("active.pending")}</div>
                  {row.realModel && row.realModel !== row.requestedModel && <div className="break-all text-text-secondary">→ {row.realModel}</div>}
                  <div className="break-all font-mono text-xs text-text-secondary" title={row.requestId}>{row.requestId}</div>
                </td>
                <td className="max-w-36 break-words">{row.keyName ?? t("active.pending")}</td>
                <td>
                  <div className={cn(stopping && "text-warning")}>{t(`active.${stopping ? "stopping" : row.phase}`)}</div>
                  <div className="text-text-secondary">{t(row.streaming ? "active.stream" : "active.buffered")}</div>
                  {row.attempts > 0 && <div className="text-text-secondary">{t("active.attempts", { n: row.attempts })}</div>}
                </td>
                <td className="whitespace-nowrap">{requestDuration(row.elapsedMs)} / {row.attemptMs === null ? "—" : requestDuration(row.attemptMs)}</td>
                <td className="whitespace-nowrap">
                  <div>{requestBytes(row.bytesReceived)}</div>
                  <div className="text-text-secondary" title={t("active.lastRead")}>{row.lastReadMs === null ? t("active.noData") : `${t("active.lastRead")} ${requestDuration(row.lastReadMs)}`}</div>
                </td>
                <td className="text-right"><Button variant="danger-outline" size="sm" disabled={stopping || !!busy} onClick={() => setConfirm(row)}>{t(stopping ? "active.stopping" : "active.stop")}</Button></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      </div>}
      {confirm && <ConfirmDialog title={t("active.stopTitle")}
        description={<><span className="block">{t("active.stopBody")}</span><span className="mt-3 block break-all font-mono text-xs">{t("active.request", { id: confirm.requestId })}</span></>}
        confirmLabel={t("active.stop")} cancelLabel={t("common.cancel")}
        onConfirm={() => void stop()} onCancel={() => setConfirm(null)} busy={busy !== null} />}
    </section>
  );
}
