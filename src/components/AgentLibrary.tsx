import { useEffect, useState } from "react";
import { useStore } from "@/store";
import { api } from "@/lib/bridge";
import { localDateKey } from "@/lib/usagePeriods";
import { changeEndpoint, kinds, localEndpoint, serverActions, type Catalog, type Change, type Entry, type Server } from "@/lib/agentHub";
import type { CategoryType, ManagedSkill } from "@/types";
import { MemoryHistory, MemoryTools } from "./MemoryTools";
import { WorkspacePanel } from "./WorkspacePanel";
import { McpServiceStatus } from "./McpServiceStatus";
import { Section } from "./ui/Section";
import { Button } from "./ui/Button";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { InlineAlert } from "./ui/InlineAlert";
import { RoutingField, RoutingSelect, routingInput } from "./routing/RoutingFields";

type Preview = Change & { category: CategoryType; remove: boolean };
const clients = [{ id: "claude-cli", name: "Claude Code" }, { id: "codex", name: "Codex" }, { id: "claude-desktop", name: "Claude Desktop" }] as const;

function Clients({ selected, onChange, desktop }: { selected: CategoryType[]; onChange: (items: CategoryType[]) => void; desktop?: boolean }) {
  return <div className="flex flex-wrap gap-3">{clients.filter(client => desktop || client.id !== "claude-desktop").map(client => <label key={client.id} className="flex gap-1.5"><input type="checkbox" checked={selected.includes(client.id)} onChange={event => onChange(event.target.checked ? [...selected, client.id] : selected.filter(id => id !== client.id))} />{client.name}</label>)}</div>;
}

export function AgentLibrary({ skills }: { skills: ManagedSkill[] }) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const [saved, setSaved] = useState<Catalog>();
  const [draft, setDraft] = useState<Catalog>();
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [confirm, setConfirm] = useState(false);
  const [filter, setFilter] = useState("");
  const [mode, setMode] = useState<"entries" | "servers" | "sync" | "projects">("entries");
  const [running, setRunning] = useState<string[]>();
  const [discovered, setDiscovered] = useState<{ name: string; url: string; tools: string[] }>();
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const labels = zh ? ["指令", "规则", "记忆", "子代理说明", "快捷命令说明", "Hook 模板"] : ["Instruction", "Rule", "Memory", "Agent guide", "Command guide", "Hook template"];
  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setNote(""); setError("");
    try { await task(); } catch (reason) { setError(String(reason)); } finally { setBusy(false); }
  };
  const load = (catalog: Catalog) => {
    setSaved(catalog); setDraft(catalog); setPreview(undefined); setDiscovered(undefined); setRunning(undefined);
  };
  useEffect(() => {
    let current = true;
    void api.agentLibrary().then(data => { if (current) load(data); }, reason => { if (current) setError(String(reason)); });
    return () => { current = false; };
  }, []);
  useEffect(() => {
    if (mode !== "servers" || !saved?.servers.some(server => server.url === "stdio")) return;
    let current = true;
    void api.manageAgentServer("", "status", saved.revision).then(
      result => { if (current) setRunning(result); },
      reason => { if (current) setError(String(reason)); },
    );
    return () => { current = false; };
  }, [saved, mode]);
  if (!draft) return <InlineAlert tone={error ? "danger" : "info"}>{error || text("正在加载资源库…", "Loading library…")}</InlineAlert>;
  const edit = (patch: Partial<Catalog>) => { setPreview(undefined); setNote(""); setDraft({ ...draft, ...patch }); };
  const patchEntry = (entry: Entry, patch: Partial<Entry>) => edit({ entries: draft.entries.map(item => item === entry ? { ...item, ...patch } : item) });
  const patchServer = (server: Server, patch: Partial<Server>) => edit({ servers: draft.servers.map(item => item === server ? { ...item, ...patch } : item) });
  const create = () => edit({ entries: [{ id: crypto.randomUUID(), kind: "memory", title: "", markdown: "", clients: ["claude-cli", "codex"], project: draft.activeProject, archived: false, pinned: false }, ...draft.entries] });
  const addServer = () => edit({ servers: [...draft.servers, { name: "", url: localEndpoint, tools: [], enabled: false, clients: [], project: draft.activeProject, limits: { seconds: 60, parallel: 4, confirm: true } }] });
  const manage = (action: "start" | "stop" | "status" | "restart", name = "") => run(async () => {
    const result = await api.manageAgentServer(name, action, draft.revision);
    setRunning(result);
    if (action !== "status") setDiscovered(undefined);
    if ((action === "start" || action === "restart") && !result.includes(name)) setNote(text("未启动服务。", "Service not started."));
  });
  const probe = (server: Server) => run(async () => {
    setDiscovered(undefined);
    try {
      const tools = await api.probeAgentServer(server.name, draft.revision);
      setDiscovered({ name: server.name, url: server.url, tools });
      setNote(`${server.name} · ${text("检测到的工具数", "Tools found")}: ${tools.length}`);
    } finally {
      if (server.url === "stdio") setRunning(await api.manageAgentServer("", "status", draft.revision));
    }
  });
  const save = () => run(async () => { setConfirm(false); load(await api.agentLibrary(draft)); setNote(text("资源库已保存。项目指令需另行预览同步。", "Saved. Preview and sync project instructions separately.")); });
  const project = draft.activeProject;
  const scope = (current: string | null, update: (value: string | null) => void) => <RoutingField label={text("作用域", "Scope")}>
    <RoutingSelect value={current ?? ""} onChange={event => update(event.target.value || null)} options={[{ value: "", label: text("全局", "Global") }, ...(project ? [{ value: project, label: project }] : []), ...(current && current !== project ? [{ value: current, label: current }] : [])]} />
  </RoutingField>;
  const sync = (category: CategoryType, remove: boolean, token: string | null = null) => run(async () => {
    setPreview(undefined);
    const result = await api.syncAgentLibrary(category, remove, token);
    if (token) setNote(text("已更新：", "Applied: ") + result.path);
    else setPreview({ ...result, category, remove });
  });
  return <fieldset disabled={busy} className="min-w-0 space-y-4">
    <Section title={text("资源库", "Resource library")} actions={<div className="flex gap-2">
      <Button size="sm" variant="ghost" onClick={() => void run(async () => load(await api.agentLibrary()))}>{text("重新加载", "Reload")}</Button>
      <Button size="sm" disabled={!dirty} onClick={() => setConfirm(true)}>{text("保存资源库", "Save changes")}</Button>
    </div>}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 break-all text-text-secondary">{project ?? text("未选择项目", "No active project")}</span>
        <Button size="sm" variant="outline" onClick={() => void run(async () => { const folder = await api.pickDirectory(); if (folder) edit({ activeProject: folder }); })}>{text("选择项目", "Select project")}</Button>
        {project && <Button size="sm" variant="ghost" onClick={() => edit({ activeProject: null })}>{text("取消选择", "Deselect")}</Button>}
      </div>
      <p className="text-xs leading-relaxed text-text-secondary">{text("仅本机明文保存，不要录入凭据。生效项目由你手动选择，并非自动识别客户端目录。切换项目前先撤回不再需要的旧项目指令。", "Stored locally as plain text; do not enter secrets. The active project is selected manually, not inferred from the client. Withdraw previous project instructions first if needed.")}</p>
      {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
      {note && <InlineAlert tone="success" role="status">{note}</InlineAlert>}
      {dirty && <InlineAlert tone="warning">{text("更改尚未保存，离开此页会丢失草稿。", "Save your changes before leaving this page.")}</InlineAlert>}
      <div className="sr-chips">{([ ["entries", text("规则与记忆", "Rules & memory")], ["projects", text("项目工作空间", "Workspaces")], ["servers", "MCP"], ["sync", text("预览同步", "Preview & sync")] ] as const).map(([id, label]) => <button key={id} type="button" className="sr-tab" aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}</div>
    </Section>
    {mode === "projects" && <WorkspacePanel catalog={draft} dirty={dirty} change={workspaces => edit({ workspaces })} load={load} skills={skills} run={run} />}
    {mode === "entries" && <Section title={text("跨客户端资源", "Shared resources")} actions={<Button size="sm" variant="outline" onClick={() => { setFilter(""); create(); }}>{text("添加资源", "New resource")}</Button>}>
      <MemoryTools catalog={draft} edit={entries => edit({ entries })} />
      <input className={routingInput} placeholder={text("按标题、内容或项目搜索", "Search by title, content or project")} value={filter} onChange={event => setFilter(event.target.value)} />
      <p className="text-xs text-text-secondary">{text("指令、规则、记忆和使用说明可同步为项目 Markdown。Hook 只保存模板，绝不自动执行。", "Sync instructions, rules, memories and guides as project Markdown. Hook templates are stored, never executed.")}</p>
      {draft.entries.filter(entry => `${entry.title} ${entry.markdown} ${entry.project ?? ""}`.toLowerCase().includes(filter.toLowerCase())).map(entry => <details key={entry.id} className="border-t border-border pt-3">
        <summary className="cursor-pointer break-all">{entry.pinned && "↑ "}{entry.title || text("新资源", "New resource")} · {labels[kinds.indexOf(entry.kind)]} {entry.archived && text("（已归档）", "(archived)")}</summary>
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2"><RoutingField label={text("标题", "Title")}><input className={routingInput} value={entry.title} onChange={event => patchEntry(entry, { title: event.target.value })} /></RoutingField>
          <RoutingField label={text("类型", "Type")}><RoutingSelect value={entry.kind} options={kinds.map((kind, index) => ({ value: kind, label: labels[index] }))} onChange={event => patchEntry(entry, { kind: event.target.value as Entry["kind"] })} /></RoutingField></div>
          <textarea aria-label="Markdown" className={`${routingInput} min-h-28 font-mono text-xs`} placeholder="Markdown" value={entry.markdown} onChange={event => patchEntry(entry, { markdown: event.target.value })} />
          {scope(entry.project, value => patchEntry(entry, { project: value }))}
          {entry.kind === "memory" && <RoutingField label={text("复查日期（可选）", "Review date (optional)")}><input type="date" className={routingInput} value={entry.expires ? localDateKey(new Date(entry.expires)) : ""} onChange={event => patchEntry(entry, { expires: event.target.value ? new Date(`${event.target.value}T00:00:00`).getTime() : undefined })} /></RoutingField>}
          <Clients selected={entry.clients} onChange={items => patchEntry(entry, { clients: items })} />
          {entry.kind === "memory" && <MemoryHistory key={draft.revision} entry={entry} restore={content => patchEntry(entry, content)} />}
          <div className="flex flex-wrap items-center gap-3"><label><input type="checkbox" checked={entry.pinned} onChange={event => patchEntry(entry, { pinned: event.target.checked })} /> {text("置顶", "Pin")}</label>
          <label><input type="checkbox" checked={entry.archived} onChange={event => patchEntry(entry, { archived: event.target.checked })} /> {text("归档", "Archive")}</label>
          <Button size="sm" variant="ghost" onClick={() => edit({ entries: draft.entries.filter(item => item !== entry) })}>{text("删除", "Delete")}</Button></div>
        </div>
      </details>)}
    </Section>}
    {mode === "servers" && <Section title={text("本机 MCP 服务", "Local MCP servers")} actions={<div className="flex flex-wrap gap-2">
      <Button size="sm" variant="ghost" onClick={() => void manage("status")}>{text("刷新状态", "Refresh status")}</Button>
      <Button size="sm" variant="outline" onClick={addServer}>{text("添加服务", "Add server")}</Button>
    </div>}>
      <InlineAlert tone="warning">{text("先保存禁用的服务，再检测工具，选择白名单和客户端后启用。客户端路径不是身份认证：本机进程也能访问获准工具。不要添加凭据或危险操作。", "Save the disabled service, probe tools, then choose allowed tools and clients before enabling. Client paths are not authentication: local processes can access allowed tools. Do not add secrets or dangerous actions.")}</InlineAlert>
      {saved && !!saved.servers.length && <McpServiceStatus catalog={saved} busy={busy} />}
      {draft.servers.map((server, index) => {
        const local = server.url === "stdio";
        const limits = server.limits ?? { parallel: 4, seconds: 60, confirm: false };
        const status = serverActions(server, project, dirty, running);
        const endpoint = (url: string) => { setDiscovered(undefined); patchServer(server, changeEndpoint(server, url)); };
        return <div className="space-y-3 border-t border-border pt-3" key={index}>
        <div className="grid gap-3 sm:grid-cols-2">
          <RoutingField label={text("服务名（英文）", "Server name")}><input className={routingInput} value={server.name} onChange={event => patchServer(server, { name: event.target.value })} /></RoutingField>
          <RoutingField label={text("传输方式", "Transport")}><RoutingSelect value={local ? "stdio" : "http"} options={[{ value: "http", label: "Streamable HTTP" }, { value: "stdio", label: "stdio" }]} onChange={event => endpoint(event.target.value === "stdio" ? "stdio" : localEndpoint)} /></RoutingField>
        </div>
        {local ? <div className="space-y-2">
          <p className="text-xs leading-relaxed text-text-secondary">{text("仅支持无需参数的可信独立程序，限一个客户端。每次启动都需选择并确认程序。保存服务或项目变更会停止所有 stdio 服务，需手动重启。", "Use a trusted standalone executable with no arguments and one client. Select and confirm it on each start. Saving server or project changes stops all stdio services; restart manually.")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span role="status">{status.started == null ? text("状态未知", "Status unknown") : status.started ? text("运行中", "Running") : text("已停止", "Stopped")}</span>
            {status.started && <Button size="sm" variant="outline" disabled={dirty || !status.active} onClick={() => void manage("restart", server.name)}>{text("重新选择并重启", "Select & restart")}</Button>}
            {status.started ? <Button size="sm" variant="outline" onClick={() => void manage("stop", server.name)}>{text("停止", "Stop")}</Button>
              : <Button size="sm" variant="outline" disabled={!status.canStart} onClick={() => void manage("start", server.name)}>{text("选择程序并启动", "Select & start")}</Button>}
          </div>
        </div> : <RoutingField label={text("本机地址（127.0.0.1，端口 ≥ 1024，路径以 /mcp 结尾）", "Local endpoint (127.0.0.1, port ≥ 1024, path ending in /mcp)")}><input className={routingInput} value={server.url} onChange={event => endpoint(event.target.value)} /></RoutingField>}
        {!status.active && <p className="text-xs text-text-secondary">{text("请先切换到该服务所属的项目。", "Select the server's project first.")}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <RoutingField label={text("调用超时（1–60 秒）", "Call timeout (1–60 s)")}><input className={routingInput} type="number" min={1} max={60} value={limits.seconds} onChange={event => patchServer(server, { limits: { ...limits, seconds: +event.target.value } })} /></RoutingField>
          <RoutingField label={text("最大并发（1–8）", "Concurrency (1–8)")}><input className={routingInput} type="number" min={1} max={8} value={limits.parallel} onChange={event => patchServer(server, { limits: { ...limits, parallel: +event.target.value } })} /></RoutingField>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={limits.confirm} onChange={event => patchServer(server, { limits: { ...limits, confirm: event.target.checked } })} />{text("每次调用工具前在桌面确认", "Ask on desktop before each tool call")}</label>
        <RoutingField label={text("工具白名单（逗号分隔）", "Allowed tools (comma-separated)")}><input className={routingInput} value={server.tools.join(",")} onChange={event => patchServer(server, { tools: event.target.value ? event.target.value.split(",").map(value => value.trim()) : [] })} /></RoutingField>
        {discovered?.name === server.name && discovered.url === server.url && <div className="flex max-h-48 flex-wrap gap-3 overflow-auto">
          {discovered.tools.map(tool => <label key={tool} className="flex gap-1.5 break-all"><input type="checkbox" checked={server.tools.includes(tool)} onChange={event => patchServer(server, { tools: event.target.checked ? [...server.tools.filter(Boolean), tool] : server.tools.filter(item => item !== tool) })} />{tool}</label>)}
        </div>}
        {scope(server.project, value => patchServer(server, { project: value }))}
        {local ? <RoutingField label={text("客户端", "Client")}><RoutingSelect value={server.clients[0] ?? ""} options={[{ value: "", label: text("未选择", "Select a client") }, ...clients.map(client => ({ value: client.id, label: client.name }))]} onChange={event => patchServer(server, { clients: event.target.value ? [event.target.value as CategoryType] : [] })} /></RoutingField>
          : <Clients desktop selected={server.clients} onChange={items => patchServer(server, { clients: items })} />}
        <div className="flex flex-wrap items-center gap-2"><label><input type="checkbox" checked={server.enabled} onChange={event => patchServer(server, { enabled: event.target.checked })} /> {text("启用", "Enable")}</label>
          <Button variant="outline" size="sm" disabled={!status.canProbe} onClick={() => void probe(server)}>{text("检测工具", "Probe tools")}</Button>
          <Button variant="ghost" size="sm" onClick={() => edit({ servers: draft.servers.filter(item => item !== server) })}>{text("移除", "Remove")}</Button>
        </div>
      </div>; })}
    </Section>}
    {mode === "sync" && <Section title={text("同步到当前项目", "Sync to active project")}>
      <p className="text-xs text-text-secondary">{text("只修改受管区域，不覆盖其他内容。手改受管区域后会停止同步。请先保存并选择项目。", "Only the managed block changes. Manual edits inside that block stop sync. Save and select a project first.")}</p>
      {clients.slice(0, 2).map(client => <div key={client.id} className="flex flex-wrap items-center gap-2"><span className="flex-1">{client.name} · {client.id === "codex" ? "AGENTS.md" : "CLAUDE.md"}</span>
        <Button variant="outline" size="sm" disabled={dirty || !project} onClick={() => void sync(client.id, false)}>{text("预览写入", "Preview sync")}</Button>
        <Button variant="ghost" size="sm" disabled={dirty || !project} onClick={() => void sync(client.id, true)}>{text("预览撤回", "Preview removal")}</Button>
      </div>)}
      {preview && <div className="space-y-2"><p className="break-all">{preview.path}</p>
        {(["before", "after"] as const).map(field => <div key={field}><p>{field === "before" ? text("原受管内容", "Before") : text("新受管内容", "After")}</p><pre className="sr-code max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{preview[field] || "—"}</pre></div>)}
        <Button size="sm" disabled={preview.before === preview.after || dirty} onClick={() => void sync(preview.category, preview.remove, preview.token)}>{text("确认修改文件", "Apply to file")}</Button>
      </div>}
    </Section>}
    {confirm && <ConfirmDialog title={text("保存资源库更改？", "Save library changes?")} description={text("服务权限和作用域立即生效，删除项不可恢复。项目文件不会自动改写。", "Server permissions and scope take effect immediately. Deletions are final. Project files do not change automatically.")} confirmLabel={text("保存", "Save")} cancelLabel={text("取消", "Cancel")} busy={busy} onCancel={() => setConfirm(false)} onConfirm={() => void save()} />}
  </fieldset>;
}
