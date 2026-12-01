import { useMemo, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { defaultAgentFilters, filterAgentSessions, groupAgentSessions, resumeInProject, sessionClientName, GROUP_PREVIEW, SESSION_LIMIT, type AgentSession, type AgentSessionFilters } from "@/lib/agentSessions";
import { useT } from "@/lib/useT";
import { formatRelativeTime } from "@/lib/utils";
import { Button } from "./ui/Button";

export function AgentSessionBrowser({ rows, disabled, onCopy, onDelete, filters = defaultAgentFilters, onFilters, total, loading = false, failed = false }: {
  rows: AgentSession[]; disabled: boolean; onCopy: (text: string) => Promise<void>;
  onDelete: (row: AgentSession) => void; filters?: AgentSessionFilters; onFilters?: (filters: AgentSessionFilters) => void;
  total?: number; loading?: boolean; failed?: boolean;
}) {
  const t = useT();
  const [byProject, setByProject] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, "copied" | "copyFailed">>({});
  const filtered = useMemo(() => filterAgentSessions(rows, filters), [rows, filters]);
  const shown = filtered.slice(0, SESSION_LIMIT);
  const groups = groupAgentSessions(shown, byProject);
  const count = Math.max(total ?? filtered.length, filtered.length);
  const searching = filters.query.trim().length > 0;
  const change = <Key extends keyof AgentSessionFilters>(key: Key, value: AgentSessionFilters[Key]) => onFilters?.({ ...filters, [key]: value });
  const copy = async (row: AgentSession) => {
    const command = resumeInProject(row);
    if (!command) return;
    try { await onCopy(command); setFeedback((old) => ({ ...old, [row.key]: "copied" })); }
    catch { setFeedback((old) => ({ ...old, [row.key]: "copyFailed" })); }
  };
  const control = "rounded-control border border-border bg-surface px-3 py-2 text-sm text-text-primary";
  return <section className="space-y-3" aria-label={t("agents.title")} aria-busy={loading}>
    <div className="flex flex-wrap items-center gap-2">
      <input className={`${control} min-w-48 flex-1`} aria-label={t("agents.search")} placeholder={t("agents.search")}
        value={filters.query} onChange={(event) => change("query", event.target.value)} />
      <select className={control} aria-label={t("sessions.archiveFilter")} value={filters.archive}
        onChange={(event) => change("archive", event.target.value as AgentSessionFilters["archive"])}>
        <option value="all">{t("agents.allArchive")}</option><option value="active">{t("agents.active")}</option><option value="archived">{t("sessions.archived")}</option>
      </select>
      <select className={control} aria-label={t("agents.surface")} value={filters.surface}
        onChange={(event) => change("surface", event.target.value as AgentSessionFilters["surface"])}>
        <option value="all">{t("agents.allSurfaces")}</option><option value="cli">CLI / Codex</option><option value="desktop">Claude Desktop</option>
      </select>
      <select className={control} aria-label={t("sessions.grouping")} value={byProject ? "project" : "time"} onChange={(event) => setByProject(event.target.value === "project")}>
        <option value="project">{t("sessions.group.project")}</option><option value="time">{t("sessions.group.time")}</option>
      </select>
    </div>
    <p className="text-xs text-text-muted" role="status">{loading ? t("common.loading") : t("sessions.filtered", { n: shown.length, total: count })}</p>
    {count > SESSION_LIMIT && <p className="text-xs text-text-secondary">{t("agents.limit", { n: SESSION_LIMIT, total: count })}</p>}
    {!shown.length && !loading && <div className="rounded-card border border-dashed border-border p-8 text-center text-sm text-text-muted">
      <p>{t(failed ? "agents.loadFailed" : searching ? "agents.noMatches" : "agents.empty")}</p>
      {searching && <Button variant="outline" size="sm" onClick={() => change("query", "")}>{t("agents.clearSearch")}</Button>}
    </div>}
    {groups.filter((group) => group.rows.length).map((group) => {
      const visible = !byProject || searching || expanded[group.key] ? group.rows : group.rows.slice(0, GROUP_PREVIEW);
      return <section key={group.key} className="overflow-hidden rounded-card border border-border">
        {byProject && <h2 className="break-all border-b border-border bg-surface-hover px-4 py-3 text-sm font-medium text-text-primary">{group.label || t("sessions.unknownProject")} <span className="text-text-muted">({group.rows.length})</span></h2>}
        <ul className="divide-y divide-border">
          {visible.map((row) => {
            const validTime = row.updatedAtMs > 0 && Number.isFinite(new Date(row.updatedAtMs).valueOf());
            return <li key={row.key} className="flex flex-wrap items-center gap-4 bg-surface px-4 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-control bg-surface-hover px-2 py-0.5 text-xs text-text-secondary">{sessionClientName(row)}</span>
                  {row.archived && <span className="text-xs text-text-muted">{t("sessions.archived")}</span>}
                  <time className="text-xs text-text-muted" dateTime={validTime ? new Date(row.updatedAtMs).toISOString() : undefined} title={validTime ? new Date(row.updatedAtMs).toLocaleString() : undefined}>{formatRelativeTime(validTime ? row.updatedAtMs : 0, t)}</time>
                </div>
                <p className="mt-1 break-words text-sm font-medium text-text-primary">{row.title || row.id}</p>
                <p className="mt-1 truncate text-xs text-text-muted" title={row.cwd}>{row.cwd || t("sessions.unknownProject")}</p>
                <details className="mt-1 text-xs text-text-muted"><summary className="cursor-pointer">{t("agents.details")}</summary>
                  <p className="mt-1 break-all">ID: {row.id}</p><p className="mt-1 break-all">{row.path}</p>
                  {row.resumeCommand && <code className="mt-1 block break-all">{resumeInProject(row)}</code>}
                </details>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" disabled={disabled || !row.resumeCommand} title={t("agents.resumeHint")}
                  onClick={() => void copy(row)}><Copy size={14} />{t(feedback[row.key] ? `sessions.${feedback[row.key]}` : "agents.copyResume")}</Button>
                <Button variant="ghost" size="sm" disabled={disabled}
                  aria-label={`${t("sessions.delete")}: ${row.title || row.id}`} onClick={() => onDelete(row)}><Trash2 size={14} />{t("sessions.delete")}</Button>
              </div>
            </li>;
          })}
        </ul>
        {visible.length < group.rows.length && <Button variant="ghost" size="sm" onClick={() => setExpanded((old) => ({ ...old, [group.key]: true }))}>{t("agents.showMore", { n: group.rows.length - visible.length })}</Button>}
      </section>;
    })}
  </section>;
}
