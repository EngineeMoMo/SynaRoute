import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, X, Plus, Trash2, Undo2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Section } from "@/components/ui/Section";
import { useT } from "@/lib/useT";
import { groupModelId, reorderRule, type RouteGroup, type RoutingCategoryView } from "@/lib/routingPolicies";
import { RoutingField, RoutingSelect, routingInput } from "./routing/RoutingFields";

export function IntentRoutingPanel({ row, groups, onChange, busy, onError }: {
  row: RoutingCategoryView; groups: RouteGroup[]; onChange: (groups: RouteGroup[]) => void; busy: boolean; onError: (error: unknown) => void;
}) {
  const t = useT();
  const [removed, setRemoved] = useState<{ before: RouteGroup[]; after: RouteGroup[]; name: string } | null>(null);
  const removeGroup = (group: RouteGroup) => {
    const after = groups.filter((item) => item.id !== group.id);
    setRemoved({ before: groups, after, name: group.name || groupModelId(group) });
    onChange(after);
  };
  const removedEntry = row.policy.groups.some((entry) => entry.enabled && !groups.some((group) => group.id === entry.id));
  const [copied, setCopied] = useState<string | null>(null);
  const models = [{ value: "", label: t("routing.intent.choose") }, ...row.models.map((value) => ({ value, label: value }))];
  const patch = (id: string, change: Partial<RouteGroup>) => onChange(groups.map((group) => group.id === id ? { ...group, ...change } : group));
  return <>
    <Section title={t("routing.intent.groups")} className="space-y-3">
      <p className="max-w-[46rem] text-text-secondary">{t("routing.intent.hint")}</p>
      <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("routing.intent.cost")}</p>
      <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("routing.intent.limit")}</p>
      {removedEntry && <InlineAlert tone="warning">{t("routing.intent.removeBody")}</InlineAlert>}
      {!groups.length && <p>{t("routing.intent.empty")}</p>}
      <Button size="sm" variant="outline" disabled={busy || groups.length >= 16} onClick={() => onChange([...groups, { id: crypto.randomUUID(), name: "", enabled: false, defaultModel: "", judge: null, rules: [], strategy: "smart", fallbackModels: [] }])}><Plus size={14} aria-hidden />{t("routing.intent.add")}</Button>
    </Section>
    {groups.map((group) => <Section
      key={group.id}
      title={<span className="break-words">{group.name || t("routing.intent.untitled")}</span>}
      actions={<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={group.enabled} disabled={busy} onChange={(e) => patch(group.id, { enabled: e.target.checked })} />{t("routing.intent.enable")}</label>
        <Button size="sm" variant="ghost" className="-mr-2" disabled={busy} onClick={() => removeGroup(group)}><Trash2 size={14} aria-hidden />{t("routing.intent.removeGroup")}</Button>
      </div>}
    >
      <RoutingField label={t("routing.intent.name")}><input className={routingInput} maxLength={120} value={group.name} disabled={busy} onChange={(e) => patch(group.id, { name: e.target.value })} /></RoutingField>
      <div className="flex items-center gap-3 text-xs">
        <span className="shrink-0 text-text-secondary">{t("routing.intent.entry")}</span>
        <code className="min-w-0 break-all">{groupModelId(group)}</code>
        <IconButton variant="ghost" label={t("routing.intent.copy")} title={t("routing.intent.copy")} icon={<Copy size={14} />} onClick={() => { void navigator.clipboard.writeText(groupModelId(group)).then(() => setCopied(group.id)).catch(onError); }} />
        {copied === group.id && <span role="status" className="shrink-0">{t("routing.intent.copied")}</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <RoutingField label={t("routing.intent.default")}><RoutingSelect value={group.defaultModel} options={models} disabled={busy} onChange={(e) => patch(group.id, { defaultModel: e.target.value })} /></RoutingField>
        <RoutingField label={t("routing.intent.strategy")}><RoutingSelect value={group.strategy ?? "smart"} disabled={busy} options={["smart", "ordered"].map((value) => ({ value, label: t(`routing.intent.${value}`) }))} onChange={(e) => patch(group.id, { strategy: e.target.value as RouteGroup["strategy"] })} /></RoutingField>
        <RoutingField label={t("routing.intent.judgeKey")}><RoutingSelect value={group.judge?.keyId ?? ""} disabled={busy} options={[{ value: "", label: t("routing.intent.choose") }, ...row.keys.filter((k) => k.enabled).map((k) => ({ value: k.id, label: k.name }))]} onChange={(e) => patch(group.id, { judge: e.target.value ? { keyId: e.target.value, model: "" } : null })} /></RoutingField>
        <RoutingField label={t("routing.intent.judgeModel")}><RoutingSelect value={group.judge?.model ?? ""} disabled={busy || !group.judge} options={[{ value: "", label: t("routing.intent.choose") }, ...(row.keys.find((k) => k.id === group.judge?.keyId)?.models ?? []).map((value) => ({ value, label: value }))]} onChange={(e) => { if (group.judge) patch(group.id, { judge: { ...group.judge, model: e.target.value } }); }} /></RoutingField>
      </div>
      <RoutingField label={t("routing.intent.fallbackModels")}><textarea rows={3} className={routingInput} maxLength={2048} disabled={busy} value={(group.fallbackModels ?? []).join("\n")} placeholder={t("routing.intent.fallbackPlaceholder")} onChange={(e) => patch(group.id, { fallbackModels: [...new Set(e.target.value.split(/\r?\n/).map((model) => model.trim()).filter(Boolean))].slice(0, 8) })} /></RoutingField>
      {group.rules.length > 0 && <ol className="sr-rows">{group.rules.map((rule, index) => <li key={rule.id} className="grid gap-3 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,13rem)_auto]">
        <RoutingField label={t("routing.intent.rule", { n: index + 1 })}><textarea rows={2} className={routingInput} placeholder={t("routing.intent.rulePlaceholder")} maxLength={512} disabled={busy} value={rule.intent} onChange={(e) => patch(group.id, { rules: group.rules.map((r) => r.id === rule.id ? { ...r, intent: e.target.value } : r) })} /></RoutingField>
        <RoutingField label={t("routing.intent.target")}><RoutingSelect value={rule.model} options={models} disabled={busy} onChange={(e) => patch(group.id, { rules: group.rules.map((r) => r.id === rule.id ? { ...r, model: e.target.value } : r) })} /></RoutingField>
        <div className="flex items-start md:pt-6">
          <IconButton variant="ghost" disabled={busy || index === 0} label={t("routing.intent.moveUp")} title={t("routing.intent.moveUp")} icon={<ArrowUp size={14} />} onClick={() => patch(group.id, { rules: reorderRule(group.rules, index, -1) })} />
          <IconButton variant="ghost" disabled={busy || index === group.rules.length - 1} label={t("routing.intent.moveDown")} title={t("routing.intent.moveDown")} icon={<ArrowDown size={14} />} onClick={() => patch(group.id, { rules: reorderRule(group.rules, index, 1) })} />
          <IconButton variant="ghost" disabled={busy} label={t("routing.intent.removeRule")} title={t("routing.intent.removeRule")} icon={<X size={15} />} onClick={() => patch(group.id, { rules: group.rules.filter((r) => r.id !== rule.id) })} />
        </div>
      </li>)}</ol>}
      <Button variant="outline" size="sm" disabled={busy || group.rules.length >= 16} onClick={() => patch(group.id, { rules: [...group.rules, { id: crypto.randomUUID(), intent: "", model: "" }] })}><Plus size={14} aria-hidden />{t("routing.intent.addRule")}</Button>
    </Section>)}
    {/* 贴在保存栏上方：删掉的组可能在很上面，撤销要始终够得着。 */}
    {removed?.after === groups && <div role="status" className="sr-dock bottom-20 mb-3 flex-nowrap justify-between">
      <span className="min-w-0 break-words pl-1.5">{t("routing.intent.removed", { name: removed.name })}</span>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => { onChange(removed.before); setRemoved(null); }}><Undo2 size={14} aria-hidden />{t("routing.intent.undo")}</Button>
    </div>}
  </>;
}
