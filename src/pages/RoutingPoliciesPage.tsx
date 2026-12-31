import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PopoverPanel, usePopover } from "@/components/ui/Popover";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { Section } from "@/components/ui/Section";
import { Tabs, tabPanelProps } from "@/components/ui/Tabs";
import { SceneProfilesPanel } from "@/components/SceneProfilesPanel";
import { SessionAffinityPanel } from "@/components/SessionAffinityPanel";
import { lazy, Suspense } from "react";
const DispatchPanel = lazy(() => import("@/components/routing/DispatchPanel").then(module => ({ default: module.DispatchPanel })));
import { IntentRoutingPanel } from "@/components/IntentRoutingPanel";
import { SensitiveContentPanel } from "@/components/SensitiveContentPanel";
import { RoutingSyncResults } from "@/components/routing/RoutingFields";
import { useRoutingPolicies } from "@/lib/useRoutingPolicies";
import { useT } from "@/lib/useT";
import { api } from "@/lib/bridge";
import { activityKey, parseSensitiveTerms, policyImpact, samePolicy, type CategoryPolicy, type RoutingSyncResult } from "@/lib/routingPolicies";
import type { CategoryType } from "@/types";

export function RoutingPoliciesPage() {
  const t = useT();
  const { data, failed, loading, refresh, accept } = useRoutingPolicies();
  const [tab, setTab] = useState("scenes");
  const [category, setCategory] = useState<CategoryType>("claude-cli");
  const [draft, setDraft] = useState<{ policy: CategoryPolicy; revision: number } | null>(null);
  const [terms, setTerms] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [sync, setSync] = useState<RoutingSyncResult[]>([]);
  const [confirm, setConfirm] = useState<"save" | "sync" | "discard" | null>(null);
  const [nextCategory, setNextCategory] = useState<CategoryType | null>(null);
  const others = usePopover();
  const row = data?.categories.find((row) => row.categoryId === category);
  // 没有 Key 的客户端，策略设了也没有作用对象：平铺有 Key 的，其余收进菜单。
  const listed = data?.categories.filter((item) => item.keys.length > 0 || item.categoryId === category) ?? [];
  const unlisted = data?.categories.filter((item) => !listed.includes(item)) ?? [];
  const policy = draft?.policy ?? row?.policy;
  const dirty = !!row && ((!!draft && !samePolicy(draft.policy, row.policy)) || terms !== null);
  const stale = !!draft && !!data && draft.revision !== data.revision;
  const impact = row && policy && policyImpact(row.policy, policy, terms);
  const notices = [
    impact?.sync && t("routing.saveSync"),
    impact?.privacy && policy && t("routing.savePrivacy", { mode: t(`routing.privacy.${policy.privacy.mode}`) }),
    impact?.terms && t("routing.saveTerms", { n: parseSensitiveTerms(terms ?? "").length }),
  ].filter(Boolean);
  const onError = (error: unknown) => setError(String(error));
  const run = async (work: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(""); setNote("");
    try { await work(); } catch (error) { onError(error); } finally { inFlight.current = false; setBusy(false); }
  };
  const result = (message: string, results: RoutingSyncResult[]) => { setNote(message); setSync(results); };
  const change = (policy: CategoryPolicy) => { if (data) setDraft({ policy, revision: draft?.revision ?? data.revision }); };
  const savePolicy = async () => {
    if (!policy || !data || stale || failed || !dirty) return;
    const saved = await api.saveRoutingPolicy(category, policy, terms === null ? null : parseSensitiveTerms(terms), draft?.revision ?? data.revision);
    accept(saved.view);
    setDraft(null);
    setTerms(null);
    setConfirm(null);
    result(t("routing.saved"), saved.sync);
  };
  const discard = () => { setDraft(null); setTerms(null); setError(""); if (nextCategory) { setCategory(nextCategory); setSync([]); setNote(""); } setNextCategory(null); setConfirm(null); void refresh(); };
  const selectCategory = (next: CategoryType) => {
    if (next === category) return;
    if (dirty) { setNextCategory(next); setConfirm("discard"); return; }
    setCategory(next); setDraft(null); setTerms(null); setSync([]); setNote(""); setError("");
  };
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // 底部的保存栏会盖住内容：滚动时留出它的高度，Tab 走到的控件才不会藏在它下面。
  return <div className="sr-scroll h-full scroll-pb-20" data-testid="routing-policies">
    <PageHeader
      title={t("nav.policies")}
      description={t("routing.description")}
      actions={<RefreshButton onRefresh={refresh} disabled={loading || busy} idleLabel={t("common.refresh")} busyLabel={t("usage.refreshing")} />}
      tabs={<Tabs id="routing" label={t("nav.policies")} value={tab} disabled={busy} onChange={setTab} items={["scenes", "affinity", "dispatch", "intent", "privacy"].map((value) => ({ value, label: t(`routing.${value}`) }))} />}
    />
    <div className="sr-page-body pb-3.5">
      {(failed || error || note || sync.length > 0) && <div className="space-y-3 pb-3">
        {failed && <InlineAlert tone="warning" role="alert">{t(data ? "routing.stale" : "routing.loadFailed")}</InlineAlert>}
        {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
        {note && <InlineAlert tone="success" role="status">{note}</InlineAlert>}
        <RoutingSyncResults results={sync} />
      </div>}
      {!data && !failed && <p role="status" className="text-text-secondary">{t("common.loading")}</p>}
      {data && <>
        <div hidden={tab !== "scenes"} {...(tab === "scenes" && tabPanelProps("routing", tab))} className="pb-4"><SceneProfilesPanel data={data} accept={accept} onResult={result} busy={busy || dirty} run={run} /></div>
        <div hidden={tab === "scenes"} {...(tab !== "scenes" && tabPanelProps("routing", tab))}>
          <div role="group" className="sr-chips pb-5" aria-label={t("routing.category")}>
            {listed.map((item) => <button type="button" key={item.categoryId} aria-pressed={category === item.categoryId} disabled={busy} data-label={t(`nav.${item.categoryId}`)} className="sr-tab" onClick={() => selectCategory(item.categoryId)}>{t(`nav.${item.categoryId}`)}</button>)}
            {unlisted.length > 0 && <div className="relative">
              <button ref={others.trigger} type="button" disabled={busy} aria-haspopup="menu" aria-expanded={others.open} onClick={others.toggle} className="sr-tab"><span className="flex items-center gap-1">{t("routing.otherClients")}<ChevronDown size={14} aria-hidden /></span></button>
              {others.open && <PopoverPanel popover={others} role="menu" label={t("routing.otherClients")} className="left-0 min-w-44 py-1">
                {unlisted.map((item) => <button key={item.categoryId} type="button" role="menuitem" onClick={() => { others.close(); selectCategory(item.categoryId); }} className="block w-full px-3 py-1.5 text-left text-xs hover:bg-surface-hover focus:bg-surface-hover focus:outline-none">{t(`nav.${item.categoryId}`)}</button>)}
              </PopoverPanel>}
            </div>}
          </div>
          <div className="space-y-3 empty:hidden [&:not(:empty)]:pb-3">
            {stale && <InlineAlert tone="warning">{t("routing.changed")}</InlineAlert>}
            {data.vaultLocked && <InlineAlert tone="warning">{t("routing.locked")}</InlineAlert>}
            {row && !row.keys.length && <InlineAlert>{t("routing.noKeys")}</InlineAlert>}
            {row?.issues.map((issue) => <InlineAlert key={issue} tone="warning">{issue}</InlineAlert>)}
          </div>
          <div className="space-y-7">
          {row && policy && <>
            {tab === "dispatch" && <Suspense fallback="…"><DispatchPanel key={category} policy={policy} row={row} busy={busy} change={change} /></Suspense>}
            <div hidden={tab !== "affinity"}><SessionAffinityPanel value={policy.affinity} onChange={(affinity) => change({ ...policy, affinity })} busy={busy} onClear={() => run(async () => { await api.clearRoutingSessions(category); setNote(t("routing.affinity.cleared")); void refresh(); })} /></div>
            <div hidden={tab !== "intent"}><IntentRoutingPanel key={category} row={row} groups={policy.groups} onChange={(groups) => change({ ...policy, groups })} busy={busy} onError={onError} /></div>
            <div hidden={tab !== "privacy"}><SensitiveContentPanel key={category} category={category} value={policy.privacy} onChange={(privacy) => change({ ...policy, privacy })} terms={terms} onTermsChange={(next) => { change(policy); setTerms(next); }} locked={data.vaultLocked} busy={busy} onError={onError} /></div>
          </>}
          {tab === "intent" && <Section title={t("routing.syncTitle")}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="min-w-0 max-w-[46rem] flex-1 basis-64 text-xs leading-relaxed text-text-secondary">{t("routing.syncNote")}</p>
              <Button variant="outline" size="sm" disabled={busy || dirty} onClick={() => setConfirm("sync")}>{t("routing.sync")}</Button>
            </div>
          </Section>}
          <Section title={t("routing.activity")}>
            {row?.activity ? <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5">
              {[
                ...(["identity", "selection", "privacy"] as const).map((kind) => [t(`routing.activity.${kind}`), t(activityKey(kind, row.activity![kind]))]),
                [t("routing.activity.model"), row.activity.selectedModel ?? "—"],
                [t("routing.activity.key"), row.keys.find((k) => k.id === row.activity?.keptKey)?.name ?? row.activity.keptKey ?? "—"],
                ...Object.entries(row.activity.findings).map(([kind, count]) => [t(`routing.finding.${["api_key", "token", "private_key"].includes(kind) ? "credential" : kind}`), String(count)]),
              ].map(([label, value], index) => <div key={index} className="contents"><dt className="text-text-secondary">{label}</dt><dd className="min-w-0 break-words [overflow-wrap:anywhere]">{value}</dd></div>)}
            </dl> : <p className="text-text-secondary">{t("routing.activity.empty")}</p>}
          </Section>
          </div>
          {(dirty || stale) && <div className="sr-dock">
            <Button disabled={busy || failed || !dirty || stale} onClick={() => notices.length ? setConfirm("save") : void run(savePolicy)}>{t("routing.save")}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => dirty ? setConfirm("discard") : discard()}>{t("routing.discard")}</Button>
            <span role="status" className="text-xs text-text-secondary">{t("routing.dirty")}</span>
          </div>}
        </div>
      </>}
    </div>
    {confirm && <ConfirmDialog
      tone={confirm === "discard" ? "danger" : "primary"}
      title={t(`routing.${confirm}Confirm`)}
      description={confirm === "save" ? notices.map((notice, index) => <span key={index} className="block">{notice}</span>) : t(confirm === "discard" ? "routing.discardBody" : "routing.syncConfirmBody")}
      confirmLabel={t(confirm === "save" ? "routing.save" : "common.confirm")} cancelLabel={t("common.cancel")} busy={busy}
      onCancel={() => { setConfirm(null); setNextCategory(null); }}
      onConfirm={() => {
        if (confirm === "discard") discard();
        else if (confirm === "save") void run(savePolicy);
        else void run(async () => { setSync(await api.syncRoutingClients([category])); setConfirm(null); });
      }}
    />}
  </div>;
}
