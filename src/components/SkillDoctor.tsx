import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Meta } from "@/components/ui/Meta";
import { useT } from "@/lib/useT";
import { SKILL_TARGETS } from "@/lib/skills";
import type { SkillDoctorReport } from "@/types";

/** 只读检查的结果。处理建议按问题代码取，跟随界面语言。 */
export function SkillDoctor({ report, busy, onSync }: { report: SkillDoctorReport; busy: boolean; onSync: () => void }) {
  const t = useT();
  const named = (target: string) => SKILL_TARGETS.some((known) => known === target) ? t(`skills.target.${target}`) : target;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 flex-1 basis-64 text-xs leading-relaxed text-text-secondary">{t("skills.doctorHint")}</p>
      {report.issues.some((issue) => issue.code === "outOfSync") && <Button size="sm" variant="outline" disabled={busy} onClick={onSync}>{t("skills.resync")}</Button>}
    </div>
    {!report.issues.length && <InlineAlert tone="success">{t("skills.doctorClean")}</InlineAlert>}
    {!!report.issues.length && <div className="sr-rows">{report.issues.map((issue, index) => <div key={index} className="py-3 text-xs first:pt-0">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <Badge variant={issue.severity === "error" ? "danger" : "warning"}>{t(`skills.severity.${issue.severity}`)}</Badge>
        <span className="text-sm">{t(`skills.issue.${issue.code}`)}</span>
        <Meta items={[issue.target && named(issue.target), issue.directory]} />
      </div>
      <p className="max-w-[46rem] leading-relaxed text-text-secondary">{t(`skills.advice.${issue.code}`)}</p>
      <Meta items={[issue.action && t(`skills.action.${issue.action}`), issue.detail]} />
    </div>)}</div>}
    {!!report.sharedNames.length && <section className="space-y-2">
      <h3 className="font-bold">{t("skills.doctorShared")}</h3>
      <ul className="space-y-1">{report.sharedNames.map((shared) => <li key={shared.name}>
        <Meta items={[<span className="text-text-primary">{shared.name}</span>, shared.targets.map(named).join(t("common.listSep")), t(shared.same === null ? "skills.contentUnknown" : shared.same ? "skills.contentSame" : "skills.contentDifferent")]} />
      </li>)}</ul>
    </section>}
    <details className="text-xs">
      <summary className="cursor-pointer text-sm">{t("skills.doctorEntries", { n: report.entries.length })}</summary>
      <ul className="mt-2 divide-y divide-border">{report.entries.map((entry) => <li key={`${entry.target}:${entry.name}`} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
        <span className="w-24 shrink-0 text-text-secondary">{named(entry.target)}</span>
        <span className="min-w-32 flex-1 break-all">{entry.name}</span>
        <Meta items={[t(`skills.entry.${entry.kind}`), t(entry.managed ? "skills.entryManaged" : "skills.entryUnmanaged")]} />
        {entry.linkTo && <span className="w-full break-all text-text-secondary">{entry.linkTo}</span>}
      </li>)}</ul>
    </details>
  </>;
}
