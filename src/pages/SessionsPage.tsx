import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/bridge";
import { defaultAgentFilters, filterAgentSessions, sessionClientName, SESSION_CLIENTS, type AgentSession, type SessionClientTab } from "@/lib/agentSessions";
import { agentSessionStore, querySignature, sessionView } from "@/lib/agentSessionStore";
import { useT } from "@/lib/useT";
import { Undo2 } from "lucide-react";
import { CodexSessionsPage } from "./CodexSessionsPage";
import { AgentSessionBrowser } from "@/components/AgentSessionBrowser";
import { SessionClientTabs } from "@/components/SessionClientTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { Button } from "@/components/ui/Button";

export function SessionsPage() {
  const t = useT();
  const [client, setClient] = useState<SessionClientTab>(() =>
    sessionView.client === "all" || SESSION_CLIENTS.includes(sessionView.client) ? sessionView.client : "all");
  const [filters, setFilters] = useState({ ...defaultAgentFilters, query: sessionView.query });
  const [advanced, setAdvanced] = useState(false);
  const [pending, setPending] = useState<AgentSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<string | null>(null);
  const state = useSyncExternalStore(agentSessionStore.subscribe, agentSessionStore.snapshot, agentSessionStore.snapshot);
  const wanted = client === "all" ? SESSION_CLIENTS : [client];
  useEffect(() => {
    if (advanced) return;
    const clients = client === "all" ? SESSION_CLIENTS : [client];
    void agentSessionStore.load(clients.filter((item) => item !== "codex"), filters);
    const timer = setTimeout(() => { if (clients.includes("codex")) void agentSessionStore.load(["codex"], filters); }, 300);
    return () => clearTimeout(timer);
  }, [client, filters.query, filters.archive, advanced]);
  const selectClient = (value: SessionClientTab) => {
    if (advanced) void agentSessionStore.load(["codex"], filters, true);
    sessionView.client = value; setClient(value); setAdvanced(false);
  };
  const refresh = () => agentSessionStore.load(wanted, filters, true);
  const loading = wanted.some((item) => state.loading[item] || (!state.lists[item] && !state.errors[item])
    || (item === "codex" && !state.errors[item] && state.lists[item]?.signature !== querySignature(filters)));
  const failed = wanted.filter((item) => state.errors[item]);
  const warnings = wanted.flatMap((item) => state.lists[item]?.warnings ?? []);
  const rows = wanted.flatMap((item) => state.lists[item]?.rows ?? []);
  const counts: Partial<Record<SessionClientTab, number>> = {};
  for (const item of SESSION_CLIENTS) {
    const list = state.lists[item];
    if (!list) continue;
    counts[item] = filterAgentSessions(list.rows, filters).length;
    if (item === "codex" && list.signature === querySignature(filters) && filters.surface !== "desktop") counts[item] = list.total;
  }
  if (SESSION_CLIENTS.every((item) => counts[item] !== undefined)) counts.all = SESSION_CLIENTS.reduce((sum, item) => sum + (counts[item] ?? 0), 0);
  const tabs = (disabled: boolean) => <SessionClientTabs value={client} disabled={disabled} counts={counts} onChange={selectClient} />;
  const remove = async () => {
    if (!pending || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (pending.client === "codex") {
        const result = await api.deleteCodexSessionWithUndo(pending.path);
        setUndo(result.undoToken); setNotice(t("agents.deleted", { path: result.backupDir }));
      } else {
        const backup = await api.deleteAgentSession(pending.client, pending.key);
        setNotice(t("agents.deleted", { path: backup }));
      }
    } catch (failure) { setError(String(failure)); }
    finally { setPending(null); await refresh(); setBusy(false); }
  };
  const restore = async () => {
    if (!undo || busy) return;
    setBusy(true); setError("");
    try { await api.undoCodexSessionDelete(undo); setUndo(null); setNotice(t("agents.sessionRestored")); }
    catch (failure) { setError(String(failure)); }
    finally { await refresh(); setBusy(false); }
  };
  if (advanced) return <CodexSessionsPage clientTabs={tabs} />;
  return <div className="sr-scroll h-full">
    <PageHeader title={t("agents.title")} description={t("agents.subtitle")} tabs={tabs(busy || pending !== null)}
      actions={<>
        {(client === "all" || client === "codex") && <Button variant="outline" size="sm" disabled={busy || pending !== null} onClick={() => { setClient("codex"); setAdvanced(true); }}>{t("agents.manageCodex")}</Button>}
        <RefreshButton onRefresh={refresh} disabled={busy || loading} idleLabel={t("sessions.refresh")} busyLabel={t("sessions.refreshing")} />
      </>} />
    <div className="sr-page-body">
    <div className="space-y-3 empty:hidden [&:not(:empty)]:pb-4">
      {(warnings.length > 0 || failed.length > 0) && <InlineAlert tone="warning" role="alert"><p>{t("agents.incomplete")}</p>
        <ul className="mt-1 list-inside list-disc break-all">{[...warnings, ...failed.map((item) => `${item}: ${state.errors[item]}`)].map((warning, index) => <li key={index}>{warning}</li>)}</ul>
        <Button size="sm" variant="outline" className="mt-2" disabled={busy || loading} onClick={() => void agentSessionStore.load([...new Set([...failed, ...wanted.filter((item) => state.lists[item]?.warnings.length)])], filters, true)}>{t("agents.retryFailed")}</Button>
      </InlineAlert>}
      {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
      {(notice || undo) && <InlineAlert tone="success" role="status" action={undo && <Button size="sm" variant="outline" disabled={busy} onClick={() => void restore()}><Undo2 size={14} aria-hidden />{t("agents.undo")}</Button>}><p className="break-all">{notice}</p></InlineAlert>}
    </div>
    <AgentSessionBrowser rows={rows} filters={filters} onFilters={(next) => { sessionView.query = next.query; setFilters(next); }}
      disabled={busy} loading={loading} failed={failed.length === wanted.length} total={wanted.reduce((sum, item) => sum + (counts[item] ?? 0), 0)}
      onCopy={(text) => navigator.clipboard.writeText(text)} onDelete={setPending} />
    <p className="max-w-[46rem] border-t border-border pt-4 text-xs leading-relaxed text-text-secondary">{t("agents.scope")}</p>
    {pending && <ConfirmDialog title={t("sessions.delete")} description={t("agents.deleteConfirm", { title: pending.title || pending.id, client: sessionClientName(pending) })}
      confirmLabel={t("sessions.delete")} cancelLabel={t("common.cancel")} busy={busy} onCancel={() => setPending(null)} onConfirm={() => void remove()} />}
  </div></div>;
}
