import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { AGENT_CLIENTS, createAgentPreview, type AgentConfigView, type ConfigAgent } from "@/lib/agentAccess";
import type { AgentCategory } from "@/lib/clientCategories";
import { api, isTauri } from "@/lib/bridge";
import { useBackendEvent } from "@/lib/useBackendEvents";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";

export function AgentConfigPanel({ category, port }: { category: AgentCategory; port: number | null }) {
  const t = useT();
  const [legacy, setLegacy] = useState(false);
  const agent = category === "opencode" && legacy ? "opencode-v1" : category;
  return <section className="space-y-2 rounded-card border border-border bg-surface p-3">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-sm font-semibold">{t("agents.configTitle", { name: t(`nav.${category}`) })}</h2>
      {category === "opencode" && <div role="group" aria-label={t("agents.version")} className="flex items-center gap-1">
        <span className="mr-1 text-xs text-text-secondary">{t("agents.version")}</span>
        <Button size="sm" aria-pressed={!legacy} variant={legacy ? "outline" : "primary"} onClick={() => setLegacy(false)}>{t("agents.formatAuto")}</Button>
        <Button size="sm" aria-pressed={legacy} variant={legacy ? "primary" : "outline"} onClick={() => setLegacy(true)}>{t("agents.formatV1")}</Button>
      </div>}
    </div>
    <ProfileConfig key={`${agent}:${port}`} agent={agent} port={port} />
  </section>;
}

function ProfileConfig({ agent, port }: { agent: ConfigAgent; port: number | null }) {
  const t = useT();
  const desktop = isTauri();
  const client = AGENT_CLIENTS.find((item) => item.id === agent)!;
  const [view, setView] = useState<AgentConfigView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<{ action: "apply" | "restore"; revision: string } | null>(null);
  const confirm = confirmation?.action;
  const sequence = useRef(0);
  const writing = useRef<Promise<AgentConfigView> | null>(null);
  const preview = useMemo(() => createAgentPreview(() => api.agentConfig(agent, "preview"), (next) => {
    setView(next);
    setConfirmation((pending) => pending?.revision === next.revision ? pending : null);
  }), [agent]);
  const showToast = useStore((state) => state.showToast);
  const load = useCallback(async () => {
    if (!desktop) return;
    const request = ++sequence.current;
    setBusy(true);
    setError("");
    try {
      await preview(writing.current);
    } catch (cause) {
      if (sequence.current === request) {
        setView(null);
        setConfirmation(null);
        setError(String(cause));
      }
    } finally {
      if (sequence.current === request) setBusy(false);
    }
  }, [desktop, preview]);
  useEffect(() => { void load(); return () => { sequence.current++; }; }, [load]);
  useBackendEvent(["config"], () => { if (port) void load(); });

  async function commit() {
    if (!confirmation || !view || busy || writing.current || confirmation.revision !== view.revision) return;
    const { action, revision } = confirmation;
    const request = ++sequence.current;
    setConfirmation(null);
    setBusy(true);
    setError("");
    setView(null);
    try {
      writing.current = api.agentConfig(agent, action, revision);
      const next = await writing.current;
      if (sequence.current === request) setView(next);
      showToast("success", t(action === "apply" ? "agents.applied" : "agents.restored", { name: client.name }));
    } catch (cause) {
      if (sequence.current === request) setError(String(cause));
      else showToast("error", String(cause));
    } finally {
      writing.current = null;
      if (sequence.current === request) setBusy(false);
    }
  }

  async function copy() {
    if (!view?.config) return;
    try {
      await navigator.clipboard.writeText(view.config);
      showToast("success", t("agents.copied", { name: client.name }));
    } catch (cause) { setError(String(cause)); }
  }

  return <div aria-busy={busy} className="space-y-2">
    <p className="text-xs text-text-secondary">{t(`agents.help.${agent}`)}</p>
    {view?.path && <p className="break-all text-xs text-text-secondary">{t("agents.path")} ({client.format}): <code>{view.path}</code></p>}
    {!desktop ? <InlineAlert>{t("agents.desktopOnly")}</InlineAlert> : !port && <p className="text-xs text-text-muted">{t("agents.startHint")}</p>}
    {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
    {view?.issue && <InlineAlert tone="warning" role="alert">{view.issue}</InlineAlert>}
    {view && <AgentConfigChanges view={view} />}
    {view?.config && <details className="space-y-2 text-xs">
      <summary className="cursor-pointer font-medium">{t("agents.fragment")}</summary>
      <pre className="max-h-52 select-text overflow-auto rounded-control bg-surface-elevated p-2">{view.config}</pre>
      <p className="text-text-muted">{t("agents.mergeHint")}</p>
    </details>}
    <div className="flex flex-wrap items-center gap-2">
      {view?.config && <Button size="sm" disabled={!view.canApply || busy} onClick={() => setConfirmation({ action: "apply", revision: view.revision })}>{t(view.current ? "agents.current" : "agents.apply")}</Button>}
      {view?.config && <Button size="sm" variant="outline" disabled={busy} onClick={() => void copy()}><Copy size={14} />{t("agents.copy")}</Button>}
      {view?.canRestore && <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmation({ action: "restore", revision: view.revision })}>{t("agents.restore")}</Button>}
      <Button size="sm" variant="ghost" disabled={!desktop || busy} onClick={() => void load()}><RefreshCw size={14} />{t("common.refresh")}</Button>
    </div>
    {confirm && view && <ConfirmDialog title={`${client.name} · ${t(`agents.${confirm}`)}`} confirmLabel={t(`agents.${confirm}`)} cancelLabel={t("common.cancel")} tone={confirm === "apply" ? "primary" : "danger"}
      description={<><span>{t(`agents.${confirm}Hint`)}</span><code className="mt-2 block break-all">{view.path}</code>{agent === "grok" && confirm === "apply" && <span className="mt-2 block">{t("agents.help.grok")}</span>}</>}
      busy={busy} onCancel={() => setConfirmation(null)} onConfirm={() => void commit()} />}
  </div>;
}

export function AgentConfigChanges({ view }: { view: AgentConfigView }) {
  const t = useT();
  if (!view.config || !(view.canApply || view.current)) return null;
  return <div className="rounded-control border border-border bg-surface-elevated/60 p-2 text-xs">
    <p className="font-medium text-text-primary">{t("agents.changes")}</p>
    {view.changes.length > 0 ? <ul className="mt-1 space-y-1" aria-label={t("agents.changes")}>
      {view.changes.map((change) => <li key={`${change.kind}:${change.path}`} className="flex items-center gap-2">
        <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[10px] text-text-secondary">{t(`agents.change.${change.kind}`)}</span>
        <code className="break-all text-text-secondary">{change.path}</code>
      </li>)}
    </ul> : <p className="mt-1 text-text-muted">{t("agents.noChanges")}</p>}
  </div>;
}
