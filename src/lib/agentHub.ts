import type { CategoryType, TokenUsage } from "@/types";

export const strategies = ["order", "rotate", "usage", "smart", "pace", "dynamic"] as const;
export type Strategy = typeof strategies[number];
export interface Profile {
  alerts?: number[];
  adaptive?: boolean;
  capacity: number;
  hours: number;
  resetAt: number;
  cacheMinutes: number;
  inferWrite: boolean;
  gemini: boolean;
}
export interface Extension { id: string; modelPrefix: string; keyId: string; effect: "prefer" | "defer" | "observe"; enabled: boolean }
export interface Advanced {
  strategy: Strategy;
  profiles: Record<string, Profile>;
  persistCache: boolean;
  sessions: boolean;
  restoreContacts: boolean;
  extensions: Extension[];
}
export function defaultAdvanced(): Advanced {
  return { strategy: "order", profiles: {}, persistCache: false, sessions: false, restoreContacts: false, extensions: [] };
}
export function defaultProfile(): Profile {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return { capacity: 0, hours: 24, resetAt: midnight.getTime(), cacheMinutes: 0, inferWrite: false, gemini: false };
}
export interface Bill {
  project?: string | null;
  day?: string;
  interrupted?: number;
  cancelled?: number;
  attemptsFailed?: number;
  retryNano?: number;
  retryUnknown?: number;
  category: CategoryType;
  session: string;
  keyId: string;
  model: string;
  requests: number;
  failovers: number;
  usage: TokenUsage;
  costNano: number;
  savingsNano: number;
  missing: number;
  unpriced: number;
  updatedAt: number;
}
export interface Report {
  projects?: Record<string, string>;
  writeFailed?: boolean;
  rows: Bill[];
  windows: Record<string, { used: number; reset: number; since?: number; samples?: number; last?: number; baseline?: number }>;
  observations: Record<string, number>;
}
export const kinds = ["instruction", "rule", "memory", "agent", "command", "hook"] as const;
export interface Entry {
  expires?: number;
  id: string;
  title: string;
  kind: typeof kinds[number];
  markdown: string;
  project: string | null;
  clients: CategoryType[];
  archived: boolean;
  pinned: boolean;
}
export interface Server {
  limits?: { parallel: number; seconds: number; confirm: boolean };
  name: string;
  url: string;
  enabled: boolean;
  clients: CategoryType[];
  tools: string[];
  project: string | null;
}
export const localEndpoint = "http://127.0.0.1:8000/mcp";
export function changeEndpoint(server: Server, url: string): Server {
  if (url === server.url) return server;
  const clients = url === "stdio" && server.clients.length > 1 ? [] : server.clients;
  return { ...server, url, clients, tools: [], enabled: false };
}
export function serverActions(server: Server, project: string | null, dirty: boolean, running?: string[]) {
  const local = server.url === "stdio";
  const active = !server.project || server.project === project;
  const started = local && running?.includes(server.name);
  return { active, started, canProbe: !dirty && active && (!local || !!started),
    canStart: !dirty && active && local && started === false };
}
export interface Workspace { path: string; scene: string | null; skills: string[]; budgetCents: number }
export interface Catalog { revision: number; activeProject: string | null; entries: Entry[]; servers: Server[]; workspaces?: Workspace[] }
export interface ServerStats { calls: number; active: number; successes: number; totalMs: number; lastAt: number; lastError: string | null; errorAt: number | null; changed: boolean }
export interface RouteOption { id: string; real: string; rank: number | null; flags: string[]; remaining: number | null; forecast: number | null; estimate: number | null }
export interface Simulation {
  saved: RouteOption[]; draft: RouteOption[];
  latest: { at: number; model: string; strategy: Strategy; continuation: boolean; candidates: string[]; served: string | null; failures: number } | null;
}
export interface HistoryPreview { before: unknown; after: unknown; token: string }
export interface Change { path: string; before: string; after: string; token: string }

export function groupBills(rows: Bill[]) {
  const groups = new Map<string, Bill[]>();
  for (const row of rows) {
    const id = `${row.category}:${row.project ?? ""}:${row.session}`;
    const group = groups.get(id);
    if (group) group.push(row); else groups.set(id, [row]);
  }
  return Array.from(groups, ([id, parts]) => {
    const sum = (read: (part: Bill) => number) => parts.reduce((total, part) => total + read(part), 0);
    const cached = sum(part => part.usage.cacheRead ?? 0);
    const input = sum(part => part.usage.input + (part.usage.cacheCreation ?? 0)) + cached;
    const requests = sum(part => part.requests + (part.attemptsFailed ?? 0));
    const unknown = sum(part => part.unpriced + part.missing);
    return { id, parts, requests, unknown, input, output: sum(part => part.usage.output),
      hit: input ? cached / input : null, failovers: sum(part => part.failovers),
      cost: requests > unknown ? sum(part => part.costNano) : null,
      savings: requests > unknown ? sum(part => part.savingsNano) : null };
  });
}
