import { useContext } from "react";
import { LoaderCircle, Trash2, Download } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Meta } from "@/components/ui/Meta";
import { Switch } from "@/components/ui/Switch";
import { SkillActionButton, SkillActivityContext, SkillFailures } from "@/components/SkillControls";
import { useT } from "@/lib/useT";
import { SKILL_TARGETS, targetAvailable, targetEnabled } from "@/lib/skills";
import type { ManagedSkill, SkillRoot, SkillTarget } from "@/types";

export function ManagedSkillCard({ skill, roots, selected, busy, updateAvailable, onSelect, onTarget, onAdopt, onReadme, onUpdate, onExport, onUninstall }: {
  skill: ManagedSkill; roots: SkillRoot[]; selected: boolean; busy: boolean; updateAvailable: boolean;
  onSelect: (selected: boolean) => void; onTarget: (target: SkillTarget, enabled: boolean) => void; onAdopt: (target: SkillTarget) => void;
  onReadme: () => void; onUpdate: () => void; onExport: () => void; onUninstall: () => void;
}) {
  const t = useT();
  const pending = useContext(SkillActivityContext);
  const description = skill.description || t("skills.noDescription");
  const source = skill.source ? [`${skill.source.repo.owner}/${skill.source.repo.name}`, skill.source.path] : [t("skills.local")];
  return <article className="min-w-0 py-3">
    <div className="flex items-start gap-3">
      <input type="checkbox" className="mt-1 shrink-0" aria-label={t("skills.selectSkill", { name: skill.name })} checked={selected} disabled={busy} onChange={(event) => onSelect(event.target.checked)} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h3 className="break-all font-bold">{skill.name}</h3>
          {skill.localModified && <Badge variant="warning">{t("skills.modified")}</Badge>}
          {updateAvailable && <Badge variant="primary">{t("skills.updateAvailable")}</Badge>}
        </div>
        <p className="line-clamp-2 max-w-[46rem] break-words text-xs leading-relaxed" title={description}>{description}</p>
        <Meta items={[...source, skill.directory]} />
      </div>
    </div>
    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 pl-6">
      <div className="flex min-w-0 flex-wrap gap-x-5">
        {SKILL_TARGETS.map((target) => {
          const enabled = targetEnabled(skill.targets, target);
          const external = targetEnabled(skill.externalTargets, target);
          const available = targetAvailable(roots, target);
          // 没装的工具不占位置；启用后才卸载的要留着，否则没有地方能停用。
          if (!available && !enabled) return null;
          const syncing = pending?.id === `target:${skill.id}:${target}`;
          return <div key={target} className="flex min-h-8 items-center gap-2 text-xs" aria-busy={syncing || undefined}>
            <span className="whitespace-nowrap">{t(`skills.target.${target}`)}</span>
            {external && <span className="whitespace-nowrap text-text-secondary" title={t("skills.unmanagedHint")}>{t("skills.external")}</span>}
            {external && enabled && !syncing && <Button size="sm" variant="ghost" disabled={busy || !available} onClick={() => onAdopt(target)} aria-label={`${t("skills.adopt")} ${skill.name} · ${t(`skills.target.${target}`)}`} className="h-6 px-2">{t("skills.adopt")}</Button>}
            {syncing ? <span className="flex w-9 justify-center"><LoaderCircle size={16} aria-hidden className="animate-spin motion-reduce:animate-none" /></span> : <Switch checked={enabled} disabled={busy} aria-label={`${skill.name} · ${t(`skills.target.${target}`)}`} onCheckedChange={(value) => onTarget(target, value)} />}
          </div>;
        })}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {skill.readmeUrl && <Button size="sm" variant="ghost" disabled={busy} onClick={onReadme}>{t("skills.readme")}</Button>}
        <SkillActionButton activity={`export:${skill.id}`} size="sm" variant="ghost" disabled={busy} onClick={onExport} title={t("skills.desktopExportHint")}><Download size={14} aria-hidden />{t("skills.desktopExport")}</SkillActionButton>
        {skill.source && <SkillActionButton activity={`update:${skill.id}`} size="sm" variant="outline" disabled={busy || skill.localModified} onClick={onUpdate}>{t("skills.update")}</SkillActionButton>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onUninstall} aria-label={`${t("skills.uninstall")} ${skill.name}`} title={t("skills.uninstall")} className="px-2 hover:text-danger"><Trash2 size={15} /></Button>
      </div>
    </div>
    {!!Object.keys(skill.syncErrors).length && <div className="mt-2"><SkillFailures failures={Object.entries(skill.syncErrors).map(([key, error]) => ({ key, error }))} /></div>}
  </article>;
}
