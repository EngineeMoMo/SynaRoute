import { api } from "./bridge";
import { codexAgentSessions, SESSION_LIMIT, type AgentSessionFilters, type AgentSessionList, type SessionClient, type SessionClientTab } from "./agentSessions";
import { defaultSessionFilters } from "./codexSessionBrowser";

export type CachedSessions = AgentSessionList & { total: number; signature: string };
type Snapshot = { lists: Partial<Record<SessionClient, CachedSessions>>; loading: Partial<Record<SessionClient, boolean>>; errors: Partial<Record<SessionClient, string>> };
export const sessionView = { client: "all" as SessionClientTab, query: "" };
export const querySignature = (filters: AgentSessionFilters) => JSON.stringify([filters.query.trim(), filters.archive]);

export async function loadClientSessions(client: SessionClient, filters: AgentSessionFilters, refresh: boolean): Promise<CachedSessions> {
  if (client !== "codex") {
    const result = await api.listAgentSessions(client);
    return { ...result, total: result.rows.length, signature: "" };
  }
  const rows: CachedSessions["rows"] = [];
  const warnings = new Set<string>();
  let total = 0;
  for (let page = 0; page < SESSION_LIMIT / 100; page += 1) {
    const result = await api.listCodexSessions({ ...defaultSessionFilters, query: filters.query.trim(), archive: filters.archive,
      grouping: "time", page, pageSize: 100, refresh: refresh && page === 0 });
    total = result.page?.filteredTotal ?? result.rows.length;
    rows.push(...codexAgentSessions(result.rows));
    const missed = result.unreadable + result.pathRejected + (result.stats.metadataFailures ?? 0);
    if (missed) warnings.add(`Codex: ${missed} unreadable session files / metadata sources`);
    if (!result.rows.length || rows.length >= total) break;
  }
  return { rows, total, warnings: [...warnings], signature: querySignature(filters) };
}

export function createSessionStore(loader = loadClientSessions) {
  let state: Snapshot = { lists: {}, loading: {}, errors: {} };
  const listeners = new Set<() => void>();
  const requests = new Map<SessionClient, number>();
  const pending = new Map<SessionClient, string>();
  const publish = (next: Snapshot) => { state = next; listeners.forEach((listener) => listener()); };
  return {
    snapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async load(clients: SessionClient[], filters: AgentSessionFilters, refresh = false) {
      await Promise.all(clients.map(async (client) => {
        const signature = client === "codex" ? querySignature(filters) : "";
        if (!refresh && (pending.get(client) === signature || (!pending.has(client) && state.lists[client]?.signature === signature && !state.errors[client]))) return;
        const request = (requests.get(client) ?? 0) + 1;
        requests.set(client, request); pending.set(client, signature);
        publish({ ...state, loading: { ...state.loading, [client]: true } });
        try {
          const result = await loader(client, filters, refresh);
          if (requests.get(client) !== request) return;
          publish({ ...state, lists: { ...state.lists, [client]: result }, errors: { ...state.errors, [client]: undefined } });
        } catch (error) {
          if (requests.get(client) === request) publish({ ...state, errors: { ...state.errors, [client]: String(error) } });
        } finally {
          if (requests.get(client) === request) {
            pending.delete(client);
            publish({ ...state, loading: { ...state.loading, [client]: false } });
          }
        }
      }));
    },
  };
}

export const agentSessionStore = createSessionStore();
