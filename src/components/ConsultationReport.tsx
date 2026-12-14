import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";
import type { AggregateResult } from "@/types";
import { useT } from "@/lib/useT";
import { parseConsultationReport } from "@/lib/consultation";

export function ConsultationReport({ answer }: { answer: AggregateResult }) {
  const { content, source, memberCount } = answer;
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  const sections = source === "members" ? null : parseConsultationReport(content);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setError(false);
    } catch { setError(true); }
  };
  return (
    <section className="space-y-3" aria-label={t("brain.runPlanTitle")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{t("brain.runPlanTitle")}</h3>
          {source && <Badge variant={source === "members" ? "warning" : "neutral"}>
            {t(`brain.source.${source}`, { n: memberCount ?? 0 })}
          </Badge>}
        </div>
        <Button size="sm" variant="outline" onClick={() => void copy()}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {t(copied ? "brain.reportCopied" : "brain.reportCopy")}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-danger">{t("brain.reportCopyFailed")}</p>}
      {sections ? (
        <div className="divide-y divide-border rounded-control border border-border px-4">
          {sections.map((section) => (
            <section key={section.title} className="py-4">
              <h4 className="mb-2 break-words text-sm font-semibold text-text-primary">{section.title}</h4>
              <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-secondary">{section.text}</div>
            </section>
          ))}
        </div>
      ) : <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-control border border-border p-4 font-sans text-sm leading-relaxed text-text-primary">{content}</pre>}
      {sections && <details>
        <summary className="cursor-pointer text-xs text-text-secondary">{t("brain.runDeciderOutput")}</summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-text-secondary">{content}</pre>
      </details>}
    </section>
  );
}
