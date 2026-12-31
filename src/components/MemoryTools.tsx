import { useMemo, useState } from "react";
import { api } from "@/lib/bridge";
import { defaultSessionFilters } from "@/lib/codexSessionBrowser";
import { diffLines, memoryCandidates, similarMemories } from "@/lib/workbench";
import { useStore } from "@/store";
import type { Catalog, Entry } from "@/lib/agentHub";
import { Button } from "./ui/Button";
import { InlineAlert } from "./ui/InlineAlert";
import { RoutingSelect } from "./routing/RoutingFields";

export function MemoryHistory({ entry, restore }: { entry: Entry; restore: (content: Pick<Entry, "title" | "markdown">) => void }) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const [data, setData] = useState<Awaited<ReturnType<typeof api.memoryHistory>>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const read = async () => {
    setBusy(true); setData(undefined); setError("");
    try { setData(await api.memoryHistory(entry.id)); }
    catch (reason) { setError(String(reason)); } finally { setBusy(false); }
  };
  return <div className="space-y-2 text-xs">
    <Button size="sm" variant="outline" disabled={busy} onClick={() => void read()}>{text("查看历史版本", "View version history")}</Button>
    {error && <InlineAlert tone="danger">{error}</InlineAlert>}
    {data && data.skipped > 0 && <InlineAlert tone="warning">{text("不可读的快照已跳过：", "Unreadable snapshots skipped: ")}{data.skipped}</InlineAlert>}
    {data?.versions.length === 0 && <p>{text("保留的快照中没有此记忆。", "No version found in retained snapshots.")}</p>}
    {data?.versions.map(({ name, content }) => {
      const diff = diffLines({ title: entry.title, markdown: entry.markdown }, content);
      return <details key={name} className="space-y-2"><summary className="cursor-pointer">{new Date(+name.split("-")[1]).toLocaleString()} · {content.title}</summary>
        <pre className="sr-code max-h-40 overflow-auto whitespace-pre-wrap break-all">{diff || text("与草稿相同", "Same as draft")}</pre>
        {!!diff && <Button size="sm" variant="outline" onClick={() => restore(content)}>{text("仅恢复标题和正文到草稿", "Restore title and text to draft only")}</Button>}
      </details>;
    })}
  </div>;
}

export function MemoryTools({ catalog, edit }: { catalog: Catalog; edit: (entries: Entry[]) => void }) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const [sessions, setSessions] = useState<{ value: string; label: string }[]>([]);
  const [selected, setSelected] = useState("");
  const [candidates, setCandidates] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState(false);
  const entries = catalog.entries;
  const relevant = useMemo(() => entries.filter(entry => !entry.archived && (!entry.project || entry.project === catalog.activeProject)), [entries, catalog.activeProject]);
  const matches = useMemo(() => review ? similarMemories(relevant) : [], [review, relevant]);
  const expired = relevant.filter(item => item.kind === "memory" && item.expires && item.expires <= Date.now());
  const tokens = useMemo(() => {
    const encoder = new TextEncoder();
    return relevant.filter(item => item.kind === "memory").reduce((sum, item) => sum + Math.ceil(encoder.encode(item.markdown).length / 3), 0);
  }, [relevant]);
  const read = async (list: boolean) => {
    setBusy(true); setError(""); setCandidates(undefined);
    try {
      if (list) {
        const page = await api.listCodexSessions({ ...defaultSessionFilters, grouping: "time", page: 0, pageSize: 100 });
        const choices = page.rows.filter(row => !row.databaseOnly && !row.internal).map(row => ({ value: row.relPath, label: row.title || row.threadId }));
        setSessions(choices); setSelected(choices[0]?.value ?? "");
        if (!choices.length) setError(text("没有可读取的会话", "No readable sessions"));
      } else setCandidates(memoryCandidates((await api.memorySource(selected)).join("\n")).filter(text => !relevant.some(entry => entry.kind === "memory" && entry.markdown.trim() === text)));
    } catch (reason) { setError(String(reason)); } finally { setBusy(false); }
  };
  const add = (markdown: string) => {
    edit([{ id: crypto.randomUUID(), kind: "memory", title: markdown.slice(0, 36), markdown, clients: ["codex"], project: catalog.activeProject, archived: false, pinned: false }, ...entries]);
    setCandidates(candidates?.filter(item => item !== markdown));
  };
  return <div className="space-y-2 text-xs">
    <p>{text("当前作用域记忆约", "Memory in scope: about")} {tokens.toLocaleString()} Token · {text("历史与差异：设置 → 本机快照", "History and changes: Settings → Local snapshots")}</p>
    {expired.length > 0 && <InlineAlert tone="warning">{text("已到复查日期，归档前仍会同步：", "Review due; still synced until archived: ")}{expired.map(item => item.title).join(", ")}</InlineAlert>}
    <details onToggle={event => setReview(event.currentTarget.open)} className="space-y-2">
      <summary className="cursor-pointer font-semibold">{text("合并相似记忆与检查冲突", "Merge similar memories and review conflicts")}</summary>
      {!matches.length && <p>{text("未发现相似项目", "No matches")}</p>}
      {matches.map(({ first, second, conflict }) => <div key={`${first.id}:${second.id}`} className="space-y-2 break-all border-t border-border pt-2">
        <p>{first.title} ↔ {second.title} · {conflict ? text("同名内容不同，需人工检查", "Same title, different content; review first") : text("可能重复", "Possible duplicate")}</p>
        <pre className="sr-code max-h-36 overflow-auto whitespace-pre-wrap">{diffLines(first.markdown, second.markdown) || first.markdown}</pre>
        {first.project === second.project && first.clients.slice().sort().join() === second.clients.slice().sort().join() && <Button size="sm" variant="outline" onClick={() => edit(entries.map(item => item === first ? { ...item, markdown: [...new Set([first.markdown, second.markdown])].join("\n\n") } : item === second ? { ...item, archived: true } : item))}>{text("合入第一条，归档第二条（草稿）", "Merge into first and archive second (draft)")}</Button>}
      </div>)}
    </details>
    <details className="space-y-2"><summary className="cursor-pointer font-semibold">{text("从选定的 Codex 会话提取偏好", "Extract preferences from a Codex session")}</summary>
      <p className="text-text-secondary">{text("仅读本机选定会话的用户消息，按关键词生成候选，不调用模型。先核对内容，不要保存敏感信息。", "Local user messages only. Keyword matching, no model calls. Check for sensitive information before saving.")}</p>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void read(true)}>{text("列出最近会话", "List recent sessions")}</Button>
      {!!sessions.length && <><RoutingSelect aria-label="Codex" value={selected} options={sessions} disabled={busy} onChange={event => { setSelected(event.target.value); setCandidates(undefined); }} /><Button size="sm" disabled={busy || !selected} onClick={() => void read(false)}>{text("提取候选", "Find candidates")}</Button></>}
      {error && <InlineAlert tone="danger">{error}</InlineAlert>}
      {candidates?.length === 0 && <p>{text("没有更多候选", "No further suggestions")}</p>}
      {candidates?.map(item => <div key={item} className="flex items-center gap-2"><span className="min-w-0 flex-1 break-all">{item}</span><Button size="sm" variant="outline" onClick={() => add(item)}>{text("加入草稿", "Add to draft")}</Button></div>)}
    </details>
  </div>;
}
