import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { RadioList } from "@/components/ui/RadioList";
import { Section } from "@/components/ui/Section";
import { useT } from "@/lib/useT";
import type { AffinityMode } from "@/lib/routingPolicies";

const MODES: AffinityMode[] = ["off", "turn", "session", "cache"];

export function SessionAffinityPanel({ value, onChange, onClear, busy }: {
  value: AffinityMode; onChange: (value: AffinityMode) => void; onClear: () => Promise<void>; busy: boolean;
}) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  return <>
    <Section title={t("routing.affinity.mode")}>
      <p className="max-w-[46rem] text-text-secondary">{t("routing.affinity.hint")}</p>
      <RadioList
        label={t("routing.affinity.mode")}
        value={value}
        disabled={busy}
        onChange={onChange}
        items={MODES.map((mode) => ({ value: mode, label: t(`routing.affinity.${mode}`), desc: t(`routing.affinity.${mode}Desc`) }))}
      />
    </Section>
    <Section title={t("routing.activity.identity")}>
      <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("routing.affinity.identityNote")}</p>
    </Section>
    <Section title={t("routing.affinity.records")}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 max-w-[46rem] flex-1 basis-64 text-xs leading-relaxed text-text-secondary">{t("routing.affinity.recordsDesc")}</p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirm(true)}>{t("routing.affinity.clear")}</Button>
      </div>
    </Section>
    {confirm && <ConfirmDialog title={t("routing.affinity.clearTitle")} description={t("routing.affinity.clearBody")} confirmLabel={t("common.confirm")} cancelLabel={t("common.cancel")} busy={busy} onCancel={() => setConfirm(false)} onConfirm={() => { void onClear().then(() => setConfirm(false)); }} />}
  </>;
}
