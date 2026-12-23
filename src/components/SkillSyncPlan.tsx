import { InlineAlert } from "@/components/ui/InlineAlert";
import { Button } from "@/components/ui/Button";
import { SkillActionButton } from "@/components/SkillControls";
import { isSkillConflict } from "@/lib/skills";
import { useT } from "@/lib/useT";
import type { SkillStorageSettings, SkillSyncPreview } from "@/types";

/**
 * 同步前让用户看到会改什么。
 *
 * `settings` 有值时是在换存储位置或同步方式：后端要么全部成功要么全部回滚，所以有冲突就不让执行。
 * 没有值时是普通同步：每一项单独提交，冲突的跳过，其余照常。
 */
export function SkillSyncPlan({ plan, settings, busy, onApply, onBack }: {
  plan: SkillSyncPreview; settings: SkillStorageSettings | null; busy: boolean; onApply: () => void; onBack: () => void;
}) {
  const t = useT();
  const conflicts = plan.items.filter((item) => isSkillConflict(item.action)).length;
  const changes = plan.items.length - conflicts;
  return <>
    <p className="text-xs text-text-muted">{t("skills.previewHint")}</p>
    {settings && plan.movesLibrary && <InlineAlert tone="info">{t("skills.previewMoves", { place: t(`skills.storage.${settings.location}`) })}</InlineAlert>}
    {plan.skippedTargets.map((root) => <InlineAlert key={root.target} tone="warning">
      {t(root.reason ? "skills.targetBlocked" : "skills.targetMissing", { name: t(`skills.target.${root.target}`), reason: root.reason ?? "" })}
    </InlineAlert>)}
    {conflicts > 0 && <InlineAlert tone="warning">{t(settings ? "skills.previewConflictsBlock" : "skills.previewConflictsSkip", { n: conflicts })}</InlineAlert>}
    {!plan.items.length && <p className="text-sm text-text-secondary">{t("skills.previewEmpty")}</p>}
    {!!plan.items.length && <ul className="divide-y divide-border rounded-control border border-border text-xs">
      {plan.items.map((item) => <li key={`${item.target}:${item.directory}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2">
        <span className="w-24 shrink-0 text-text-muted">{t(`skills.target.${item.target}`)}</span>
        <span className="min-w-32 flex-1 break-all font-medium">{item.directory}</span>
        <span className={isSkillConflict(item.action) ? "text-warning" : "text-text-secondary"}>{t(`skills.action.${item.action}`)}</span>
        {item.detail && <span className="w-full break-all text-text-muted">{item.detail}</span>}
      </li>)}
    </ul>}
    <div className="flex flex-wrap gap-2">
      <SkillActionButton activity="apply-sync" disabled={busy || (settings ? conflicts > 0 : changes === 0)} onClick={onApply}>{t(settings ? "skills.saveSettings" : "skills.previewApply")}</SkillActionButton>
      <Button variant="outline" disabled={busy} onClick={onBack}>{t("skills.previewBack")}</Button>
    </div>
  </>;
}
