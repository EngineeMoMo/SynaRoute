import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Copy, FileCog, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Choices } from "@/components/ui/Choices";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { RowToggle } from "@/components/ui/RowToggle";
import { AGENT_CLIENTS, createAgentPreview, type AgentConfigView, type ConfigAgent } from "@/lib/agentAccess";
import type { AgentCategory } from "@/lib/clientCategories";
import { api, isTauri } from "@/lib/bridge";
import { useBackendEvent } from "@/lib/useBackendEvents";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";

interface ConfigReading {
  view: AgentConfigView | null;
  error: string;
}

/**
 * 手动写入配置的客户端：看清将写入什么，再点写入。平时只占分组里的一行，右边写着现在的状态。
 * 打开页面后第一次读到配置，有改动要写就自己展开；之后开合都由使用者决定，刚写完不会收起来，焦点留在原处。
 */
export function AgentConfigPanel({ category, port, defaultOpen = false }: { category: AgentCategory; port: number | null; defaultOpen?: boolean }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [legacy, setLegacy] = useState(false);
  const [{ view, error }, setReading] = useState<ConfigReading>({ view: null, error: "" });
  const agent = category === "opencode" && legacy ? "opencode-v1" : category;
  const profile = `${agent}:${port}`;
  const seen = useRef("");
  const onReading = (next: ConfigReading) => {
    setReading(next);
    if (!next.view || seen.current === profile) return;
    seen.current = profile;
    if (next.view.issue || (next.view.config && !next.view.current)) setOpen(true);
  };

  const problem = error || view?.issue;
  const pending = !!view?.config && !view.current;
  const state = problem || (view?.current ? t("agents.state.current") : pending ? t("agents.state.pending") : isTauri() && !port ? t("agents.state.stopped") : "");
  return (
    <section aria-label={t("agents.configTitle", { name: t(`nav.${category}`) })} data-agent-config>
      <RowToggle
        icon={FileCog}
        color={error ? "bg-danger" : problem || pending ? "bg-warning" : undefined}
        title={t("agents.configTitle", { name: t(`nav.${category}`) })}
        open={open}
        onToggle={() => setOpen((value) => !value)}
        controls={id}
      >
        <span className={cn("min-w-0 flex-1 truncate text-right", pending && !problem ? "font-medium text-warning" : "text-text-secondary")} title={state}>{state}</span>
      </RowToggle>
      <div id={id} hidden={!open} className="space-y-3 px-3.5 pb-3.5 pl-[50px]">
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
        <ProfileConfig key={profile} agent={agent} port={port} onReading={onReading} />
      </div>
    </section>
  );
}

function ProfileConfig({ agent, port, onReading }: {
  agent: ConfigAgent;
  port: number | null;
  /** 每次读到新的结果都通知一次，收起时那一行要写出现在的状态。 */
  onReading: (reading: ConfigReading) => void;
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
  const report = useRef(onReading);
  report.current = onReading;
  useEffect(() => { report.current({ view, error }); }, [view, error]);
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

  return <div aria-busy={busy} className="space-y-3 text-xs">
    <p className="max-w-[46rem] leading-relaxed text-text-secondary">{t(`agents.help.${agent}`)}</p>
    {view?.path && <p className="break-all text-text-secondary">{t("agents.path")} ({client.format}) <code className="font-mono text-text-primary">{view.path}</code></p>}
    {!desktop ? <InlineAlert>{t("agents.desktopOnly")}</InlineAlert> : !port && <p>{t("agents.startHint")}</p>}
    {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
    {view?.issue && <InlineAlert tone="warning" role="alert">{view.issue}</InlineAlert>}
    {view && <AgentConfigChanges view={view} />}
    {view?.config && <details>
      <summary className="cursor-pointer font-bold">{t("agents.fragment")}</summary>
      <pre className="sr-code mt-2 max-h-52 select-text overflow-auto font-mono">{view.config}</pre>
      <p className="mt-2 text-text-secondary">{t("agents.mergeHint")}</p>
    </details>}
    <div className="flex flex-wrap items-center gap-2">
      {view?.config && <Button size="sm" disabled={!view.canApply || busy} onClick={() => setConfirmation({ action: "apply", revision: view.revision })}>{t(view.current ? "agents.current" : "agents.apply")}</Button>}
      {view?.config && <Button size="sm" variant="outline" disabled={busy} onClick={() => void copy()}><Copy size={14} aria-hidden />{t("agents.copy")}</Button>}
      {view?.canRestore && <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmation({ action: "restore", revision: view.revision })}>{t("agents.restore")}</Button>}
      <Button size="sm" variant="ghost" disabled={!desktop || busy} onClick={() => void load()}><RefreshCw size={14} aria-hidden />{t("common.refresh")}</Button>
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
