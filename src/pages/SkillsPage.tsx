import { useEffect, useMemo, useRef, useState } from "react";
import { ArchiveRestore, Download, FolderOpen, PackageOpen, RefreshCw, Search, Settings2, Sparkles, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PageHeader } from "@/components/ui/PageHeader";
import { SkillDialog, SkillFailures, SkillTargetsPicker, SkillSwitch as Switch } from "@/components/SkillControls";
import { api } from "@/lib/bridge";
import { openExternalUrl } from "@/lib/openExternal";
import { filterDiscoverableSkills, filterSkills, installationState, remainingSelection, skillRepoKey } from "@/lib/skills";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import type { SkillBackupList, SkillBatchResult, SkillCatalog, SkillDiscoveryResult, SkillFailure, SkillRepo, SkillStorageSettings, SkillTarget, SkillTargets, SkillUpdateInfo } from "@/types";

const TARGETS: SkillTarget[] = ["claude-cli", "codex"];
const newRepo = (): SkillRepo => ({ host: "github.com", owner: "", name: "", branch: "", enabled: true });

export function SkillsPage() {
  const t = useT();
  const showToast = useStore((state) => state.showToast);
  const [catalog, setCatalog] = useState<SkillCatalog | null>(null);
  const [repos, setRepos] = useState<SkillRepo[]>([]);
  const [tab, setTab] = useState<"installed" | "discover">("installed");
  const [modal, setModal] = useState<"repos" | "backups" | "settings" | "unmanaged" | null>(null);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "local" | "remote">("all");
  const [updatesOnly, setUpdatesOnly] = useState(false);
  const [updates, setUpdates] = useState<SkillUpdateInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [batchTarget, setBatchTarget] = useState<SkillTarget>("claude-cli");
  const [targets, setTargets] = useState<SkillTargets>({ claudeCli: false, codex: false });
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
  const busyRef = useRef(false);
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; action: () => Promise<void> } | null>(null);

  useEffect(() => {
    let active = true;
    busyRef.current = true;
    setBusy(true);
    void Promise.all([api.getSkillCatalog(), api.getSkillRepos()]).then(([next, sources]) => {
      if (active) { setCatalog(next); setSettings(next.settings); setRepos(sources); }
    }).catch((cause) => { if (active) setError(String(cause)); }).finally(() => {
      if (active) { setBusy(false); busyRef.current = false; }
    });
    return () => { active = false; };
  }, []);

  async function run(action: () => Promise<void>, toast = false) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null); setFailures([]); setReport(null);
    try { await action(); if (toast) showToast("success", t("skills.done")); }
    catch (cause) { setError(String(cause)); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function refresh() {
    const [next, sources] = await Promise.all([api.getSkillCatalog(), api.getSkillRepos()]);
    setCatalog(next); setRepos(sources); setSettings(next.settings);
    setSelected((selected) => selected.filter((id) => next.skills.some((skill) => skill.id === id)));
  }

  async function batchResult(result: SkillBatchResult) {
    setFailures(result.failures);
    setReport(t("skills.batchResult", { done: result.completed.length, skipped: result.skipped.length, failed: result.failures.length }) +
      (result.skipped.length ? ` · ${t("skills.skipped", { names: result.skipped.join(", ") })}` : ""));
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

  async function findSkills(nextOffset = 0, force = true) {
    const result = discoverySource === "repos" ? await api.discoverAvailableSkills(force, repoFilter || null) : await api.searchSkillsSh(discoveryQuery, 20, nextOffset);
    setDiscovery(result); setOffset(nextOffset); setFailures(result.failures);
  }

  const filtered = useMemo(() => filterSkills(catalog?.skills ?? [], query, sourceFilter, updatesOnly, updates), [catalog, query, sourceFilter, updatesOnly, updates]);
  const availableUpdates = new Set(updates.filter((update) => update.available).map((update) => update.id));
  const discovered = discoverySource === "repos" ? filterDiscoverableSkills(discovery?.skills ?? [], discoveryQuery) : discovery?.skills ?? [];
  const feedback = <>{error && <InlineAlert tone="danger">{error}</InlineAlert>}<SkillFailures failures={failures} />{report && <InlineAlert tone="info">{report}</InlineAlert>}</>;

  return <div className="h-full overflow-y-auto">
    <PageHeader icon={Sparkles} title={t("skills.title")} description={t("skills.subtitle")} actions={<div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(refresh)}><RefreshCw size={14} />{t("common.refresh")}</Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(async () => { const path = await api.pickDirectory(); if (path) setCatalog(await api.importSkill(path, targets)); })}><FolderOpen size={14} />{t("skills.import")}</Button>
      <Button size="sm" disabled={busy} onClick={() => void run(async () => { const path = await api.pickSkillZip(); if (path) await batchResult(await api.installSkillZip(path, targets)); })}><Download size={14} />{t("skills.zip")}</Button>
    </div>} />
    <div className="sr-page-body space-y-3">
      {feedback}
      {catalog?.warnings.map((warning) => <InlineAlert key={warning} tone="warning">{warning}</InlineAlert>)}
      {busy && <p role="status" className="flex items-center gap-2 text-sm text-text-muted"><RefreshCw size={14} className="animate-spin" />{t("skills.loading")}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="tablist" aria-label={t("skills.title")}>
          {(["installed", "discover"] as const).map((value) => <Button size="sm" role="tab" aria-selected={tab === value} key={value} variant={tab === value ? "primary" : "outline"} disabled={busy} onClick={() => { setTab(value); setFailures([]); setReport(null); setError(null); if (value === "discover" && discoverySource === "repos" && !discovery) void run(() => findSkills(0, false)); }}>{t(`skills.${value}`)}</Button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => { setModal("repos"); setError(null); setFailures([]); }}>{t("skills.repos")}</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => { setBackups(await api.getSkillBackups()); setModal("backups"); })}><ArchiveRestore size={14} />{t("skills.backups")}</Button>
          <Button size="sm" variant="outline" disabled={busy || !catalog} onClick={() => { setSettings(catalog!.settings); setModal("settings"); setError(null); setFailures([]); }}><Settings2 size={14} />{t("skills.settings")}</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-80"><SkillTargetsPicker value={targets} onChange={setTargets} disabled={busy} /></div>
        {tab === "installed" && !!catalog?.unmanaged.length && <Button variant="outline" size="sm" disabled={busy} onClick={() => { setModal("unmanaged"); setError(null); setFailures([]); }}>{t("skills.unmanagedTitle", { n: catalog.unmanaged.length })}</Button>}
      </div>
      <p className="text-xs leading-5 text-text-secondary">{t("skills.designNote")}</p>
      {catalog?.settings.location === "agents" && <InlineAlert tone="warning">{t("skills.sharedWarning")}</InlineAlert>}
      {tab === "installed" ? <>
        <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{t("skills.installedTitle")} · {catalog?.skills.length ?? 0}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy || !catalog?.skills.some((skill) => skill.source)} onClick={() => void run(async () => { const result = await api.checkSkillUpdates(); setUpdates(result.updates); setFailures(result.failures); if (!result.failures.length && !result.updates.some((update) => update.available)) setReport(t("skills.upToDate")); })}>{t("skills.checkUpdates")}</Button>
            <Button size="sm" variant="outline" disabled={busy || !catalog?.skills.some((skill) => skill.source)} onClick={() => void run(() => updateSkills(null))}>{t("skills.updateAll")}</Button>
          </div>
        </div></CardHeader><CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-48 flex-1"><Search size={14} className="absolute left-3 top-3 text-text-muted" /><input type="search" aria-label={t("skills.search")} placeholder={t("skills.search")} value={query} onChange={(event) => setQuery(event.target.value)} className="sr-control w-full py-2 pl-9 pr-3 text-sm" /></div>
            <select aria-label={t("skills.source")} value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as typeof sourceFilter)} className="sr-control p-2 text-sm"><option value="all">{t("skills.allSources")}</option><option value="local">{t("skills.local")}</option><option value="remote">{t("skills.remote")}</option></select>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={updatesOnly} onChange={(event) => setUpdatesOnly(event.target.checked)} />{t("skills.updatesOnly")}</label>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
            <label className="mr-2 flex items-center gap-2 text-xs"><input type="checkbox" disabled={busy || !filtered.length} checked={filtered.length > 0 && filtered.every((skill) => selected.includes(skill.id))} onChange={(event) => setSelected((previous) => event.target.checked ? [...new Set([...previous, ...filtered.map((skill) => skill.id)])] : previous.filter((id) => !filtered.some((skill) => skill.id === id)))} />{t("skills.selectVisible")}</label>
            <span className="text-xs text-text-muted">{t("skills.selected", { n: selected.length })}</span>
            {selected.length > 0 && <>
            <select aria-label={t("skills.batchTarget")} value={batchTarget} disabled={busy} onChange={(event) => setBatchTarget(event.target.value as SkillTarget)} className="sr-control p-1.5 text-xs">{TARGETS.map((target) => <option key={target} value={target}>{t(`skills.target.${target}`)}</option>)}</select>
            <Button size="sm" variant="ghost" disabled={busy || !selected.length} onClick={() => void run(async () => batchResult(await api.batchSkills(selected, "enable", batchTarget)))}>{t("skills.enable")}</Button>
            <Button size="sm" variant="ghost" disabled={busy || !selected.length} onClick={() => void run(async () => batchResult(await api.batchSkills(selected, "disable", batchTarget)))}>{t("skills.disable")}</Button>
            <Button size="sm" variant="ghost" disabled={busy || !selected.length} onClick={() => void run(() => updateSkills(selected))}>{t("skills.update")}</Button>
            <Button size="sm" variant="danger-outline" disabled={busy || !selected.length} onClick={() => confirmUninstall(selected)}>{t("skills.uninstall")}</Button>
            </>}
          </div>
          {!filtered.length && <div className="space-y-2 py-8 text-center text-text-muted"><PackageOpen size={32} className="mx-auto" /><p>{catalog?.skills.length ? t("skills.noMatch") : t("skills.empty")}</p><p className="text-xs">{t("skills.emptyHint")}</p></div>}
          {filtered.map((skill) => <div key={skill.id} className="rounded-control border border-border p-3">
            <div className="flex flex-wrap items-center gap-4">
              <input type="checkbox" aria-label={t("skills.selectSkill", { name: skill.name })} checked={selected.includes(skill.id)} disabled={busy} onChange={(event) => setSelected((previous) => event.target.checked ? [...previous, skill.id] : previous.filter((id) => id !== skill.id))} />
              <div className="min-w-40 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{skill.name}</span>{skill.localModified && <Badge variant="warning">{t("skills.modified")}</Badge>}{availableUpdates.has(skill.id) && <Badge variant="primary">{t("skills.updateAvailable")}</Badge>}</div>
                <p className="mt-1 text-xs text-text-secondary">{skill.description || t("skills.noDescription")}</p>
                <p className="mt-1 break-all text-xs text-text-muted">{skill.source ? `${skill.source.repo.host}/${skill.source.repo.owner}/${skill.source.repo.name} · ${skill.source.path || "/"}` : t("skills.local")} · {skill.directory}</p>
              </div>
              {TARGETS.map((target) => <div key={target} className="space-y-1 text-center"><Switch label={t(`skills.target.${target}`)} checked={target === "codex" ? skill.targets.codex : skill.targets.claudeCli} disabled={busy} onCheckedChange={(enabled) => void run(async () => { setCatalog(await api.setSkillTarget(skill.id, target, enabled)); })} />
                <p className="text-[10px] text-text-muted">{(target === "codex" ? skill.externalTargets.codex : skill.externalTargets.claudeCli) ? t("skills.external") : skill.deployments[target]?.method}</p></div>)}
              {skill.readmeUrl && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => openExternalUrl(skill.readmeUrl!))}>{t("skills.readme")}</Button>}
              {skill.source && <Button size="sm" variant="outline" disabled={busy || skill.localModified} onClick={() => void run(() => updateSkills([skill.id]))}>{t("skills.update")}</Button>}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirmUninstall([skill.id])}><Trash2 size={14} />{t("skills.uninstall")}</Button>
            </div>
            {!!Object.keys(skill.syncErrors).length && <div className="mt-3"><SkillFailures failures={Object.entries(skill.syncErrors).map(([key, error]) => ({ key, error }))} /></div>}
          </div>)}
        </CardContent></Card>
      </> : <Card><CardHeader><CardTitle>{t("skills.discover")}</CardTitle></CardHeader><CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={t("skills.source")} className="sr-control p-2 text-sm" value={discoverySource} disabled={busy} onChange={(event) => { setDiscoverySource(event.target.value as typeof discoverySource); setDiscovery(null); setDiscoveryQuery(""); setOffset(0); setFailures([]); }}><option value="repos">{t("skills.repoSource")}</option><option value="search">{t("skills.searchSource")}</option></select>
          {discoverySource === "repos" && <select aria-label={t("skills.repos")} className="sr-control max-w-xs p-2 text-sm" value={repoFilter} disabled={busy} onChange={(event) => { setRepoFilter(event.target.value); setDiscovery(null); setFailures([]); }}><option value="">{t("skills.allRepos")}</option>{repos.filter((repo) => repo.enabled).map((repo) => <option key={skillRepoKey(repo)} value={skillRepoKey(repo)}>{repo.owner}/{repo.name}</option>)}</select>}
          <input type="search" aria-label={t("skills.search")} placeholder={t("skills.search")} className="sr-control min-w-40 flex-1 p-2 text-sm" value={discoveryQuery} disabled={busy} onChange={(event) => { setDiscoveryQuery(event.target.value); if (discoverySource === "search") { setDiscovery(null); setOffset(0); } }} onKeyDown={(event) => { if (event.key === "Enter" && (discoverySource === "repos" || discoveryQuery.trim().length >= 2)) void run(() => findSkills()); }} />
          <Button disabled={busy || (discoverySource === "search" && discoveryQuery.trim().length < 2)} onClick={() => void run(() => findSkills())}>{t("skills.find")}</Button>
        </div>
        <p className="text-xs text-text-muted">{t(discoverySource === "repos" ? "skills.discoveryHint" : "skills.searchHint")}</p>
        {discovery?.cached && <Badge variant="neutral">{t("skills.cached")}</Badge>}
        {discovery && !discovered.length && <p className="py-6 text-center text-text-muted">{t("skills.noMatch")}</p>}
        {discovered.map((skill) => { const state = installationState(skill, catalog?.skills ?? []); return <div key={skill.key} className="flex flex-wrap items-center gap-4 rounded-control border border-border p-4">
          <div className="min-w-40 flex-1"><p className="font-medium">{skill.name}</p><p className="mt-1 text-xs text-text-secondary">{skill.description || t("skills.noDescription")}</p><p className="mt-2 break-all text-xs text-text-muted">{skill.source.repo.owner}/{skill.source.repo.name} · {skill.source.path || "/"} · {skill.source.repo.branch || t("skills.defaultBranch")}{skill.installs !== null && ` · ${t("skills.installs", { n: skill.installs })}`}</p></div>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => openExternalUrl(skill.readmeUrl))}>{t("skills.readme")}</Button>
          <Button size="sm" disabled={busy || state !== "available"} onClick={() => void run(async () => { setCatalog(await api.installRemoteSkill(skill, targets)); }, true)}>{t(state === "installed" ? "skills.installedBadge" : state === "conflict" ? "skills.conflict" : "skills.install")}</Button>
        </div>; })}
        {discoverySource === "search" && discovery && <div className="flex items-center justify-center gap-3"><Button variant="outline" size="sm" disabled={busy || offset === 0} onClick={() => void run(() => findSkills(Math.max(0, offset - 20)))}>{t("skills.previous")}</Button><span className="text-xs">{t("skills.page", { n: offset / 20 + 1 })}</span><Button variant="outline" size="sm" disabled={busy || (discovery.skills.length < 20 && offset + discovery.skills.length >= discovery.totalCount)} onClick={() => void run(() => findSkills(offset + 20))}>{t("skills.next")}</Button></div>}
      </CardContent></Card>}
    </div>
    {modal && <SkillDialog title={t(modal === "unmanaged" ? "skills.import" : `skills.${modal}`)} busy={busy || !!confirm} onClose={() => setModal(null)}>
      {feedback}
      {modal === "unmanaged" && <><p className="text-xs text-text-muted">{t("skills.unmanagedHint")}</p><SkillTargetsPicker value={targets} onChange={setTargets} disabled={busy} />{catalog?.unmanaged.map((skill) => <div key={skill.path} className="flex items-center gap-3 rounded-control border border-border p-3"><div className="min-w-0 flex-1"><p className="text-sm font-medium">{skill.name}</p><p className="break-all text-xs text-text-muted">{skill.path}</p></div><Button size="sm" disabled={busy} onClick={() => void run(async () => { setCatalog(await api.importSkill(skill.path, targets)); }, true)}>{t("skills.import")}</Button></div>)}</>}
      {modal === "repos" && <><p className="text-xs text-text-muted">{t("skills.repoHint")}</p>{repos.map((repo) => <div key={skillRepoKey(repo)} className="flex flex-wrap items-center gap-3 rounded-control border border-border p-3"><Switch checked={repo.enabled} label={`${repo.owner}/${repo.name}`} disabled={busy} onCheckedChange={(enabled) => void run(async () => { setRepos(await api.saveSkillRepo({ ...repo, enabled })); setDiscovery(null); })} /><p className="min-w-0 flex-1 break-all text-xs text-text-muted">{repo.host} · {repo.branch || t("skills.defaultBranch")}</p><Button size="sm" variant="ghost" disabled={busy} onClick={() => { setRepoDraft(repo); setEditingRepo(skillRepoKey(repo)); }}>{t("skills.editRepo")}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { setRepos(await api.removeSkillRepo(skillRepoKey(repo))); setRepoFilter(""); setDiscovery(null); })}>{t("skills.removeRepo")}</Button></div>)}
        <form className="space-y-3 border-t border-border pt-3" onSubmit={(event) => { event.preventDefault(); void run(async () => { const cleaned = { ...repoDraft, host: repoDraft.host.trim().toLowerCase(), owner: repoDraft.owner.trim(), name: repoDraft.name.trim(), branch: repoDraft.branch.trim() }; setRepos(await api.saveSkillRepo(cleaned, editingRepo)); setRepoDraft(newRepo()); setEditingRepo(null); setRepoFilter(""); setDiscovery(null); }, true); }}>
          <div className="grid gap-3 sm:grid-cols-2">{(["host", "owner", "name", "branch"] as const).map((field) => <label key={field} className="space-y-1 text-xs"><span>{t(`skills.repo${field[0].toUpperCase()}${field.slice(1)}`)}</span><input required={field !== "branch"} disabled={busy} value={repoDraft[field]} onChange={(event) => setRepoDraft({ ...repoDraft, [field]: event.target.value })} className="sr-control w-full p-2 text-sm" /></label>)}</div>
          <Switch checked={repoDraft.enabled} label={t("skills.repoEnabled")} disabled={busy} onCheckedChange={(enabled) => setRepoDraft({ ...repoDraft, enabled })} /><div className="flex gap-2"><Button type="submit" disabled={busy}>{t(editingRepo ? "common.save" : "skills.addRepo")}</Button>{editingRepo && <Button variant="ghost" disabled={busy} onClick={() => { setEditingRepo(null); setRepoDraft(newRepo()); }}>{t("common.cancel")}</Button>}</div>
        </form></>}
      {modal === "settings" && <><p className="text-xs text-text-muted">{t("skills.settingsHint")}</p><p className="break-all text-xs">{t("skills.storagePath")}: {catalog?.storagePath}</p>
        <label className="block space-y-2 text-sm"><span>{t("skills.storage")}</span><select className="sr-control w-full p-2" value={settings.location} disabled={busy} onChange={(event) => setSettings({ ...settings, location: event.target.value as SkillStorageSettings["location"] })}><option value="app">{t("skills.storage.app")}</option><option value="agents">{t("skills.storage.agents")}</option></select></label>
        {settings.location === "agents" && <InlineAlert tone="warning">{t("skills.sharedWarning")}</InlineAlert>}
        <label className="block space-y-2 text-sm"><span>{t("skills.syncMethod")}</span><select className="sr-control w-full p-2" disabled={busy} value={settings.syncMethod} onChange={(event) => setSettings({ ...settings, syncMethod: event.target.value as SkillStorageSettings["syncMethod"] })}>{(["auto", "copy", "symlink"] as const).map((method) => <option key={method} value={method}>{t(`skills.sync.${method}`)}</option>)}</select></label>
        {catalog?.roots.map((root) => <p key={root.target} className="break-all text-xs text-text-muted">{t(`skills.target.${root.target}`)}: {root.path}</p>)}
        <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void run(async () => { setCatalog(await api.saveSkillStorageSettings(settings)); setModal(null); }, true)}>{t("skills.saveSettings")}</Button><Button variant="outline" disabled={busy} onClick={() => void run(async () => { setCatalog(await api.resyncSkillsToApps()); }, true)}>{t("skills.resync")}</Button></div></>}
      {modal === "backups" && <><p className="text-xs text-text-muted">{t("skills.backupsHint")}</p><SkillTargetsPicker value={targets} onChange={setTargets} disabled={busy} /><SkillFailures failures={backups.failures} />{!backups.backups.length && <p className="text-sm text-text-muted">{t("skills.noBackups")}</p>}{backups.backups.map((entry) => <div key={entry.backupId} className="flex flex-wrap items-center gap-3 rounded-control border border-border p-3"><div className="min-w-40 flex-1"><p className="text-sm font-medium">{entry.skill.name}</p><p className="text-xs text-text-muted">{new Date(entry.createdAt).toLocaleString()} · {t(`skills.reason.${entry.reason}`)}</p></div><Button size="sm" disabled={busy || !!catalog?.skills.some((skill) => skill.directory.toLowerCase() === entry.skill.directory.toLowerCase())} onClick={() => void run(async () => { setCatalog(await api.restoreSkillBackup(entry.backupId, targets)); }, true)}>{t("skills.restore")}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({ title: t("skills.deleteBackupTitle"), description: t("skills.deleteBackupBody", { name: entry.skill.name }), label: t("skills.deleteBackup"), action: async () => { await api.deleteSkillBackup(entry.backupId); setBackups(await api.getSkillBackups()); } })}><Trash2 size={14} />{t("skills.deleteBackup")}</Button></div>)}</>}
    </SkillDialog>}
    {confirm && <ConfirmDialog title={confirm.title} description={confirm.description} confirmLabel={confirm.label} cancelLabel={t("common.cancel")} busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => { const action = confirm.action; void run(async () => { try { await action(); } finally { setConfirm(null); } }); }} />}
  </div>;
}
