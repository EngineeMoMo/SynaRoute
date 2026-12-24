import { useState } from "react";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";
import { Check, Copy } from "lucide-react";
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
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h3 className="font-bold">{t("brain.runPlanTitle")}</h3>
          {source && <Badge variant={source === "members" ? "warning" : "neutral"}>
            {t(`brain.source.${source}`, { n: memberCount ?? 0 })}
          </Badge>}
        </div>
        <Button size="sm" variant="outline" onClick={() => void copy()}>
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}{t(copied ? "brain.reportCopied" : "brain.reportCopy")}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-danger">{t("brain.reportCopyFailed")}</p>}
      {sections ? (
        <div className="sr-rows">
          {sections.map((section) => (
            <section key={section.title} className="py-4 first:pt-0">
              <h4 className="mb-1.5 break-words font-bold">{section.title}</h4>
              <div className="whitespace-pre-wrap break-words leading-relaxed text-text-secondary">{section.text}</div>
            </section>
          ))}
        </div>
      ) : <pre className="sr-code max-h-96 overflow-auto whitespace-pre-wrap break-words font-sans leading-relaxed">{content}</pre>}
      {sections && <details>
        <summary className="cursor-pointer text-xs text-text-secondary">{t("brain.runDeciderOutput")}</summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-text-secondary">{content}</pre>
      </details>}
    </section>
  );
}
