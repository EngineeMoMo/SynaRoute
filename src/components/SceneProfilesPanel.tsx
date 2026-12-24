import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Section } from "@/components/ui/Section";
import { api } from "@/lib/bridge";
import { useT } from "@/lib/useT";
import { ROUTING_EFFORTS, routingChoices, sceneMatches, type AffinityMode, type PrivacyMode, type RouteStrategy, type RoutingPolicyView, type RoutingScene, type RoutingSyncResult, type ScenePreview, type SceneRoute } from "@/lib/routingPolicies";
import { RoutingField, RoutingSelect, routingInput } from "./routing/RoutingFields";

export function SceneProfilesPanel({ data, accept, onResult, busy, run }: {
  data: RoutingPolicyView; accept: (view: RoutingPolicyView) => void;
  onResult: (message: string, sync: RoutingSyncResult[]) => void; busy: boolean;
  run: (work: () => Promise<void>) => Promise<void>;
}) {
  const t = useT();
  const [draft, setDraft] = useState<RoutingScene | null>(null);
  const [draftRevision, setDraftRevision] = useState(data.revision);
  const [preview, setPreview] = useState<ScenePreview | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; revision: number } | null>(null);
  // 没有 Key 的客户端排在后面，新建时也不勾：场景对它们没有作用。
  const withKeys = data.categories.filter((row) => row.keys.length > 0);
  const rows = [...withKeys, ...data.categories.filter((row) => row.keys.length === 0)];
  const open = (scene: RoutingScene) => { setDraft(structuredClone(scene)); setDraftRevision(data.revision); };
  const save = async () => {
    if (!draft) return;
    accept(await api.saveRoutingScene(draft, draftRevision));
    setDraft(null);
    onResult(t("routing.scene.saved"), []);
  };
  return <>
    {draft && <Section title={t(draft.id ? "routing.scene.edit" : "routing.scene.new")}>
      <RoutingField label={t("routing.scene.name")}><input className={routingInput} value={draft.name} maxLength={120} disabled={busy} placeholder={t("routing.scene.namePlaceholder")} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></RoutingField>
      <fieldset>
        <legend className="text-xs text-text-secondary">{t("routing.scene.include")}</legend>
        <div className="sr-rows">{rows.map((row) => {
          const route = draft.routes.find((r) => r.categoryId === row.categoryId);
          const patch = (change: Partial<RoutingScene["routes"][number]>) => setDraft({ ...draft, routes: draft.routes.map((r) => r.categoryId === row.categoryId ? { ...r, ...change } : r) });
          return <div key={row.categoryId} className="space-y-3 py-3">
            <label className="flex items-center gap-2.5"><input type="checkbox" checked={!!route} disabled={busy} onChange={(e) => setDraft({ ...draft, routes: e.target.checked ? [...draft.routes, { ...row.current }] : draft.routes.filter((r) => r.categoryId !== row.categoryId) })} /><span className={route && "font-bold"}>{t(`nav.${row.categoryId}`)}</span></label>
            {route && <div className="grid gap-3 sm:grid-cols-2">
              <RoutingField label={t("routing.scene.primary")}><RoutingSelect value={route.primaryKeyId ?? ""} disabled={busy} options={[{ value: "", label: t("routing.scene.keepPrimary") }, ...row.keys.filter((k) => k.enabled).map((k) => ({ value: k.id, label: k.name }))]} onChange={(e) => patch({ primaryKeyId: e.target.value || null })} /></RoutingField>
              <RoutingField label={t("routing.scene.model")}><RoutingSelect value={route.model ?? ""} disabled={busy} options={[{ value: "", label: t("routing.scene.follow") }, ...routingChoices(row)]} onChange={(e) => patch({ model: e.target.value || null })} /></RoutingField>
              {row.categoryId === "codex" && <RoutingField label={t("routing.scene.effort")}><RoutingSelect value={route.effort ?? ""} disabled={busy} options={[{ value: "", label: t("routing.scene.noEffort") }, ...ROUTING_EFFORTS.map((value) => ({ value, label: value }))]} onChange={(e) => patch({ effort: e.target.value || null })} /></RoutingField>}
              <RoutingField label={t("routing.scene.affinity")}><RoutingSelect value={route.affinity ?? ""} disabled={busy} options={[{ value: "", label: t("routing.scene.keepAffinity") }, ...["off", "turn", "session", "cache"].map((value) => ({ value, label: t(`routing.affinity.${value}`) }))]} onChange={(e) => patch({ affinity: (e.target.value || undefined) as AffinityMode | undefined })} /></RoutingField>
              <RoutingField label={t("routing.scene.privacy")}><RoutingSelect value={route.privacyMode ?? ""} disabled={busy} options={[{ value: "", label: t("routing.scene.keepPrivacy") }, ...["off", "warn", "block", "redact"].map((value) => ({ value, label: t(`routing.privacy.${value}`) }))]} onChange={(e) => patch({ privacyMode: (e.target.value || undefined) as PrivacyMode | undefined })} /></RoutingField>
              {row.policy.groups.map((group) => <RoutingField key={group.id} label={t("routing.scene.groupStrategy", { name: group.name || group.id })}><RoutingSelect value={route.groupStrategies?.[group.id] ?? ""} disabled={busy} options={[{ value: "", label: t("routing.scene.keepStrategy") }, ...["smart", "ordered"].map((value) => ({ value, label: t(`routing.intent.${value}`) }))]} onChange={(e) => { const next = { ...(route.groupStrategies ?? {}) }; if (e.target.value) next[group.id] = e.target.value as RouteStrategy; else delete next[group.id]; patch({ groupStrategies: next }); }} /></RoutingField>)}
            </div>}
          </div>;
        })}</div>
      </fieldset>
      {!draft.routes.length && <p className="text-danger">{t("routing.scene.selectOne")}</p>}
      {draftRevision !== data.revision && <InlineAlert tone="warning">{t("routing.changed")}</InlineAlert>}
      <div className="flex gap-2">
        <Button disabled={busy || !draft.name.trim() || !draft.routes.length || draftRevision !== data.revision} onClick={() => void run(save)}>{t("routing.scene.saveOnly")}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setDraft(null)}>{t("common.cancel")}</Button>
      </div>
    </Section>}
    <Section title={t("routing.scene.list")}>
      <p className="max-w-[46rem] text-text-secondary">{t(data.scenes.length ? "routing.scene.hint" : "routing.scene.empty")}</p>
      {data.scenes.length > 0 && <div className="sr-rows">{data.scenes.map((scene) => <article key={scene.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="break-words font-bold">{scene.name}</h3>
          <p className="text-xs text-text-secondary">{t(sceneMatches(scene, data.categories) ? "routing.scene.matches" : "routing.scene.differs")}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" disabled={busy || !!draft} onClick={() => void run(async () => setPreview(await api.previewRoutingScene(scene.id)))}>{t("routing.scene.preview")}</Button>
          <Button size="sm" variant="ghost" disabled={busy || !!draft} onClick={() => open(scene)}>{t("common.edit")}</Button>
          <Button size="sm" variant="ghost" disabled={busy || !!draft} onClick={() => setPendingDelete({ id: scene.id, revision: data.revision })}>{t("common.delete")}</Button>
        </div>
      </article>)}</div>}
      {!draft && <Button size="sm" variant="outline" disabled={busy || data.scenes.length >= 32} onClick={() => open({ id: "", name: "", routes: (withKeys.length ? withKeys : data.categories).map((row) => ({ ...row.current })) })}>{t("routing.scene.new")}</Button>}
    </Section>
    {pendingDelete && <ConfirmDialog title={t("routing.scene.deleteTitle")} description={t("routing.scene.deleteBody")} confirmLabel={t("common.delete")} cancelLabel={t("common.cancel")} busy={busy} onCancel={() => setPendingDelete(null)} onConfirm={() => void run(async () => {
      accept(await api.deleteRoutingScene(pendingDelete.id, pendingDelete.revision));
      setPendingDelete(null);
    })} />}
    {preview && <ConfirmDialog tone="primary" size="lg" title={t("routing.scene.previewTitle", { name: preview.name })} description={<ScenePreviewBody preview={preview} data={data} />} confirmLabel={t("routing.scene.apply")} cancelLabel={t("common.cancel")} busy={busy} onCancel={() => setPreview(null)} onConfirm={() => void run(async () => { const token = preview.token; setPreview(null); const result = await api.applyRoutingScene(token); accept(result.view); onResult(t(result.changed ? "routing.scene.applied" : "routing.scene.noChange") + (result.backupPath ? ` ${t("routing.backup", { path: result.backupPath })}` : ""), result.sync); })} />}
  </>;
}

/** 应用前逐项对照：左边是现在的值，右边是应用后的值，会变的那几项加粗。 */
function ScenePreviewBody({ preview, data }: { preview: ScenePreview; data: RoutingPolicyView }) {
  const t = useT();
  /** 值为 `null` = 场景没有指定这一项，应用后保持原样。 */
  const fields = (route: SceneRoute): { label: string; value: string | null }[] => {
    const row = data.categories.find((r) => r.categoryId === route.categoryId);
    return [
      { label: t("routing.scene.primary"), value: row?.keys.find((k) => k.id === route.primaryKeyId)?.name ?? route.primaryKeyId },
      { label: t("routing.scene.model"), value: row && routingChoices(row).find((choice) => choice.value === route.model)?.label || route.model || t("routing.scene.follow") },
      ...(route.categoryId === "codex" ? [{ label: t("routing.scene.effort"), value: route.effort ?? t("routing.scene.noEffort") }] : []),
      { label: t("routing.scene.affinity"), value: route.affinity ? t(`routing.affinity.${route.affinity}`) : null },
      { label: t("routing.scene.privacy"), value: route.privacyMode ? t(`routing.privacy.${route.privacyMode}`) : null },
      ...Object.entries(route.groupStrategies ?? {}).map(([id, strategy]) => ({ label: t("routing.scene.groupStrategy", { name: row?.policy.groups.find((group) => group.id === id)?.name || id }), value: t(`routing.intent.${strategy}`) })),
    ];
  };
  return <div className="space-y-5">
    <p>{t("routing.scene.previewHint")}</p>
    {preview.changes.map((change) => {
      const before = fields(change.before);
      return <section key={change.after.categoryId} className="space-y-2">
        <h3 className="font-bold text-text-primary">{t(`nav.${change.after.categoryId}`)}</h3>
        <table className="sr-table table-fixed text-text-primary">
          <thead><tr><th className="w-36"><span className="sr-only">{t("routing.scene.setting")}</span></th><th>{t("routing.scene.before")}</th><th>{t("routing.scene.after")}</th></tr></thead>
          <tbody>{fields(change.after).map(({ label, value }) => {
            const now = before.find((field) => field.label === label)?.value ?? null;
            const changed = value !== null && value !== now;
            return <tr key={label}>
              <td className="break-words text-text-secondary">{label}</td>
              <td className="break-words">{now ?? "—"}</td>
              <td className={changed ? "break-words font-bold" : "break-words text-text-secondary"}>{changed ? value : t("routing.scene.unchanged")}</td>
            </tr>;
          })}</tbody>
        </table>
        <p className="text-xs">{change.client.message}</p>
        {change.paths.map((path) => <p key={path} className="break-all text-xs">{path}</p>)}
      </section>;
    })}
  </div>;
}
