import { useMemo, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { defaultAgentFilters, filterAgentSessions, groupAgentSessions, resumeInProject, sessionClientName, GROUP_PREVIEW, SESSION_LIMIT, type AgentSession, type AgentSessionFilters } from "@/lib/agentSessions";
import { displayProjectPath } from "@/lib/codexSessionBrowser";
import { useT } from "@/lib/useT";
import { formatRelativeTime } from "@/lib/utils";
import { Button } from "./ui/Button";
import { Meta } from "./ui/Meta";

const control = "sr-control h-9 px-2 text-xs";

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
  return <section aria-label={t("agents.title")} aria-busy={loading}>
    <div className="flex flex-wrap items-center gap-2">
      <input className="sr-control h-9 min-w-48 flex-1 px-2.5" aria-label={t("agents.search")} placeholder={t("agents.search")}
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
    <p className="py-3 text-xs text-text-secondary" role="status">
      {loading ? t("common.loading") : count > SESSION_LIMIT ? t("agents.limit", { n: SESSION_LIMIT, total: count }) : t("sessions.filtered", { n: shown.length, total: count })}
    </p>
    {!shown.length && !loading && <div className="sr-group space-y-3 px-4 py-3.5">
      <p>{t(failed ? "agents.loadFailed" : searching ? "agents.noMatches" : "agents.empty")}</p>
      {searching && <Button variant="outline" size="sm" onClick={() => change("query", "")}>{t("agents.clearSearch")}</Button>}
    </div>}
    {groups.filter((group) => group.rows.length).map((group) => {
      const visible = !byProject || searching || expanded[group.key] ? group.rows : group.rows.slice(0, GROUP_PREVIEW);
      return <section key={group.key} className={byProject ? "sr-section" : undefined}>
        {byProject && <div className="mb-2 flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h2 className="sr-section__title break-words">{folderName(group.label) || t("sessions.unknownProject")}</h2>
          {group.label && <p className="break-all text-xs text-text-secondary">{displayProjectPath(group.label)}</p>}
        </div>}
        <div className="sr-group min-w-0 px-4 py-0.5">
          <ul className="sr-rows">
            {visible.map((row) => {
              const validTime = row.updatedAtMs > 0 && Number.isFinite(new Date(row.updatedAtMs).valueOf());
              return <li key={row.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="break-words">{row.title || row.id}</p>
                  <Meta items={[
                    sessionClientName(row),
                    <time key="time" dateTime={validTime ? new Date(row.updatedAtMs).toISOString() : undefined} title={validTime ? new Date(row.updatedAtMs).toLocaleString() : undefined}>{formatRelativeTime(validTime ? row.updatedAtMs : 0, t)}</time>,
                    row.archived && t("sessions.archived"),
                    !byProject && (row.cwd || t("sessions.unknownProject")),
                  ]} />
                  <details className="mt-0.5 text-xs leading-relaxed text-text-secondary"><summary className="w-fit cursor-pointer hover:text-text-primary">{t("agents.details")}</summary>
                    <p className="mt-1 break-all">ID: {row.id}</p><p className="break-all">{row.path}</p>
                    {row.resumeCommand && <code className="mt-1 block break-all">{resumeInProject(row)}</code>}
                  </details>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button variant="outline" size="sm" disabled={disabled || !row.resumeCommand} title={t("agents.resumeHint")}
                    onClick={() => void copy(row)}><Copy size={14} aria-hidden />{t(feedback[row.key] ? `sessions.${feedback[row.key]}` : "agents.copyResume")}</Button>
                  <Button variant="ghost" size="sm" disabled={disabled}
                    aria-label={`${t("sessions.delete")}: ${row.title || row.id}`} onClick={() => onDelete(row)}><Trash2 size={14} aria-hidden />{t("sessions.delete")}</Button>
                </div>
              </li>;
            })}
          </ul>
          {visible.length < group.rows.length && <button type="button" className="w-full border-t border-border py-2.5 text-left text-xs text-primary underline-offset-4 hover:underline" onClick={() => setExpanded((old) => ({ ...old, [group.key]: true }))}>{t("agents.showMore", { n: group.rows.length - visible.length })}</button>}
        </div>
      </section>;
    })}
  </section>;
}

/** 路径的最后一段：完整路径写在它下面。 */
function folderName(path: string): string {
  return displayProjectPath(path).replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
}
