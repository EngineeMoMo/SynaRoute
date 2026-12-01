import type { CodexSessionRow } from "@/types";
import { isInternalSession, normalizeProjectPath } from "./codexSessionBrowser";

export type AgentClient = "claude" | "grok";
export type SessionClient = "codex" | AgentClient;
export type SessionClientTab = "codex" | AgentClient | "all";
export const SESSION_CLIENTS: SessionClient[] = ["codex", "claude"];
export const SESSION_LIMIT = 300;
export const GROUP_PREVIEW = 5;
export type AgentSession = {
  key: string;
  client: Exclude<SessionClientTab, "all">;
  surface: "cli" | "desktop";
  id: string;
  title: string;
  cwd: string;
  updatedAtMs: number;
  archived: boolean;
  path: string;
  resumeCommand: string | null;
  databaseOnly?: boolean;
};
export type AgentSessionList = { rows: AgentSession[]; warnings: string[] };
export type AgentSessionFilters = { query: string; archive: "all" | "active" | "archived"; surface: "all" | "cli" | "desktop" };
export const defaultAgentFilters: AgentSessionFilters = { query: "", archive: "all", surface: "all" };

export function sessionClientName(row: Pick<AgentSession, "client" | "surface">): string {
  return row.client === "claude" ? row.surface === "desktop" ? "Claude Desktop" : "Claude Code"
    : row.client === "grok" ? "Grok" : "Codex";
}

export function codexAgentSessions(rows: CodexSessionRow[]): AgentSession[] {
  return rows.filter((row) => !isInternalSession(row)).map((row) => ({
    key: `codex:${row.relPath}`, client: "codex", surface: "cli", id: row.threadId,
    title: row.title, cwd: row.cwd, updatedAtMs: Date.parse(row.updatedAt || row.timestamp) || 0,
    archived: row.archived, path: row.relPath, databaseOnly: row.databaseOnly,
    resumeCommand: /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(row.threadId) ? `codex resume ${row.threadId}` : null,
  }));
}

export function resumeInProject(row: AgentSession, windows = typeof navigator !== "undefined" && /Win/i.test(navigator.platform)): string | null {
  if (!row.resumeCommand) return null;
  if (!row.cwd) return row.resumeCommand;
  const quoted = windows ? `'${row.cwd.replace(/'/g, "''")}'` : `'${row.cwd.replace(/'/g, "'\\''")}'`;
  return windows ? `Set-Location -LiteralPath ${quoted}; if ($?) { ${row.resumeCommand} }`
    : `cd -- ${quoted} && ${row.resumeCommand}`;
}

export function filterAgentSessions(rows: AgentSession[], filters: AgentSessionFilters): AgentSession[] {
  const terms = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (filters.archive !== "all" && row.archived !== (filters.archive === "archived")) return false;
    if (filters.surface !== "all" && row.surface !== filters.surface) return false;
    const text = [row.title, row.id, row.cwd, sessionClientName(row)].join(" ").replace(/\\/g, "/").toLowerCase();
    return terms.every((term) => text.includes(term.replace(/\\/g, "/")));
  }).sort((left, right) => right.updatedAtMs - left.updatedAtMs || left.key.localeCompare(right.key));
}

export function groupAgentSessions(rows: AgentSession[], byProject: boolean): { key: string; label: string; rows: AgentSession[] }[] {
  if (!byProject) return [{ key: "time", label: "", rows }];
  const groups = new Map<string, { key: string; label: string; rows: AgentSession[] }>();
  for (const row of rows) {
    const key = normalizeProjectPath(row.cwd);
    const group = groups.get(key) ?? { key, label: row.cwd, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
}
