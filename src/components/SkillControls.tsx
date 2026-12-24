import { createContext, useContext, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/Button";
import { DialogBody, DialogFrame, DialogHeader, dialogTitle } from "@/components/ui/DialogFrame";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Switch } from "@/components/ui/Switch";
import { useT } from "@/lib/useT";
import { SKILL_TARGETS, targetAvailable, targetEnabled, withTarget } from "@/lib/skills";
import type { SkillFailure, SkillRoot, SkillTargets } from "@/types";

export const SkillActivityContext = createContext<{ id: string; message: string } | null>(null);

export function SkillActionButton({ activity, children, disabled, ...props }: ButtonProps & { activity: string }) {
  const pending = useContext(SkillActivityContext);
  const loading = pending?.id === activity;
  return <Button {...props} disabled={disabled || !!pending} aria-busy={loading || undefined}>
    {loading ? <><LoaderCircle size={14} aria-hidden className="shrink-0 animate-spin motion-reduce:animate-none" />{pending.message}</> : children}
  </Button>;
}

export function SkillActivity() {
  const pending = useContext(SkillActivityContext);
  if (!pending) return null;
  return <div role="status" aria-live="polite" className="sticky top-2 z-10 mx-auto flex w-fit max-w-full items-center gap-2 rounded-full bg-surface-overlay px-4 py-2 text-xs shadow-elevated ring-1 ring-text-primary/[0.07]">
    <LoaderCircle size={15} aria-hidden className="shrink-0 animate-spin text-primary motion-reduce:animate-none" />
    <span>{pending.message}</span>
  </div>;
}

export function SkillSwitch({ label, ...props }: { label: string; checked: boolean; disabled: boolean; onCheckedChange: (value: boolean) => void }) {
  return <label className="flex items-center gap-2 text-xs"><Switch aria-label={label} {...props} /><span>{label}</span></label>;
}

export function SkillTargetsPicker({ value, onChange, disabled, roots }: { value: SkillTargets; onChange: (value: SkillTargets) => void; disabled: boolean; roots: SkillRoot[] }) {
  const t = useT();
  return <fieldset disabled={disabled} className="min-w-0">
    <legend className="sr-only">{t("skills.targets")}</legend>
    <p aria-hidden className="font-medium">{t("skills.targets")}</p>
    <div className="my-2 flex flex-wrap items-center gap-x-6 gap-y-2">
    {SKILL_TARGETS.map((target) => {
      const name = t(`skills.target.${target}`);
      const root = roots.find((item) => item.target === target);
      const available = targetAvailable(roots, target);
      const hint = available ? undefined : t(root?.reason ? "skills.targetBlocked" : "skills.targetMissing", { name, reason: root?.reason ?? "" });
      return <span key={target} title={hint} className={available ? undefined : "opacity-60"}>
        <SkillSwitch checked={available && targetEnabled(value, target)} onCheckedChange={(enabled) => onChange(withTarget(value, target, enabled))} disabled={disabled || !available} label={name} />
      </span>;
    })}
    </div>
    <p className="text-xs text-text-secondary">{t("skills.targetsHint")}</p>
  </fieldset>;
}

export function SkillFailures({ failures }: { failures: SkillFailure[] }) {
  const t = useT();
  if (!failures.length) return null;
  return <InlineAlert tone="danger"><p className="font-bold">{t("skills.errors")}</p><ul className="mt-1 list-disc space-y-1 pl-4">
    {failures.map((failure, index) => <li key={`${failure.key}:${index}`} className="break-all">{failure.key}: {failure.error}</li>)}
  </ul></InlineAlert>;
}

export function SkillDialog({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  const t = useT();
  return <DialogFrame size="xl" ariaLabel={title} onClose={busy ? undefined : onClose}>
    <DialogHeader><h2 className={dialogTitle}>{title}</h2><Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>{t("common.close")}</Button></DialogHeader>
    <DialogBody className="space-y-4">{children}</DialogBody>
  </DialogFrame>;
}
