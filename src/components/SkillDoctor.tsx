import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useT } from "@/lib/useT";
import { SKILL_TARGETS } from "@/lib/skills";
import type { SkillDoctorReport } from "@/types";

/** 只读检查的结果。处理建议按问题代码取，跟随界面语言。 */
export function SkillDoctor({ report, busy, onSync }: { report: SkillDoctorReport; busy: boolean; onSync: () => void }) {
  const t = useT();
  const named = (target: string) => SKILL_TARGETS.some((known) => known === target) ? t(`skills.target.${target}`) : target;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-text-muted">{t("skills.doctorHint")}</p>
      {report.issues.some((issue) => issue.code === "outOfSync") && <Button size="sm" variant="outline" disabled={busy} onClick={onSync}>{t("skills.resync")}</Button>}
    </div>
    {!report.issues.length && <InlineAlert tone="success">{t("skills.doctorClean")}</InlineAlert>}
    {report.issues.map((issue, index) => <div key={index} className="space-y-1 rounded-control border border-border p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={issue.severity === "error" ? "danger" : "warning"}>{t(`skills.severity.${issue.severity}`)}</Badge>
        <span className="text-sm font-medium">{t(`skills.issue.${issue.code}`)}</span>
        <span className="break-all text-text-secondary">{[issue.target && named(issue.target), issue.directory].filter(Boolean).join(" · ")}</span>
      </div>
      <p className="leading-relaxed text-text-secondary">{t(`skills.advice.${issue.code}`)}</p>
      {(issue.action || issue.detail) && <p className="break-all text-text-muted">{[issue.action && t(`skills.action.${issue.action}`), issue.detail].filter(Boolean).join(" · ")}</p>}
    </div>)}
    {!!report.sharedNames.length && <section className="space-y-2">
      <h3 className="text-sm font-medium">{t("skills.doctorShared")}</h3>
      <ul className="space-y-1 text-xs text-text-secondary">{report.sharedNames.map((shared) => <li key={shared.name} className="break-all">
        {shared.name} · {shared.targets.map(named).join(", ")} · {t(shared.same === null ? "skills.contentUnknown" : shared.same ? "skills.contentSame" : "skills.contentDifferent")}
      </li>)}</ul>
    </section>}
    <details className="rounded-control border border-border p-3 text-xs">
      <summary className="cursor-pointer text-sm font-medium">{t("skills.doctorEntries", { n: report.entries.length })}</summary>
      <ul className="mt-2 divide-y divide-border">{report.entries.map((entry) => <li key={`${entry.target}:${entry.name}`} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
        <span className="w-24 shrink-0 text-text-muted">{named(entry.target)}</span>
        <span className="min-w-32 flex-1 break-all">{entry.name}</span>
        <span className="text-text-secondary">{t(`skills.entry.${entry.kind}`)} · {t(entry.managed ? "skills.entryManaged" : "skills.entryUnmanaged")}</span>
        {entry.linkTo && <span className="w-full break-all text-text-muted">{entry.linkTo}</span>}
      </li>)}</ul>
    </details>
  </>;
}
