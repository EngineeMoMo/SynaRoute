import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Choices } from "@/components/ui/Choices";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { AGENT_CLIENTS, createAgentPreview, type AgentConfigView, type ConfigAgent } from "@/lib/agentAccess";
import type { AgentCategory } from "@/lib/clientCategories";
import { api, isTauri } from "@/lib/bridge";
import { useBackendEvent } from "@/lib/useBackendEvents";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";

/**
 * 手动写入配置的客户端：看清将写入什么，再点写入。
 * 打开页面时配置已经是最新的，就收成一行；刚写入成功不收，按钮和焦点留在原处。
 */
export function AgentConfigPanel({ category, port }: { category: AgentCategory; port: number | null }) {
  const t = useT();
  const [legacy, setLegacy] = useState(false);
  const [settled, setSettled] = useState(false);
  const agent = category === "opencode" && legacy ? "opencode-v1" : category;
  return (
    <details className="sr-fold sr-fold--first" open={!settled}>
      <summary>
        {t("agents.configTitle", { name: t(`nav.${category}`) })}
        {settled && <span className="ml-4 text-xs font-normal text-text-secondary">{t("agents.current")}</span>}
      </summary>
      <div className="space-y-3">
        {category === "opencode" && (
          <div className="flex flex-wrap items-center gap-x-5">
            <span className="text-xs text-text-secondary">{t("agents.version")}</span>
            <Choices
              label={t("agents.version")}
              value={legacy ? "v1" : "auto"}
              items={[{ value: "auto", label: t("agents.formatAuto") }, { value: "v1", label: t("agents.formatV1") }]}
              onChange={(value) => setLegacy(value === "v1")}
            />
          </div>
        )}
        <ProfileConfig key={`${agent}:${port}`} agent={agent} port={port} onOpened={(view) => setSettled(view.current)} />
      </div>
    </details>
  );
}

function ProfileConfig({ agent, port, onOpened }: {
  agent: ConfigAgent;
  port: number | null;
  /** 打开后第一次读到配置时通知一次。 */
  onOpened: (view: AgentConfigView) => void;
}) {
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
  const opened = useRef(false);
  const notifyOpened = useRef(onOpened);
  notifyOpened.current = onOpened;
  const preview = useMemo(() => createAgentPreview(() => api.agentConfig(agent, "preview"), (next) => {
    setView(next);
    if (!opened.current) {
      opened.current = true;
      notifyOpened.current(next);
    }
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

  return <div aria-busy={busy} className="space-y-3 text-xs">
    <p className="max-w-[46rem] leading-relaxed text-text-secondary">{t(`agents.help.${agent}`)}</p>
    {view?.path && <p className="break-all text-text-secondary">{t("agents.path")} ({client.format}) <code className="font-mono text-text-primary">{view.path}</code></p>}
    {!desktop ? <InlineAlert>{t("agents.desktopOnly")}</InlineAlert> : !port && <p>{t("agents.startHint")}</p>}
    {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
    {view?.issue && <InlineAlert tone="warning" role="alert">{view.issue}</InlineAlert>}
    {view && <AgentConfigChanges view={view} />}
    {view?.config && <details>
      <summary className="cursor-pointer font-bold">{t("agents.fragment")}</summary>
      <pre className="mt-2 max-h-52 select-text overflow-auto bg-surface p-3 font-mono">{view.config}</pre>
      <p className="mt-2 text-text-secondary">{t("agents.mergeHint")}</p>
    </details>}
    <div className="flex flex-wrap items-center gap-2">
      {view?.config && <Button size="sm" disabled={!view.canApply || busy} onClick={() => setConfirmation({ action: "apply", revision: view.revision })}>{t(view.current ? "agents.current" : "agents.apply")}</Button>}
      {view?.config && <Button size="sm" variant="outline" disabled={busy} onClick={() => void copy()}>{t("agents.copy")}</Button>}
      {view?.canRestore && <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmation({ action: "restore", revision: view.revision })}>{t("agents.restore")}</Button>}
      <Button size="sm" variant="ghost" disabled={!desktop || busy} onClick={() => void load()}>{t("common.refresh")}</Button>
    </div>
    {confirm && view && <ConfirmDialog title={t(`agents.${confirm}Title`, { name: client.name })} confirmLabel={t(`agents.${confirm}`)} cancelLabel={t("common.cancel")} tone={confirm === "apply" ? "primary" : "danger"}
      description={<><span>{t(`agents.${confirm}Hint`)}</span><code className="mt-2 block break-all">{view.path}</code>{agent === "grok" && confirm === "apply" && <span className="mt-2 block">{t("agents.help.grok")}</span>}</>}
      busy={busy} onCancel={() => setConfirmation(null)} onConfirm={() => void commit()} />}
  </div>;
}

export function AgentConfigChanges({ view }: { view: AgentConfigView }) {
  const t = useT();
  if (!view.config || !(view.canApply || view.current)) return null;
  return <div>
    <p className="font-bold">{t("agents.changes")}</p>
    {view.changes.length > 0 ? <ul className="mt-1 space-y-0.5" aria-label={t("agents.changes")}>
      {view.changes.map((change) => <li key={`${change.kind}:${change.path}`} className="flex gap-3">
        <span className="w-10 shrink-0 text-text-secondary">{t(`agents.change.${change.kind}`)}</span>
        <code className="break-all font-mono">{change.path}</code>
      </li>)}
    </ul> : <p className="mt-1 text-text-secondary">{t("agents.noChanges")}</p>}
  </div>;
}
