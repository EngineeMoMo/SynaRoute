import { useEffect, useState } from "react";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import type { ManagedSkill } from "@/types";
import type { RoutingScene, RoutingSyncResult, ScenePreview } from "@/lib/routingPolicies";
import type { Catalog, Report, Workspace } from "@/lib/agentHub";
import { totals } from "@/lib/workbench";
import { RoutingField, RoutingSelect, RoutingSyncResults, routingInput } from "./routing/RoutingFields";
import { Button } from "./ui/Button";
import { InlineAlert } from "./ui/InlineAlert";
import { Section } from "./ui/Section";

export function WorkspacePanel({ catalog, dirty, change, load, skills, run }: {
  catalog: Catalog; dirty: boolean; change: (projects: Workspace[]) => void; load: (catalog: Catalog) => void;
  skills: ManagedSkill[]; run: (task: () => Promise<void>) => Promise<void>;
}) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const [scenes, setScenes] = useState<RoutingScene[]>([]);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ path: string; revision: number; scene: ScenePreview | null }>();
  const [sync, setSync] = useState<RoutingSyncResult[]>([]);
  const [done, setDone] = useState("");
  const projects = catalog.workspaces ?? [];
  useEffect(() => {
    let current = true;
    void api.routingPolicies().then(view => { if (current) setScenes(view.scenes); }, reason => { if (current) setError(String(reason)); });
    void api.routingInsights().then(value => { if (current) setReport(value); }, reason => { if (current) setError(String(reason)); });
    return () => { current = false; };
  }, [catalog.revision]);
  const add = () => run(async () => {
    const path = await api.pickDirectory();
    if (path && !projects.some(project => project.path === path)) change([...projects, { path, scene: null, skills: [], budgetCents: 0 }]);
  });
  const patch = (item: Workspace, fields: Partial<Workspace>) => {
    setPreview(undefined); change(projects.map(project => project === item ? { ...item, ...fields } : project));
  };
  const inspect = (item: Workspace) => run(async () => {
    setDone(""); setPreview(undefined); setSync([]);
    const scene = item.scene ? await api.previewRoutingScene(item.scene) : null;
    setPreview({ path: item.path, revision: catalog.revision, scene });
  });
  const activate = () => run(async () => {
    if (!preview || dirty) return;
    setPreview(undefined);
    const result = await api.activateWorkspace(preview.path, preview.revision, preview.scene?.token ?? null);
    setSync(result); setDone(preview.path); load(await api.agentLibrary());
  });
  return <Section title={text("项目工作空间", "Project workspaces")} actions={<Button variant="outline" size="sm" onClick={() => void add()}>{text("添加项目", "Add project")}</Button>}>
    <p className="text-xs leading-relaxed text-text-secondary">{text("关联路由场景，保存后预览并应用。切换后仅当前项目与全局的 MCP 服务可用；stdio 需要重新启动。项目规则和记忆仍需预览同步。技能只做项目清单，不改全局安装。", "Save a scene association, then preview and apply. Only global and active project MCP services remain available. Restart stdio manually. Sync files separately. Skill lists do not change global installs.")}</p>
    {error && <InlineAlert tone="warning">{error}</InlineAlert>}
    {projects.map(project => {
      const tag = Object.entries(report?.projects ?? {}).find(([, path]) => path === project.path)?.[0];
      const cost = totals(tag ? report?.rows.filter(row => row.project === tag) ?? [] : []);
      const entries = catalog.entries.filter(entry => !entry.archived && (!entry.project || entry.project === project.path));
      const services = catalog.servers.filter(server => server.enabled && (!server.project || server.project === project.path));
      const selected = !dirty && preview?.path === project.path && preview.revision === catalog.revision;
      return <div className="space-y-3 border-t border-border pt-3" key={project.path}>
        <h4 className="break-all font-semibold">{project.path === catalog.activeProject ? "● " : ""}{project.path}</h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <RoutingField label={text("应用场景", "Scene")}><RoutingSelect options={[{ value: "", label: text("保持当前路由", "Keep current routes") }, ...scenes.map(scene => ({ value: scene.id, label: scene.name }))]} value={project.scene ?? ""} onChange={event => patch(project, { scene: event.target.value || null })} /></RoutingField>
          <RoutingField label={text("项目预算（美元，0 不提醒）", "Budget (USD, 0 disables)")}><input className={routingInput} type="number" min={0} step="0.01" value={project.budgetCents / 100} onChange={event => patch(project, { budgetCents: Math.max(0, Math.round(+event.target.value * 100)) })} /></RoutingField>
        </div>
        <p className="text-xs text-text-secondary">{text("保留的会话估价", "Retained session estimates")} {cost.cost === null ? "—" : `$${(cost.cost / 1e9).toFixed(4)}`} · {text("缺失", "Unknown")} {cost.missing} · MCP {services.length} · {text("记忆", "Memories")} {entries.filter(entry => entry.kind === "memory").length}</p>
        {project.budgetCents > 0 && (cost.cost ?? 0) >= project.budgetCents * 1e7 && <InlineAlert tone="warning">{text("已达到项目预算（不拦截）", "Project budget reached (advisory)")}</InlineAlert>}
        <details className="text-xs"><summary className="cursor-pointer">Skills · {project.skills.length}</summary><div className="mt-2 flex flex-wrap gap-3">{skills.map(skill => <label key={skill.id}><input type="checkbox" checked={project.skills.includes(skill.id)} onChange={event => patch(project, { skills: event.target.checked ? [...project.skills, skill.id] : project.skills.filter(id => id !== skill.id) })} /> {skill.name}</label>)}</div></details>
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={dirty} onClick={() => void inspect(project)}>{text("预览切换", "Preview switch")}</Button><Button variant="ghost" size="sm" onClick={() => change(projects.filter(item => item !== project))}>{text("移除关联", "Unlink")}</Button></div>
        {selected && <div className="space-y-2 break-all rounded-lg border border-border p-3 text-xs">
          <p>{catalog.activeProject ?? "—"} → {project.path}</p>
          {preview.scene?.changes.map(item => <p key={item.after.categoryId}>{item.after.categoryId} · {item.before.model ?? "—"} → {item.after.model ?? "—"} · {item.after.primaryKeyId} · {item.client.message} {item.paths.join(", ")}</p>)}
          <p>MCP: {services.map(item => item.name).join(", ") || "—"}</p><p>{text("资源", "Resources")}: {entries.map(item => item.title).join(", ") || "—"}</p>
          <p>Skills: {skills.filter(skill => project.skills.includes(skill.id)).map(skill => skill.name).join(", ") || "—"}</p>
          <Button size="sm" onClick={() => void activate()}>{text("确认应用项目和场景", "Apply project and scene")}</Button>
        </div>}
      </div>;
    })}
    {done && <InlineAlert tone={sync.some(item => item.status === "failed") ? "warning" : "success"}>{text("当前项目：", "Active: ")}{done}</InlineAlert>}
    <RoutingSyncResults results={sync} />
  </Section>;
}
