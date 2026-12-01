import { describe, expect, it, vi } from "vitest";
import { createSessionStore, loadClientSessions, querySignature, type CachedSessions } from "@/lib/agentSessionStore";
import { defaultAgentFilters } from "@/lib/agentSessions";
import { api } from "@/lib/bridge";
import { mockCodexSessions } from "@/lib/mockData.sessions";

const empty = (query = ""): CachedSessions => ({ rows: [], warnings: [], total: 0, signature: query });
const later = () => {
  let resolve!: (value: CachedSessions) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<CachedSessions>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

describe("session list loading", () => {
  it("loads clients on demand and reuses successful lists on tab switches", async () => {
    const load = vi.fn(async () => empty());
    const store = createSessionStore(load);
    await store.load(["claude"], defaultAgentFilters);
    await store.load(["grok"], defaultAgentFilters);
    await store.load(["claude"], { ...defaultAgentFilters, query: "local search" });
    expect(load.mock.calls).toHaveLength(2);
    await store.load(["claude"], defaultAgentFilters, true);
    expect(load.mock.calls).toHaveLength(3);
  });

  it("keeps successful lists when another client fails and retries only that client", async () => {
    const load = vi.fn(async (client: string) => { if (client === "grok") throw new Error("unreadable"); return empty(); });
    const store = createSessionStore(load);
    await store.load(["claude", "grok"], defaultAgentFilters);
    expect(store.snapshot().lists.claude).toBeDefined();
    expect(store.snapshot().errors.grok).toContain("unreadable");
    load.mockImplementation(async () => empty());
    await store.load(["grok"], defaultAgentFilters, true);
    expect(store.snapshot().errors.grok).toBeUndefined();
    expect(load.mock.calls.map((call) => call[0])).toEqual(["claude", "grok", "grok"]);
  });

  it("does not let an older search overwrite a newer one, including a return to a cached query", async () => {
    const first = later(); const second = later();
    const initial = empty(querySignature(defaultAgentFilters));
    const load = vi.fn().mockResolvedValueOnce(initial).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const store = createSessionStore(load);
    await store.load(["codex"], defaultAgentFilters);
    const oldRequest = store.load(["codex"], { ...defaultAgentFilters, query: "old" });
    const newRequest = store.load(["codex"], defaultAgentFilters);
    second.resolve({ ...initial, total: 7 }); await newRequest;
    first.resolve({ ...empty("old"), total: 100 }); await oldRequest;
    expect(store.snapshot().lists.codex?.total).toBe(7);
    expect(store.snapshot().loading.codex).toBe(false);
  });

  it("fetches Codex in 100-row pages, stops at 300 and preserves the real total", async () => {
    const data = mockCodexSessions();
    const call = vi.spyOn(api, "listCodexSessions").mockImplementation(async (query) => ({
      ...data, rows: Array.from({ length: 100 }, (_, index) => ({ ...data.rows[0], relPath: `${query?.page}-${index}` })),
      page: { filteredTotal: 900, page: query!.page, pageSize: 100, providerCounts: {}, retainedSelection: [] },
    }));
    try {
      const result = await loadClientSessions("codex", { ...defaultAgentFilters, query: "needle", archive: "archived" }, true);
      expect(result.total).toBe(900); expect(result.rows).toHaveLength(300);
      expect(call.mock.calls.map(([query]) => [query?.page, query?.pageSize, query?.query, query?.refresh])).toEqual([[0,100,"needle",true],[1,100,"needle",false],[2,100,"needle",false]]);
      expect(call.mock.calls[0][0]?.archive).toBe("archived");
    } finally { call.mockRestore(); }
  });
});
