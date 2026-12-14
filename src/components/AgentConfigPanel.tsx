import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { AGENT_CLIENTS, type AgentConfigAction, type AgentConfigView, type ConfigAgent } from "@/lib/agentAccess";
import type { AgentCategory } from "@/lib/clientCategories";
import { api, isTauri } from "@/lib/bridge";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";

export function AgentConfigPanel({ category, port }: { category: AgentCategory; port: number | null }) {
  const t = useT();
  const [legacy, setLegacy] = useState(false);
  const agent = category === "opencode" && legacy ? "opencode-v1" : category;
  return <section className="space-y-2 rounded-card border border-border bg-surface p-3">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-sm font-semibold">{t("agents.title", { name: t(`nav.${category}`) })}</h2>
      {category === "opencode" && <div role="group" aria-label={t("agents.version")} className="flex gap-1">
        {[false, true].map((v1) => <Button key={String(v1)} size="sm" aria-pressed={legacy === v1} variant={legacy === v1 ? "primary" : "outline"} onClick={() => setLegacy(v1)}>{v1 ? "1.x" : "2.x"}</Button>)}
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
  const [confirm, setConfirm] = useState<"apply" | "restore" | null>(null);
  const sequence = useRef(0);
  const showToast = useStore((state) => state.showToast);
  const load = useCallback(async (action: AgentConfigAction = "preview", revision?: string) => {
    if (!desktop) return false;
    const request = ++sequence.current;
    setBusy(true);
    setError("");
    setView(null);
    try {
      const next = await api.agentConfig(agent, action, revision);
      if (sequence.current !== request) return false;
      setView(next);
      return true;
    } catch (cause) {
      if (sequence.current === request) setError(String(cause));
      return false;
    } finally {
      if (sequence.current === request) setBusy(false);
    }
  }, [agent, desktop]);
  useEffect(() => { void load(); return () => { sequence.current++; }; }, [load]);

  async function commit() {
    if (!confirm || !view || busy) return;
    const action = confirm;
    setConfirm(null);
    if (await load(action, view.revision)) showToast("success", t(action === "apply" ? "agents.applied" : "agents.restored", { name: client.name }));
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
    {view && <div className="rounded-control border border-border bg-surface-elevated/60 p-2 text-xs">
      <p className="font-medium text-text-primary">{t("agents.changes")}</p>
      {view.changes.length > 0 ? <ul className="mt-1 space-y-1" aria-label={t("agents.changes")}>
        {view.changes.map((change) => <li key={`${change.kind}:${change.path}`} className="flex items-center gap-2">
          <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[10px] text-text-secondary">{t(`agents.change.${change.kind}`)}</span>
          <code className="break-all text-text-secondary">{change.path}</code>
        </li>)}
      </ul> : <p className="mt-1 text-text-muted">{t("agents.noChanges")}</p>}
    </div>}
    {view?.config && <details className="space-y-2 text-xs">
      <summary className="cursor-pointer font-medium">{t("agents.fragment")}</summary>
      <pre className="max-h-52 select-text overflow-auto rounded-control bg-surface-elevated p-2">{view.config}</pre>
      <p className="text-text-muted">{t("agents.mergeHint")}</p>
    </details>}
    <div className="flex flex-wrap items-center gap-2">
      {view?.config && <Button size="sm" disabled={!view.canApply || busy} onClick={() => setConfirm("apply")}>{t(view.current ? "agents.current" : "agents.apply")}</Button>}
      {view?.config && <Button size="sm" variant="outline" onClick={() => void copy()}><Copy size={14} />{t("agents.copy")}</Button>}
      {view?.canRestore && <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirm("restore")}>{t("agents.restore")}</Button>}
      <Button size="sm" variant="ghost" disabled={!desktop || busy} onClick={() => void load()}><RefreshCw size={14} />{t("common.refresh")}</Button>
    </div>
    {confirm && view && <ConfirmDialog title={`${client.name} · ${t(`agents.${confirm}`)}`} confirmLabel={t(`agents.${confirm}`)} cancelLabel={t("common.cancel")} tone={confirm === "apply" ? "primary" : "danger"}
      description={<><span>{t(`agents.${confirm}Hint`)}</span><code className="mt-2 block break-all">{view.path}</code>{agent === "grok" && confirm === "apply" && <span className="mt-2 block">{t("agents.help.grok")}</span>}</>}
      onCancel={() => setConfirm(null)} onConfirm={() => void commit()} />}
  </div>;
}
