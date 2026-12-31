import { useState } from "react";
import { useStore } from "@/store";
import { api } from "@/lib/bridge";
import { diffLines } from "@/lib/workbench";
import type { HistoryPreview } from "@/lib/agentHub";
import { Button } from "./ui/Button";
import { InlineAlert } from "./ui/InlineAlert";
import { RoutingField, RoutingSelect } from "./routing/RoutingFields";
import { ConfirmDialog } from "./ui/ConfirmDialog";

export function ConfigHistory({ reload }: { reload: () => Promise<void> }) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const [names, setNames] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [scope, setScope] = useState("routing");
  const [preview, setPreview] = useState<HistoryPreview>();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const diff = preview && diffLines(preview.before, preview.after);
  const run = async (action: "save" | "list" | "preview" | "restore") => {
    if (busy) return;
    setBusy(true); setError(""); setNote(""); setConfirm(false); setPreview(undefined);
    try {
      if (action === "preview") { setPreview(await api.previewHistory(name, scope)); return; }
      const items = await api.configHistory(action, name, scope, preview?.token);
      setNames(items); setName(items[0] ?? "");
      setFailed(await api.historyFailed());
      if (action === "restore") { await reload(); setNote(text("已恢复。客户端文件请另行同步。", "Restored. Sync client files separately.")); }
      if (action === "save") setNote(text("已保存加密快照。", "Encrypted snapshot saved."));
    } catch (reason) { setError(String(reason)); } finally { setBusy(false); }
  };
  return <details className="space-y-3 py-2" onToggle={event => { if (event.currentTarget.open) void run("list"); }}>
    <summary className="cursor-pointer font-semibold">{text("本机快照与回滚", "Local snapshots and rollback")}</summary>
    {failed && <InlineAlert tone="warning">{text("最近的自动快照未能保存。请检查密钥库是否已解锁以及磁盘权限，再手动创建。", "Automatic snapshot failed. Unlock the vault, check disk permissions and create one manually.")}</InlineAlert>}
    <p className="text-xs leading-relaxed text-text-secondary">{text("保留最近 12 份，使用当前密钥库保护；更换主口令或保护方式后旧快照可能无法解开。不包含凭据、地址、请求头、MCP 授权或已删除 Key 的恢复。", "Last 12 snapshots, protected by the current vault. Changing the master password or protection may make older snapshots unreadable. No credentials, endpoints, headers, MCP permissions or deleted key recovery.")}</p>
    <fieldset disabled={busy} className="space-y-3">
      <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => void run("save")}>{text("创建快照", "Create snapshot")}</Button><Button size="sm" variant="ghost" onClick={() => void run("list")}>{text("刷新", "Refresh")}</Button></div>
      {names.length > 0 && <><div className="grid gap-2 sm:grid-cols-2">
        <RoutingField label={text("快照", "Snapshot")}><RoutingSelect value={name} options={names.map(value => ({ value, label: `${new Date(+value.split("-")[1]).toLocaleString()} · ${value.split("-")[2]}` }))} onChange={event => { setName(event.target.value); setPreview(undefined); }} /></RoutingField>
        <RoutingField label={text("恢复范围", "Scope")}><RoutingSelect value={scope} options={[{ value: "routing", label: text("策略与场景", "Policies and scenes") }, { value: "keys", label: text("Key 顺序、开关、模型和预算", "Key order, state, models and budgets") }, { value: "library", label: text("资源、记忆与项目", "Resources, memory and projects") }]} onChange={event => { setScope(event.target.value); setPreview(undefined); }} /></RoutingField>
      </div><Button variant="outline" size="sm" onClick={() => void run("preview")}>{text("比较当前配置", "Compare to current")}</Button></>}
      {preview && <><pre className="sr-code max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{diff || text("无差异", "No changes")}</pre>
        <Button size="sm" disabled={!diff} onClick={() => setConfirm(true)}>{text("恢复所选范围", "Restore selection")}</Button></>}
    </fieldset>
    {error && <InlineAlert tone="danger">{error}</InlineAlert>}{note && <InlineAlert tone="success">{note}</InlineAlert>}
    {confirm && <ConfirmDialog title={text("确认恢复？", "Restore snapshot?")} description={text("将先保存当前状态。仅替换预览范围，不修改客户端文件。", "The current state will be saved first. Only the previewed scope changes, not client files.")} cancelLabel={text("取消", "Cancel")} confirmLabel={text("恢复", "Restore")} busy={busy} onCancel={() => setConfirm(false)} onConfirm={() => void run("restore")} />}
  </details>;
}
