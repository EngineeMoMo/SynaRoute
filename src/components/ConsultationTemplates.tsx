import { consultationTemplates, type ConsultationTemplate } from "@/lib/consultation";
import { useT } from "@/lib/useT";

export function ConsultationTemplates({ value, onChange, disabled }: {
  value: ConsultationTemplate; onChange: (value: ConsultationTemplate) => void; disabled: boolean;
}) {
  const t = useT();
  return <fieldset disabled={disabled} className="min-w-0">
    <legend className="sr-only">{t("brain.templateTitle")}</legend>
    <div className="flex flex-wrap gap-x-5">
      {consultationTemplates.map((template) => {
        const label = t(`brain.template.${template}.title`);
        return <label key={template} title={t(`brain.template.${template}.description`)} data-label={label} aria-disabled={disabled || undefined} className="sr-tab relative cursor-pointer">
          <input type="radio" name="consultation-template" value={template} checked={value === template} onChange={() => onChange(template)} className="sr-only" />
          {label}
        </label>;
      })}
    </div>
  </fieldset>;
}
