import { useLayoutEffect, useRef, useState } from "react";
import { Loader2, FolderOpen, Play } from "lucide-react";
import { ConsultationReport } from "./ConsultationReport";
import { ConsultationTemplates } from "./ConsultationTemplates";
import {
  canPreview, canWrite, consultationPrompt, pinConsultation,
  type Consultation, type ConsultationTemplate,
} from "@/lib/consultation";
import { prepareConsultation } from "@/lib/brainQuickStart";
import { api } from "@/lib/bridge";
import { Section } from "@/components/ui/Section";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Kbd } from "@/components/ui/Kbd";
import { MODIFIER } from "@/lib/shortcuts";
import { useT } from "@/lib/useT";
import type { AggregatePreview, AggregateResult, BrainConfig, PlannedChange, ProviderKey } from "@/types";

type Phase = "idle" | "planning" | "planned" | "previewing" | "preview" | "writing" | "done";

type Props = {
  config: BrainConfig;
  keys: ProviderKey[];
  dirty: boolean;
  saving: boolean;
  onSave: (next: BrainConfig) => Promise<boolean>;
};

export function BrainRunPanel({ config, keys, dirty, saving, onSave }: Props) {
  const t = useT();
  const [prompt, setPrompt] = useState("");
  const [template, setTemplate] = useState<ConsultationTemplate>("general");
  const [phase, setPhase] = useState<Phase>("idle");
  const [session, setSession] = useState<Consultation | null>(null);
  const [autoPreview, setAutoPreview] = useState(false);
  const [preview, setPreview] = useState<AggregatePreview | null>(null);
  const [result, setResult] = useState<AggregateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setup = prepareConsultation(config, keys, dirty);
  const request = consultationPrompt(prompt, template, t);
  const hasProject = !!(config.workDir?.trim() || config.autoFollowActive);
  const busy = saving || phase === "planning" || phase === "previewing" || phase === "writing";
  const current = useRef<{ config: BrainConfig; request: string } | null>(null);
  useLayoutEffect(() => {
    current.current = { config, request };
    return () => { current.current = null; };
  }, [config, request]);

  const fail = (reason: unknown, back: Phase) => {
    setError(String((reason as Error)?.message ?? reason));
    setPhase(back);
  };

  const runPreview = async (round: Consultation) => {
    if (!current.current || !canPreview(round, current.current.config, current.current.request)) return;
    setPhase("previewing");
    setError(null);
    try {
      const response = await api.runAggregatePreview(
        round.config.categoryId,
        round.request,
        round.answer.content,
        round.workDir,
        round.planStartedMs,
      );
      if (response.workDir !== round.workDir) throw new Error(t("brain.projectMismatch"));
      setPreview(response);
      setPhase("preview");
    } catch (reason) {
      fail(reason, "planned");
    }
  };

  const runPlan = async () => {
    if (busy || !prompt.trim() || "error" in setup) return;
    setPhase("planning");
    setError(null);
    setSession(null);
    setPreview(null);
    setResult(null);
    try {
      if (setup.save && !(await onSave(setup.next))) {
        setPhase("idle");
        return;
      }
      if (!current.current || current.current.request !== request ||
          (current.current.config !== config && current.current.config !== setup.next)) {
        setPhase("idle");
        return;
      }
      const answer = await api.runAggregatePlan(config.categoryId, request);
      if (answer.resultType !== "plan") throw new Error(answer.content);
      const round = pinConsultation(setup.next, request, answer);
      setSession(round);
      setPhase("planned");
      if (autoPreview && hasProject) await runPreview(round);
    } catch (reason) {
      fail(reason, "idle");
    }
  };

  const runWrite = async () => {
    if (busy || phase !== "preview" || !session || !preview || !canWrite(session, config, request, preview)) return;
    setPhase("writing");
    setError(null);
    try {
      const response = await api.runAggregateWrite(
        session.config.categoryId,
        preview.content,
        session.workDir,
        session.planStartedMs,
      );
      if (response.resultType !== "applied") throw new Error(response.content);
      setResult(response);
      setPhase("done");
    } catch (reason) {
      fail(reason, "preview");
    }
  };

  const writable = preview?.changes.filter((change) => !change.rejected) ?? [];
  const rejected = preview?.changes.filter((change) => change.rejected) ?? [];
  const stale = session && (session.config !== config || session.request !== request);
  const progress = phase === "planning" ? "runThinking" : phase === "previewing" ? "runPreviewing" : phase === "writing" ? "runWriting" : null;
  return (
    <Section title={t("brain.runTitle")} className="space-y-3">
      <ConsultationTemplates value={template} onChange={setTemplate} disabled={busy} />
      <div className="sr-control">
        <textarea
          aria-label={t("brain.consultQuestion")}
          className="block min-h-24 w-full resize-y bg-transparent p-3 leading-relaxed outline-none placeholder:text-text-muted"
          rows={4}
          value={prompt}
          disabled={busy}
          placeholder={t(`brain.template.${template}.placeholder`)}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing && !event.repeat) {
              event.preventDefault();
              void runPlan();
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
          {hasProject ? (
            <label className="flex items-center gap-2 text-xs text-text-secondary">
              <input type="checkbox" disabled={busy} checked={autoPreview} onChange={(event) => setAutoPreview(event.target.checked)} />
              {t("brain.autoPreview")}
            </label>
          ) : (
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-control text-xs text-primary hover:underline"
              onClick={() => {
                const section = document.getElementById("brain-project");
                section?.focus({ preventScroll: true });
                section?.scrollIntoView({ block: "start" });
              }}
            >
              <FolderOpen size={14} aria-hidden />{t("brain.setProject")}
            </button>
          )}
          <div className="ml-auto flex items-center gap-3">
            <Kbd className="hidden sm:inline-flex">{MODIFIER} Enter</Kbd>
            <Button disabled={busy || !prompt.trim() || "error" in setup} onClick={() => void runPlan()}>
              {progress ? <Loader2 className="animate-spin" size={14} aria-hidden /> : <Play size={14} aria-hidden />}
              {t(`brain.${progress ?? ("error" in setup ? "runStart" : setup.action)}`)}
            </Button>
          </div>
        </div>
      </div>
      {"error" in setup ? <p className="text-xs text-warning">{t(`brain.${setup.error}`)}</p> : (
        <details key={setup.action} open={setup.action === "configureAndRun"} className="text-xs text-text-secondary">
          <summary className="cursor-pointer break-words">
            {t("brain.modelSummary", { n: setup.members.length, decider: setup.decider })}
          </summary>
          <div className="mt-1.5 space-y-0.5 break-words pl-4 leading-relaxed">
            {setup.members.map((label, index) => <div key={index}>{label}</div>)}
            {setup.summarizer && <div>{t("brain.summarizer")} {setup.summarizer}</div>}
            {setup.members.length < setup.next.members.length && <p className="text-warning">{t("brain.skippedMembers", { n: setup.next.members.length - setup.members.length })}</p>}
            <p>{t("brain.consultCost")}</p>
          </div>
        </details>
      )}
      {session && (
        <div className="space-y-3 border-t border-border pt-3">
          <ConsultationReport answer={session.answer} />
          {result ? (
            <div className="space-y-2 text-xs">
              <div role="status" className={`font-bold ${result.filesModified?.length === writable.length ? "text-success" : "text-warning"}`}>
                {t("brain.runResultTitle", { n: result.filesModified?.length ?? 0, total: writable.length })}
              </div>
              <ul className="break-all font-mono text-text-secondary">{result.filesModified?.map((path) => <li key={path}>{path}</li>)}</ul>
              <details open={(result.filesModified?.length ?? 0) < writable.length}>
                <summary className="cursor-pointer text-text-secondary">{t("brain.writeDetails")}</summary>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-text-secondary">{result.content}</pre>
              </details>
            </div>
          ) : stale ? <p role="status" className="text-xs text-warning">{t("brain.stale")}</p>
            : preview ? (
              <>
                <PreviewList preview={preview} writable={writable} rejected={rejected} />
                {phase === "preview" && canWrite(session, config, request, preview) && (
                  <Button disabled={busy} onClick={() => void runWrite()}>{t("brain.runWrite", { n: writable.length })}</Button>
                )}
              </>
            ) : phase === "planned" && canPreview(session, config, request) ? (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void runPreview(session)}>{t("brain.runConfirm")}</Button>
            ) : autoPreview && hasProject && session.answer.source !== "members" && !canPreview(session, config, request) && (
              <p role="status" className="text-xs text-warning">{t("brain.runNoWorkDir")}</p>
            )}
        </div>
      )}
      {error && <p role="alert" className="whitespace-pre-wrap break-words text-xs text-danger">{error}</p>}
    </Section>
  );
}

/** 落盘清单：一行一个文件，标出「覆盖 / 新建 / 已拒绝」与字节数。 */
function PreviewList({
  preview,
  writable,
  rejected,
}: {
  preview: AggregatePreview;
  writable: PlannedChange[];
  rejected: PlannedChange[];
}) {
  const t = useT();
  return (
    <div className="space-y-2">
      <h3 className="font-bold">{t("brain.runPreviewTitle")}</h3>
      {preview.changes.length === 0 ? (
        <p className="text-xs text-text-secondary">{t("brain.runNoChanges")}</p>
      ) : (
        <>
          <div className="text-xs text-text-secondary">{t("brain.runPreviewHint")}</div>
          {preview.workDir && (
            <div className="break-all font-mono text-xs text-text-secondary">{preview.workDir}</div>
          )}
          <ul className="sr-rows">
            {/* key 必须带序号：同一路径**可以**在清单里出现两次（决策者重复输出时，第二条
                会带「重复块」的拒绝原因），裸用 path 会撞 React key —— 同 BrainPage 里
                `updateMemberModel` 那条确定性 id 踩过的坑。 */}
            {preview.changes.map((c, i) => (
              <li
                key={`${i}-${c.path}`}
                className="flex flex-wrap items-baseline gap-x-3 py-1.5 text-xs"
              >
                {c.rejected ? (
                  <Badge variant="danger">{t("brain.runRejectedTag")}</Badge>
                ) : c.exists ? (
                  <Badge variant="warning">{t("brain.runOverwrite")}</Badge>
                ) : (
                  <Badge variant="success">{t("brain.runCreate")}</Badge>
                )}
                <span className="break-all font-mono text-text-primary">{c.path}</span>
                <span className="tabular-nums text-text-secondary">{c.bytes} B</span>
                {c.rejected && <span className="basis-full text-text-secondary">{c.rejected}</span>}
              </li>
            ))}
          </ul>
          {rejected.length > 0 && (
            <div className="text-xs text-warning">
              {t("brain.runRejectedCount", { n: rejected.length })}
            </div>
          )}
          {writable.some((c) => c.exists) && (
            <div className="text-xs text-text-secondary">{t("brain.runBackupNote")}</div>
          )}
        </>
      )}
      <details>
        <summary className="cursor-pointer text-xs text-text-secondary">
          {t("brain.runDeciderOutput")}
        </summary>
        <pre className="sr-code mt-2 max-h-64 overflow-auto font-mono text-xs leading-relaxed">
          {preview.content}
        </pre>
      </details>
    </div>
  );
}
