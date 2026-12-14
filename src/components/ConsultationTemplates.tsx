import { consultationTemplates, type ConsultationTemplate } from "@/lib/consultation";
import { useT } from "@/lib/useT";

export function ConsultationTemplates({ value, onChange, disabled }: {
  value: ConsultationTemplate; onChange: (value: ConsultationTemplate) => void; disabled: boolean;
}) {
  const t = useT();
  return <fieldset disabled={disabled} className="min-w-0">
    <legend className="sr-only">{t("brain.templateTitle")}</legend>
    <div className="flex flex-wrap gap-1 rounded-control bg-background p-1">
      {consultationTemplates.map((template) => <label key={template} title={t(`brain.template.${template}.description`)} className={`cursor-pointer rounded-control px-2.5 py-1.5 text-xs font-medium focus-within:ring-2 focus-within:ring-ring ${disabled ? "cursor-default opacity-60" : "hover:text-text-primary"} ${value === template ? "bg-surface-elevated text-primary shadow-sm" : "text-text-secondary"}`}>
        <input type="radio" name="consultation-template" value={template} checked={value === template} onChange={() => onChange(template)} className="sr-only" />
        {t(`brain.template.${template}.title`)}
      </label>)}
    </div>
  </fieldset>;
}
