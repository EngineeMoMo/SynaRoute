import { describe, expect, it } from "vitest";
import { changeEndpoint, defaultAdvanced, groupBills, localEndpoint, serverActions, type Bill, type Server } from "../src/lib/agentHub";
import { defaultRoutingPolicy, samePolicy } from "../src/lib/routingPolicies";

const row: Bill = { category: "codex", session: "id", keyId: "provider", model: "model", requests: 1, failovers: 1,
  usage: { input: 40, output: 5, cacheRead: 40, cacheCreation: 20 }, costNano: 5000, savingsNano: 80, missing: 0, unpriced: 0, updatedAt: 1 };

describe("agent hub", () => {
  const http: Server = { name: "test", url: localEndpoint, enabled: true, clients: ["codex", "claude-cli"], tools: ["read"], project: "here" };
  it("does not carry tool permissions to another endpoint or multiple clients to stdio", () => {
    expect(changeEndpoint(http, http.url)).toBe(http);
    expect(changeEndpoint(http, "stdio")).toMatchObject({ clients: [], tools: [], enabled: false });
    expect(changeEndpoint(http, "http://127.0.0.1:8001/mcp")).toMatchObject({ tools: [], enabled: false });
  });
  it("requires a saved, active server and checks the running state only for stdio", () => {
    const local = changeEndpoint(http, "stdio");
    expect(serverActions(local, "here", false)).toMatchObject({ canProbe: false, canStart: false });
    expect(serverActions(local, "here", false, [])).toMatchObject({ canProbe: false, canStart: true });
    expect(serverActions(local, "here", false, ["test"])).toMatchObject({ canProbe: true, canStart: false });
    expect(serverActions(local, "here", true, ["test"]).canProbe).toBe(false);
    expect(serverActions(local, "other", false, []).canStart).toBe(false);
    expect(serverActions(http, "other", false).canProbe).toBe(false);
    expect(serverActions(http, "here", false).canProbe).toBe(true);
  });
  it("keeps older policies opt-in and detects advanced edits", () => {
    const current = defaultRoutingPolicy();
    expect(current.advanced).toBeUndefined();
    const advanced = defaultAdvanced();
    expect(advanced.strategy).toBe("order");
    expect(advanced.sessions || advanced.restoreContacts || advanced.persistCache).toBe(false);
    expect(samePolicy(current, { ...current, advanced: { ...advanced, strategy: "pace" } })).toBe(false);
  });
  it("combines keys by session but never combines clients", () => {
    const result = groupBills([row, { ...row, keyId: "second", unpriced: 1, costNano: 0, savingsNano: 0 }, { ...row, category: "claude-cli" }]);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ requests: 2, failovers: 2, unknown: 1, input: 200, output: 10, cost: 5000, savings: 80, hit: 0.4 });
  });
  it("does not treat missing prices and missing tokens as free", () => {
    const result = groupBills([{ ...row, missing: 1, usage: { input: 0, output: 0 } }]);
    expect(result[0]).toMatchObject({ hit: null, cost: null, savings: null });
  });
});
