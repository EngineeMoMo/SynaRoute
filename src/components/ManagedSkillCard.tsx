import { useContext } from "react";
import { Download, LoaderCircle, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { SkillActionButton, SkillActivityContext, SkillFailures } from "@/components/SkillControls";
import { useT } from "@/lib/useT";
import type { ManagedSkill, SkillTarget } from "@/types";

export function ManagedSkillCard({ skill, selected, busy, updateAvailable, onSelect, onTarget, onReadme, onUpdate, onExport, onUninstall }: {
  skill: ManagedSkill; selected: boolean; busy: boolean; updateAvailable: boolean;
  onSelect: (selected: boolean) => void; onTarget: (target: SkillTarget, enabled: boolean) => void;
  onReadme: () => void; onUpdate: () => void; onExport: () => void; onUninstall: () => void;
}) {
  const t = useT();
  const pending = useContext(SkillActivityContext);
  const description = skill.description || t("skills.noDescription");
  const source = skill.source ? `${skill.source.repo.owner}/${skill.source.repo.name} · ${skill.source.path || "/"}` : t("skills.local");
  return <article className={`min-w-0 rounded-control border p-3 ${selected ? "border-primary/40 bg-primary/5" : "border-border"}`}>
    <div className="flex items-start gap-3">
      <input type="checkbox" className="mt-1 shrink-0" aria-label={t("skills.selectSkill", { name: skill.name })} checked={selected} disabled={busy} onChange={(event) => onSelect(event.target.checked)} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="break-all text-sm font-semibold">{skill.name}</h3>
          {skill.localModified && <Badge variant="warning">{t("skills.modified")}</Badge>}
          {updateAvailable && <Badge variant="primary">{t("skills.updateAvailable")}</Badge>}
        </div>
        <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-text-secondary" title={description}>{description}</p>
        <p className="mt-1 truncate text-xs text-text-muted" title={`${source} · ${skill.directory}`}>{source} · {skill.directory}</p>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
      <div className="flex min-w-0 flex-wrap gap-2">
        {(["claude-cli", "codex"] as const).map((target) => {
          const enabled = target === "codex" ? skill.targets.codex : skill.targets.claudeCli;
          const external = target === "codex" ? skill.externalTargets.codex : skill.externalTargets.claudeCli;
          const syncing = pending?.id === `target:${skill.id}:${target}`;
          return <div key={target} className="flex min-h-8 items-center gap-2 rounded-control bg-surface-hover/60 px-2.5 py-1 text-xs" aria-busy={syncing || undefined}>
            <span className="whitespace-nowrap font-medium">{t(`skills.target.${target}`)}</span>
            {external && <span className="whitespace-nowrap text-text-muted" title={t("skills.unmanagedHint")}>{t("skills.external")}</span>}
            {syncing ? <span className="flex w-9 justify-center"><LoaderCircle size={16} aria-hidden className="animate-spin motion-reduce:animate-none" /></span> : <Switch checked={enabled} disabled={busy} aria-label={`${skill.name} · ${t(`skills.target.${target}`)}`} onCheckedChange={(value) => onTarget(target, value)} />}
          </div>;
        })}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {skill.readmeUrl && <Button size="sm" variant="ghost" disabled={busy} onClick={onReadme}>{t("skills.readme")}</Button>}
        <SkillActionButton activity={`export:${skill.id}`} size="sm" variant="ghost" disabled={busy} onClick={onExport} title={t("skills.desktopExportHint")}><Download size={14} />{t("skills.desktopExport")}</SkillActionButton>
        {skill.source && <SkillActionButton activity={`update:${skill.id}`} size="sm" variant="outline" disabled={busy || skill.localModified} onClick={onUpdate}>{t("skills.update")}</SkillActionButton>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onUninstall} aria-label={`${t("skills.uninstall")} ${skill.name}`} title={t("skills.uninstall")} className="px-2 text-text-muted hover:text-danger"><Trash2 size={14} /></Button>
      </div>
    </div>
    {!!Object.keys(skill.syncErrors).length && <div className="mt-3"><SkillFailures failures={Object.entries(skill.syncErrors).map(([key, error]) => ({ key, error }))} /></div>}
  </article>;
}
