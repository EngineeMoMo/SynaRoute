import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Trash2, RefreshCw, FolderGit2, ArchiveRestore, Stethoscope, Settings2, FolderOpen, Download } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { lazy, Suspense } from "react";
const AgentLibrary = lazy(() => import("@/components/AgentLibrary").then(module => ({ default: module.AgentLibrary })));
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Meta } from "@/components/ui/Meta";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs, tabPanelProps } from "@/components/ui/Tabs";
import { SkillActionButton, SkillActivity, SkillActivityContext, SkillDialog, SkillFailures, SkillTargetsPicker, SkillSwitch as Switch } from "@/components/SkillControls";
import { ManagedSkillCard } from "@/components/ManagedSkillCard";
import { SkillDoctor } from "@/components/SkillDoctor";
import { SkillSyncPlan } from "@/components/SkillSyncPlan";
import { api } from "@/lib/bridge";
import { openExternalUrl } from "@/lib/openExternal";
import { filterDiscoverableSkills, filterSkills, installationState, noTargets, remainingSelection, SKILL_TARGETS, skillRepoKey, targetAvailable, targetEnabled } from "@/lib/skills";
import { withShortcut } from "@/lib/shortcuts";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import type { SkillBackupList, SkillBatchResult, SkillCatalog, SkillDiscoveryResult, SkillDoctorReport, SkillFailure, SkillRepo, SkillStorageSettings, SkillSyncPreview, SkillTarget, SkillTargets, SkillUpdateInfo } from "@/types";

const newRepo = (): SkillRepo => ({ host: "github.com", owner: "", name: "", branch: "", enabled: true });

export function SkillsPage() {
  const t = useT();
  const showToast = useStore((state) => state.showToast);
  const clearToast = useStore((state) => state.clearToast);
  const [catalog, setCatalog] = useState<SkillCatalog | null>(null);
  const [repos, setRepos] = useState<SkillRepo[]>([]);
  const [tab, setTab] = useState<"installed" | "discover" | "library">("installed");
  const [modal, setModal] = useState<"repos" | "backups" | "settings" | "unmanaged" | "desktop" | "preview" | "doctor" | null>(null);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "local" | "remote">("all");
  const [updatesOnly, setUpdatesOnly] = useState(false);
  const [updates, setUpdates] = useState<SkillUpdateInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [batchTarget, setBatchTarget] = useState<SkillTarget>("claude-cli");
  const [targets, setTargets] = useState<SkillTargets>(noTargets);
  const [adoptOnImport, setAdoptOnImport] = useState(false);
  /** settings 有值表示要换存储位置或同步方式，否则是按当前设置同步 */
  const [plan, setPlan] = useState<{ preview: SkillSyncPreview; settings: SkillStorageSettings | null } | null>(null);
  const [doctor, setDoctor] = useState<SkillDoctorReport | null>(null);
  const [discoverySource, setDiscoverySource] = useState<"repos" | "search">("repos");
  const [discovery, setDiscovery] = useState<SkillDiscoveryResult | null>(null);
  const [discoveryQuery, setDiscoveryQuery] = useState("");
  const [repoFilter, setRepoFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [backups, setBackups] = useState<SkillBackupList>({ backups: [], failures: [] });
  const [repoDraft, setRepoDraft] = useState<SkillRepo>(newRepo);
  const [editingRepo, setEditingRepo] = useState<string | null>(null);
  const [settings, setSettings] = useState<SkillStorageSettings>({ location: "app", syncMethod: "auto" });
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState<SkillFailure[]>([]);
  const [report, setReport] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<{ id: string; message: string } | null>(null);
  const busyRef = useRef(false);
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; tone?: "danger" | "primary"; action: () => Promise<void> } | null>(null);

  useEffect(() => {
    let active = true;
    busyRef.current = true;
    setBusy(true);
    setActivity({ id: "load", message: t("skills.loading") });
    void Promise.all([api.getSkillCatalog(), api.getSkillRepos()]).then(([next, sources]) => {
      if (active) { setCatalog(next); setSettings(next.settings); setRepos(sources); }
    }).catch((cause) => { if (active) setError(String(cause)); }).finally(() => {
      if (active) { setBusy(false); setActivity(null); busyRef.current = false; }
    });
    return () => { active = false; };
  }, []);

  async function run(action: () => Promise<void>, toast = false, id = "working", message = t("skills.loading")) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null); setFailures([]); setReport(null);
    clearToast();
    setActivity({ id, message });
    try { await action(); if (toast) showToast("success", t("skills.done")); }
    catch (cause) { setError(String(cause)); showToast("error", String(cause)); }
    finally { busyRef.current = false; setBusy(false); setActivity(null); }
  }

  async function refresh() {
    const [next, sources] = await Promise.all([api.getSkillCatalog(), api.getSkillRepos()]);
    setCatalog(next); setRepos(sources); setSettings(next.settings);
    setSelected((selected) => selected.filter((id) => next.skills.some((skill) => skill.id === id)));
  }

  async function batchResult(result: SkillBatchResult) {
    setFailures(result.failures);
    const summary = t("skills.batchResult", { done: result.completed.length, skipped: result.skipped.length, failed: result.failures.length });
    setReport(summary + (result.skipped.length ? ` · ${t("skills.skipped", { names: result.skipped.join(", ") })}` : ""));
    showToast(result.failures.length ? "error" : "success", summary);
    setSelected((previous) => remainingSelection(previous, result));
    await refresh();
  }

  async function updateSkills(ids: string[] | null) {
    const result = await api.updateSkills(ids);
    await batchResult(result);
    setUpdates((previous) => previous.filter((update) => !result.completed.includes(update.id) && !result.skipped.includes(update.id)));
  }

  function confirmUninstall(ids: string[]) {
    setConfirm({ title: t("skills.uninstallTitle"), description: t("skills.uninstallBody", { name: catalog?.skills.filter((skill) => ids.includes(skill.id)).map((skill) => skill.name).join(", ") ?? "" }),
      label: t("skills.uninstall"), action: async () => { await batchResult(await api.batchSkills(ids, "uninstall")); } });
  }

  function confirmAdopt(ids: string[], target: SkillTarget) {
    const names = catalog?.skills.filter((skill) => ids.includes(skill.id)).map((skill) => skill.name).join(", ") ?? "";
    setConfirm({ title: t("skills.adoptTitle"), description: t("skills.adoptBody", { name: `${names} · ${t(`skills.target.${target}`)}` }),
      label: t("skills.adopt"), tone: "primary", action: async () => {
        if (ids.length === 1) { setCatalog(await api.adoptSkillTarget(ids[0], target)); showToast("success", t("skills.done")); }
        else await batchResult(await api.batchSkills(ids, "adopt", target));
      } });
  }

  async function previewSync(next: SkillStorageSettings | null) {
    setPlan({ preview: await api.previewSkillSync(next), settings: next });
    setModal("preview");
  }

  async function applySync() {
    if (!plan) return;
    if (plan.settings) {
      const next = await api.saveSkillStorageSettings(plan.settings, plan.preview.token);
      setCatalog(next); setSettings(next.settings); showToast("success", t("skills.done"));
    } else {
      await batchResult(await api.resyncSkillsToApps(plan.preview.token));
    }
    setPlan(null); setModal(null);
  }

  async function importAll(paths: string[]) {
    await batchResult(await api.importSkills(paths, targets, adoptOnImport));
  }

  async function exportSkill(id: string) {
    const path = await api.exportSkillZip(id);
    if (path) { setReport(t("skills.exported", { path })); showToast("success", t("skills.exported", { path })); }
  }

  async function findSkills(nextOffset = 0, force = true) {
    const result = discoverySource === "repos" ? await api.discoverAvailableSkills(force, repoFilter || null) : await api.searchSkillsSh(discoveryQuery, 20, nextOffset);
    setDiscovery(result); setOffset(nextOffset); setFailures(result.failures);
  }

  const filtered = useMemo(() => filterSkills(catalog?.skills ?? [], query, sourceFilter, updatesOnly, updates), [catalog, query, sourceFilter, updatesOnly, updates]);
  const availableUpdates = new Set(updates.filter((update) => update.available).map((update) => update.id));
  const discovered = discoverySource === "repos" ? filterDiscoverableSkills(discovery?.skills ?? [], discoveryQuery) : discovery?.skills ?? [];
  const roots = catalog?.roots ?? [];
  const adoptable = selected.filter((id) => catalog?.skills.some((skill) => skill.id === id && targetEnabled(skill.targets, batchTarget) && targetEnabled(skill.externalTargets, batchTarget)));
  const feedback = <>{error && <InlineAlert tone="danger">{error}</InlineAlert>}<SkillFailures failures={failures} />{report && <InlineAlert tone="info">{report}</InlineAlert>}</>;

  return <SkillActivityContext.Provider value={activity}><div className="sr-scroll h-full">
    <PageHeader title={t("skills.title")} description={t("skills.subtitle")} actions={<>
      <SkillActionButton activity="refresh" variant="outline" size="sm" disabled={busy} onClick={() => void run(refresh, false, "refresh")}><RefreshCw size={14} aria-hidden />{t("common.refresh")}</SkillActionButton>
      <SkillActionButton activity="import" variant="outline" size="sm" disabled={busy} onClick={() => void run(async () => { const path = await api.pickDirectory(); if (path) setCatalog(await api.importSkill(path, targets)); }, false, "import", t("skills.importing"))}><FolderOpen size={14} aria-hidden />{t("skills.import")}</SkillActionButton>
      <SkillActionButton activity="zip" size="sm" disabled={busy} onClick={() => void run(async () => { const path = await api.pickSkillZip(); if (path) await batchResult(await api.installSkillZip(path, targets)); }, false, "zip", t("skills.installing"))}><Download size={14} aria-hidden />{t("skills.zip")}</SkillActionButton>
    </>} tabs={<div className="flex flex-wrap items-end justify-between gap-x-4">
        <Tabs id="skills" label={t("skills.title")} value={tab} disabled={busy} items={(["installed", "discover", "library"] as const).map((value) => ({ value, label: t(`skills.${value}`) }))}
          onChange={(value) => { setTab(value); setFailures([]); setReport(null); setError(null); if (value === "discover" && discoverySource === "repos" && !discovery) void run(() => findSkills(0, false), false, "search", t("skills.searching")); }} />
        <div className="flex flex-wrap pb-1">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setModal("repos"); setError(null); setFailures([]); }}><FolderGit2 size={14} aria-hidden />{t("skills.repos")}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { setBackups(await api.getSkillBackups()); setModal("backups"); })}><ArchiveRestore size={14} aria-hidden />{t("skills.backups")}</Button>
          <SkillActionButton activity="doctor" size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { setDoctor(await api.diagnoseSkills()); setModal("doctor"); }, false, "doctor", t("skills.checkingFolders"))}><Stethoscope size={14} aria-hidden />{t("skills.doctor")}</SkillActionButton>
          <Button size="sm" variant="ghost" disabled={busy || !catalog} onClick={() => { setSettings(catalog!.settings); setModal("settings"); setError(null); setFailures([]); }}><Settings2 size={14} aria-hidden />{t("skills.settings")}</Button>
        </div>
      </div>} />
    <div className="sr-page-body space-y-3">
      {!modal && <SkillActivity />}
      {feedback}
      {tab === "library" && <div {...tabPanelProps("skills", tab)}><Suspense fallback={t("skills.loading")}><AgentLibrary skills={catalog?.skills ?? []} /></Suspense></div>}
      {tab !== "library" && <>
      {catalog?.warnings.map((warning) => <InlineAlert key={warning} tone="warning">{warning}</InlineAlert>)}
      <div className="sr-group space-y-1 px-4 py-3.5">
      <div className="flex flex-wrap items-start gap-x-2 gap-y-3">
        <div className="min-w-0 flex-1 basis-80"><SkillTargetsPicker value={targets} onChange={setTargets} disabled={busy} roots={roots} /></div>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => setModal("desktop")}>{t("skills.desktop")}</Button>
        {tab === "installed" && !!catalog?.unmanaged.length && <Button variant="outline" size="sm" disabled={busy} onClick={() => { setModal("unmanaged"); setError(null); setFailures([]); }}>{t("skills.unmanagedTitle", { n: catalog.unmanaged.length })}</Button>}
      </div>
      <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("skills.designNote")}</p>
      </div>
      {catalog?.settings.location === "agents" && <InlineAlert tone="warning">{t("skills.sharedWarning")}</InlineAlert>}
      <div {...tabPanelProps("skills", tab)} className="sr-section space-y-3">{tab === "installed" ? <><div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="sr-section__title">{t("skills.installedTitle")} <span className="font-normal tabular-nums text-text-secondary">{catalog?.skills.length ?? 0}</span></h2>
          <div className="flex flex-wrap gap-2">
            <SkillActionButton activity="check" size="sm" variant="outline" disabled={busy || !catalog?.skills.some((skill) => skill.source)} onClick={() => void run(async () => { const result = await api.checkSkillUpdates(); setUpdates(result.updates); setFailures(result.failures); if (!result.failures.length && !result.updates.some((update) => update.available)) setReport(t("skills.upToDate")); }, false, "check", t("skills.checking"))}>{t("skills.checkUpdates")}</SkillActionButton>
            <SkillActionButton activity="update-all" size="sm" variant="outline" disabled={busy || !catalog?.skills.some((skill) => skill.source)} onClick={() => void run(() => updateSkills(null), false, "update-all", t("skills.updating"))}>{t("skills.updateAll")}</SkillActionButton>
          </div>
        </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-48 flex-1"><Search size={14} className="absolute left-3 top-3 text-text-muted" /><input data-page-search type="search" title={withShortcut(t("skills.search"), "F")} aria-keyshortcuts="Control+f Meta+f" aria-label={t("skills.search")} placeholder={t("skills.search")} value={query} onChange={(event) => setQuery(event.target.value)} className="sr-control w-full py-2 pl-9 pr-3 text-sm" /></div>
            <select aria-label={t("skills.source")} value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as typeof sourceFilter)} className="sr-control p-2 text-sm"><option value="all">{t("skills.allSources")}</option><option value="local">{t("skills.local")}</option><option value="remote">{t("skills.remote")}</option></select>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={updatesOnly} onChange={(event) => setUpdatesOnly(event.target.checked)} />{t("skills.updatesOnly")}</label>
          </div>
          <div className="flex min-h-9 flex-wrap items-center gap-2 border-b border-border pb-2">
            <label className="mr-2 flex items-center gap-2 text-xs"><input type="checkbox" disabled={busy || !filtered.length} checked={filtered.length > 0 && filtered.every((skill) => selected.includes(skill.id))} onChange={(event) => setSelected((previous) => event.target.checked ? [...new Set([...previous, ...filtered.map((skill) => skill.id)])] : previous.filter((id) => !filtered.some((skill) => skill.id === id)))} />{t("skills.selectVisible")}</label>
            <span className="text-xs text-text-secondary">{t("skills.selected", { n: selected.length })}</span>
            {selected.length > 0 && <>
            <select aria-label={t("skills.batchTarget")} value={batchTarget} disabled={busy} onChange={(event) => setBatchTarget(event.target.value as SkillTarget)} className="sr-control p-1.5 text-xs">{SKILL_TARGETS.map((target) => <option key={target} value={target} disabled={!targetAvailable(roots, target)}>{t(`skills.target.${target}`)}</option>)}</select>
            <SkillActionButton activity="batch-enable" size="sm" variant="ghost" disabled={busy || !selected.length} onClick={() => void run(async () => batchResult(await api.batchSkills(selected, "enable", batchTarget)), false, "batch-enable", t("skills.syncing"))}>{t("skills.enable")}</SkillActionButton>
            <SkillActionButton activity="batch-disable" size="sm" variant="ghost" disabled={busy || !selected.length} onClick={() => void run(async () => batchResult(await api.batchSkills(selected, "disable", batchTarget)), false, "batch-disable", t("skills.syncing"))}>{t("skills.disable")}</SkillActionButton>
            {adoptable.length > 0 && <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirmAdopt(adoptable, batchTarget)}>{t("skills.adopt")}</Button>}
            <SkillActionButton activity="batch-update" size="sm" variant="ghost" disabled={busy || !selected.length} onClick={() => void run(() => updateSkills(selected), false, "batch-update", t("skills.updating"))}>{t("skills.update")}</SkillActionButton>
            <Button size="sm" variant="danger-outline" disabled={busy || !selected.length} onClick={() => confirmUninstall(selected)}>{t("skills.uninstall")}</Button>
            </>}
          </div>
          {!filtered.length && <div className="space-y-1 py-4"><p className="font-bold">{catalog?.skills.length ? t("skills.noMatch") : t("skills.empty")}</p><p className="text-text-secondary">{t("skills.emptyHint")}</p></div>}
          <div className="sr-rows !mt-0 [&>:last-child]:pb-0">{filtered.map((skill) => <ManagedSkillCard key={skill.id} skill={skill} roots={roots} selected={selected.includes(skill.id)} busy={busy} updateAvailable={availableUpdates.has(skill.id)}
            onSelect={(checked) => setSelected((previous) => checked ? [...previous, skill.id] : previous.filter((id) => id !== skill.id))}
            onTarget={(target, enabled) => void run(async () => { setCatalog(await api.setSkillTarget(skill.id, target, enabled)); }, false, `target:${skill.id}:${target}`, t("skills.syncing"))}
            onAdopt={(target) => confirmAdopt([skill.id], target)}
            onReadme={() => void run(() => openExternalUrl(skill.readmeUrl!))}
            onUpdate={() => void run(() => updateSkills([skill.id]), false, `update:${skill.id}`, t("skills.updating"))}
            onExport={() => void run(() => exportSkill(skill.id), false, `export:${skill.id}`, t("skills.exporting"))}
            onUninstall={() => confirmUninstall([skill.id])} />)}</div>
        </>
      : <>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={t("skills.source")} className="sr-control p-2 text-sm" value={discoverySource} disabled={busy} onChange={(event) => { setDiscoverySource(event.target.value as typeof discoverySource); setDiscovery(null); setDiscoveryQuery(""); setOffset(0); setFailures([]); }}><option value="repos">{t("skills.repoSource")}</option><option value="search">{t("skills.searchSource")}</option></select>
          {discoverySource === "repos" && <select aria-label={t("skills.repos")} className="sr-control max-w-xs p-2 text-sm" value={repoFilter} disabled={busy} onChange={(event) => { setRepoFilter(event.target.value); setDiscovery(null); setFailures([]); }}><option value="">{t("skills.allRepos")}</option>{repos.filter((repo) => repo.enabled).map((repo) => <option key={skillRepoKey(repo)} value={skillRepoKey(repo)}>{repo.owner}/{repo.name}</option>)}</select>}
          <input data-page-search type="search" title={withShortcut(t("skills.search"), "F")} aria-keyshortcuts="Control+f Meta+f" aria-label={t("skills.search")} placeholder={t("skills.search")} className="sr-control min-w-40 flex-1 p-2 text-sm" value={discoveryQuery} disabled={busy} onChange={(event) => { setDiscoveryQuery(event.target.value); if (discoverySource === "search") { setDiscovery(null); setOffset(0); } }} onKeyDown={(event) => { if (event.key === "Enter" && (discoverySource === "repos" || discoveryQuery.trim().length >= 2)) void run(() => findSkills(), false, "search", t("skills.searching")); }} />
          <SkillActionButton activity="search" disabled={busy || (discoverySource === "search" && discoveryQuery.trim().length < 2)} onClick={() => void run(() => findSkills(), false, "search", t("skills.searching"))}>{t("skills.find")}</SkillActionButton>
        </div>
        <p className="text-xs text-text-secondary">{t(discoverySource === "repos" ? "skills.discoveryHint" : "skills.searchHint")}</p>
        {discovery?.cached && <Badge variant="neutral">{t("skills.cached")}</Badge>}
        {discovery && !discovered.length && <p className="py-3 font-bold">{t("skills.noMatch")}</p>}
        <div className="sr-rows">{discovered.map((skill) => { const state = installationState(skill, catalog?.skills ?? []); return <div key={skill.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
          <div className="min-w-40 flex-1"><p className="font-bold">{skill.name}</p><p className="max-w-[46rem] text-xs leading-relaxed">{skill.description || t("skills.noDescription")}</p><Meta items={[`${skill.source.repo.owner}/${skill.source.repo.name}`, skill.source.path, skill.source.repo.branch || t("skills.defaultBranch"), skill.installs !== null && t("skills.installs", { n: skill.installs })]} /></div>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => openExternalUrl(skill.readmeUrl))}>{t("skills.readme")}</Button>
          <SkillActionButton activity={`install:${skill.key}`} size="sm" variant={state === "available" ? "primary" : "outline"} disabled={busy || state !== "available"} onClick={() => void run(async () => { setCatalog(await api.installRemoteSkill(skill, targets)); }, true, `install:${skill.key}`, t("skills.installing"))}>{t(state === "installed" ? "skills.installedBadge" : state === "conflict" ? "skills.conflict" : "skills.install")}</SkillActionButton>
        </div>; })}</div>
        {discoverySource === "search" && discovery && <div className="flex items-center justify-center gap-3"><SkillActionButton activity="previous" variant="outline" size="sm" disabled={busy || offset === 0} onClick={() => void run(() => findSkills(Math.max(0, offset - 20)), false, "previous", t("skills.searching"))}>{t("skills.previous")}</SkillActionButton><span className="text-xs">{t("skills.page", { n: offset / 20 + 1 })}</span><SkillActionButton activity="next" variant="outline" size="sm" disabled={busy || (discovery.skills.length < 20 && offset + discovery.skills.length >= discovery.totalCount)} onClick={() => void run(() => findSkills(offset + 20), false, "next", t("skills.searching"))}>{t("skills.next")}</SkillActionButton></div>}
      </>}</div>
      </>}
    </div>
    {modal && <SkillDialog title={t(modal === "unmanaged" ? "skills.import" : `skills.${modal}`)} busy={busy || !!confirm} onClose={() => setModal(null)}>
      <SkillActivity />
      {feedback}
      {modal === "desktop" && <div className="space-y-3 text-sm leading-relaxed text-text-secondary"><p>{t("skills.desktopHint")}</p><ol className="list-decimal space-y-2 pl-5"><li>{t("skills.desktopStep1")}</li><li>{t("skills.desktopStep2")}</li><li>{t("skills.desktopStep3")}</li></ol><p className="text-xs">{t("skills.desktopLimit")}</p></div>}
      {modal === "unmanaged" && <><p className="text-xs leading-relaxed text-text-secondary">{t("skills.unmanagedHint")}</p><SkillTargetsPicker value={targets} onChange={setTargets} disabled={busy} roots={roots} />
        <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={adoptOnImport} disabled={busy} onChange={(event) => setAdoptOnImport(event.target.checked)} />{t("skills.adoptOnImport")}</label>
          {(catalog?.unmanaged.length ?? 0) > 1 && <SkillActionButton activity="import-all" size="sm" variant="outline" disabled={busy} onClick={() => void run(() => importAll(catalog!.unmanaged.map((skill) => skill.path)), false, "import-all", t("skills.importing"))}>{t("skills.importAll", { n: catalog!.unmanaged.length })}</SkillActionButton>}</div>
        <div className="sr-rows">{catalog?.unmanaged.map((skill) => <div key={skill.path} className="flex items-center gap-3 py-2.5"><div className="min-w-0 flex-1"><p>{skill.name}</p><Meta items={[skill.foundIn.map((target) => t(`skills.target.${target}`)).join(t("common.listSep")), skill.path]} /></div><SkillActionButton activity={`import:${skill.path}`} size="sm" disabled={busy} onClick={() => void run(async () => { setCatalog(await api.importSkill(skill.path, targets, adoptOnImport)); }, true, `import:${skill.path}`, t("skills.importing"))}>{t("skills.import")}</SkillActionButton></div>)}</div></>}
      {modal === "repos" && <><p className="text-xs leading-relaxed text-text-secondary">{t("skills.repoHint")}</p><div className="sr-rows">{repos.map((repo) => <div key={skillRepoKey(repo)} className="flex flex-wrap items-center gap-3 py-2"><Switch checked={repo.enabled} label={`${repo.owner}/${repo.name}`} disabled={busy} onCheckedChange={(enabled) => void run(async () => { setRepos(await api.saveSkillRepo({ ...repo, enabled })); setDiscovery(null); })} /><Meta className="flex-1" items={[repo.host, repo.branch || t("skills.defaultBranch")]} /><Button size="sm" variant="ghost" disabled={busy} onClick={() => { setRepoDraft(repo); setEditingRepo(skillRepoKey(repo)); }}>{t("skills.editRepo")}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { setRepos(await api.removeSkillRepo(skillRepoKey(repo))); setRepoFilter(""); setDiscovery(null); })}>{t("skills.removeRepo")}</Button></div>)}</div>
        <form className="space-y-3 border-t border-border pt-3" onSubmit={(event) => { event.preventDefault(); void run(async () => { const cleaned = { ...repoDraft, host: repoDraft.host.trim().toLowerCase(), owner: repoDraft.owner.trim(), name: repoDraft.name.trim(), branch: repoDraft.branch.trim() }; setRepos(await api.saveSkillRepo(cleaned, editingRepo)); setRepoDraft(newRepo()); setEditingRepo(null); setRepoFilter(""); setDiscovery(null); }, true); }}>
          <div className="grid gap-3 sm:grid-cols-2">{(["host", "owner", "name", "branch"] as const).map((field) => <label key={field} className="space-y-1 text-xs"><span>{t(`skills.repo${field[0].toUpperCase()}${field.slice(1)}`)}</span><input required={field !== "branch"} disabled={busy} value={repoDraft[field]} onChange={(event) => setRepoDraft({ ...repoDraft, [field]: event.target.value })} className="sr-control w-full p-2 text-sm" /></label>)}</div>
          <Switch checked={repoDraft.enabled} label={t("skills.repoEnabled")} disabled={busy} onCheckedChange={(enabled) => setRepoDraft({ ...repoDraft, enabled })} /><div className="flex gap-2"><Button type="submit" disabled={busy}>{t(editingRepo ? "common.save" : "skills.addRepo")}</Button>{editingRepo && <Button variant="ghost" disabled={busy} onClick={() => { setEditingRepo(null); setRepoDraft(newRepo()); }}>{t("common.cancel")}</Button>}</div>
        </form></>}
      {modal === "settings" && <><p className="text-xs leading-relaxed text-text-secondary">{t("skills.settingsHint")}</p><p className="break-all text-xs">{t("skills.storagePath")}: {catalog?.storagePath}</p>
        <label className="block space-y-2 text-sm"><span>{t("skills.storage")}</span><select className="sr-control w-full p-2" value={settings.location} disabled={busy} onChange={(event) => setSettings({ ...settings, location: event.target.value as SkillStorageSettings["location"] })}><option value="app">{t("skills.storage.app")}</option><option value="agents">{t("skills.storage.agents")}</option></select></label>
        {settings.location === "agents" && <InlineAlert tone="warning">{t("skills.sharedWarning")}</InlineAlert>}
        <label className="block space-y-2 text-sm"><span>{t("skills.syncMethod")}</span><select className="sr-control w-full p-2" disabled={busy} value={settings.syncMethod} onChange={(event) => setSettings({ ...settings, syncMethod: event.target.value as SkillStorageSettings["syncMethod"] })}>{(["auto", "copy", "symlink"] as const).map((method) => <option key={method} value={method}>{t(`skills.sync.${method}`)}</option>)}</select></label>
        {roots.map((root) => { const name = t(`skills.target.${root.target}`); return <div key={root.target} className="space-y-0.5 text-xs text-text-secondary"><p className="break-all">{name}: {root.path}</p>
          {!root.available ? <p className="text-warning">{t(root.reason ? "skills.targetBlocked" : "skills.targetMissing", { name, reason: root.reason ?? "" })}</p> : root.copyOnly && <p>{t("skills.copyOnlyHint", { name })}</p>}</div>; })}
        <div className="flex flex-wrap gap-2"><SkillActionButton activity="settings" disabled={busy || (settings.location === catalog?.settings.location && settings.syncMethod === catalog?.settings.syncMethod)} onClick={() => void run(() => previewSync(settings), false, "settings", t("skills.previewing"))}>{t("skills.reviewSettings")}</SkillActionButton><SkillActionButton activity="resync" variant="outline" disabled={busy} onClick={() => void run(() => previewSync(null), false, "resync", t("skills.previewing"))}>{t("skills.resync")}</SkillActionButton></div></>}
      {modal === "preview" && plan && <SkillSyncPlan plan={plan.preview} settings={plan.settings} busy={busy} onBack={() => { setPlan(null); setModal("settings"); }} onApply={() => void run(applySync, false, "apply-sync", t("skills.syncing"))} />}
      {modal === "doctor" && doctor && <SkillDoctor report={doctor} busy={busy} onSync={() => void run(() => previewSync(null), false, "resync", t("skills.previewing"))} />}
      {modal === "backups" && <><p className="text-xs leading-relaxed text-text-secondary">{t("skills.backupsHint")}</p><SkillTargetsPicker value={targets} onChange={setTargets} disabled={busy} roots={roots} /><SkillFailures failures={backups.failures} />{!backups.backups.length && <p className="text-text-secondary">{t("skills.noBackups")}</p>}<div className="sr-rows">{backups.backups.map((entry) => <div key={entry.backupId} className="flex flex-wrap items-center gap-3 py-2.5"><div className="min-w-40 flex-1"><p>{entry.skill.name}</p><Meta items={[new Date(entry.createdAt).toLocaleString(), t(`skills.reason.${entry.reason}`)]} /></div><SkillActionButton activity={`restore:${entry.backupId}`} size="sm" disabled={busy || !!catalog?.skills.some((skill) => skill.directory.toLowerCase() === entry.skill.directory.toLowerCase())} onClick={() => void run(async () => { setCatalog(await api.restoreSkillBackup(entry.backupId, targets)); }, true, `restore:${entry.backupId}`, t("skills.restoring"))}>{t("skills.restore")}</SkillActionButton><Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({ title: t("skills.deleteBackupTitle"), description: t("skills.deleteBackupBody", { name: entry.skill.name }), label: t("skills.deleteBackup"), action: async () => { await api.deleteSkillBackup(entry.backupId); setBackups(await api.getSkillBackups()); } })}><Trash2 size={14} />{t("skills.deleteBackup")}</Button></div>)}</div></>}
    </SkillDialog>}
    {confirm && <ConfirmDialog title={confirm.title} description={confirm.description} confirmLabel={confirm.label} tone={confirm.tone} cancelLabel={t("common.cancel")} busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => { const action = confirm.action; void run(async () => { try { await action(); } finally { setConfirm(null); } }); }} />}
  </div></SkillActivityContext.Provider>;
}
