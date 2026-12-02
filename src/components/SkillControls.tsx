import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { DialogBody, DialogFrame, DialogHeader } from "@/components/ui/DialogFrame";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Switch } from "@/components/ui/Switch";
import { useT } from "@/lib/useT";
import type { SkillFailure, SkillTargets } from "@/types";

export function SkillSwitch({ label, ...props }: { label: string; checked: boolean; disabled: boolean; onCheckedChange: (value: boolean) => void }) {
  return <label className="flex items-center gap-2 text-xs"><Switch aria-label={label} {...props} /><span>{label}</span></label>;
}

export function SkillTargetsPicker({ value, onChange, disabled }: { value: SkillTargets; onChange: (value: SkillTargets) => void; disabled: boolean }) {
  const t = useT();
  return <fieldset disabled={disabled} className="flex flex-wrap items-center gap-4 rounded-control border border-border p-3">
    <legend className="px-1 text-xs text-text-secondary">{t("skills.targets")}</legend>
    <SkillSwitch checked={value.claudeCli} onCheckedChange={(claudeCli) => onChange({ ...value, claudeCli })} disabled={disabled} label="Claude CLI" />
    <SkillSwitch checked={value.codex} onCheckedChange={(codex) => onChange({ ...value, codex })} disabled={disabled} label="Codex" />
    <span className="text-xs text-text-muted">{t("skills.targetsHint")}</span>
  </fieldset>;
}

export function SkillFailures({ failures }: { failures: SkillFailure[] }) {
  const t = useT();
  if (!failures.length) return null;
  return <InlineAlert tone="danger"><p className="font-medium">{t("skills.errors")}</p><ul className="mt-1 list-disc space-y-1 pl-4">
    {failures.map((failure, index) => <li key={`${failure.key}:${index}`} className="break-all">{failure.key}: {failure.error}</li>)}
  </ul></InlineAlert>;
}

export function SkillDialog({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("button, input, select")?.focus();
    return () => previous?.focus();
  }, []);
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) { event.preventDefault(); close.current(); }
      if (event.key !== "Tab") return;
      const focusable = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]') ?? []);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [busy]);
  return <DialogFrame size="xl" panelRef={panel} ariaLabel={title} onBackdropMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <DialogHeader><h2 className="text-sm font-semibold">{title}</h2><Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>{t("common.close")}</Button></DialogHeader>
    <DialogBody className="space-y-4">{children}</DialogBody>
  </DialogFrame>;
}
