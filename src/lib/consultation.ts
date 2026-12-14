import type { TFunc } from "./i18n";
import type { AggregatePreview, AggregateResult, BrainConfig } from "@/types";

export const consultationTemplates = ["general", "debug", "compare", "review"] as const;
export type ConsultationTemplate = (typeof consultationTemplates)[number];

/** Keep the submitted prompt pinned through plan → preview, even after UI changes. */
export function consultationPrompt(input: string, template: ConsultationTemplate, t: TFunc): string {
  if (template === "general") return input.trim();
  return `${t(`brain.template.${template}.instruction`)}\n\n${t("brain.consultQuestion")}\n${input.trim()}`;
}

export function pinConsultation(config: BrainConfig, request: string, answer: AggregateResult) {
  return { config, request, answer, workDir: answer.workDir ?? "", planStartedMs: answer.planStartedMs ?? 0 };
}

export type Consultation = ReturnType<typeof pinConsultation>;

export function canPreview(session: Consultation, config: BrainConfig, request: string) {
  return session.config === config && session.request === request && session.answer.resultType === "plan"
    && session.answer.source !== "members" && !!session.workDir.trim()
    && Number.isSafeInteger(session.planStartedMs) && session.planStartedMs > 0;
}

export function canWrite(session: Consultation, config: BrainConfig, request: string, preview: AggregatePreview) {
  return canPreview(session, config, request) && preview.workDir === session.workDir
    && preview.changes.some((change) => !change.rejected);
}

export type ReportSection = { title: string; text: string };

/** Presentation only: never repair, discard or reinterpret incomplete model output. */
export function parseConsultationReport(content: string): ReportSection[] | null {
  const sections: ReportSection[] = [];
  let current: ReportSection | undefined;
  let fence: { char: string; length: number } | undefined;
  for (const line of content.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence) fence = { char: marker[1][0], length: marker[1].length };
      else if (marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      if (!current) return null;
      current.text += `${line}\n`;
      continue;
    }
    const heading = !fence && /^##\s+(\S.*?)(?:\s+#+)?\s*$/.exec(line);
    if (heading) {
      const title = heading[1];
      if (sections.some((section) => section.title === title)) return null;
      current = { title, text: "" };
      sections.push(current);
    } else if (current) current.text += `${line}\n`;
    else if (line.trim()) return null;
  }
  if (fence || !sections.length || sections.some((section) => !section.text.trim())) return null;
  return sections.map((section) => ({ ...section, text: section.text.replace(/\n+$/, "") }));
}
