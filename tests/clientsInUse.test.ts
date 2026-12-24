import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/bridge";
import { isClientInUse, readRoutingOverview, splitByUse, useClientsInUse } from "@/lib/clientsInUse";
import { ROUTING_CATEGORIES } from "@/lib/clientCategories";
import type { CategoryOverview, ConnectionState, RoutingOverview } from "@/lib/routingOverview";
import type { CategoryType } from "@/types";

function client(categoryId: CategoryType, over: Partial<CategoryOverview> = {}, state: ConnectionState = "not_configured"): CategoryOverview {
  return {
    categoryId, running: false, endpoint: "http://127.0.0.1:1", keyCount: 0, enabledCount: 0, stops: [], primaryKey: null,
    configuredModel: null, configuredEffort: null, latest: null,
    connection: { state, reason: "missing", clientModel: null }, ...over,
  };
}
const overview = (categories: CategoryOverview[]): RoutingOverview => ({ capturedAt: 1, vaultLocked: false, categories });

afterEach(() => {
  vi.restoreAllMocks();
  useClientsInUse.setState({ ids: null });
});

describe("clients in use", () => {
  it("counts running, keyed or configured clients and nothing else", () => {
    expect(isClientInUse(client("codex", { running: true }))).toBe(true);
    // Key 都停用了也算在用：用户配置过它，不能因为暂停就从侧栏上消失。
    expect(isClientInUse(client("codex", { keyCount: 1, enabledCount: 0 }))).toBe(true);
    expect(isClientInUse(client("codex", {}, "configured"))).toBe(true);
    expect(isClientInUse(client("codex", {}, "needs_attention"))).toBe(true);
    expect(isClientInUse(client("codex", {}, "unknown"))).toBe(false);
    expect(isClientInUse(client("codex"))).toBe(false);
  });

  it("does not hide anything before the first read or when nothing is set up yet", () => {
    for (const ids of [null, new Set<CategoryType>()]) {
      expect(splitByUse(ROUTING_CATEGORIES, ids)).toEqual({ used: ROUTING_CATEGORIES, unused: [] });
    }
  });

  it("keeps the usual order inside both groups", () => {
    const { used, unused } = splitByUse(ROUTING_CATEGORIES, new Set<CategoryType>(["codex", "claude-cli"]));
    expect(used).toEqual(ROUTING_CATEGORIES.filter((id) => id === "claude-cli" || id === "codex"));
    expect([...used, ...unused].sort()).toEqual([...ROUTING_CATEGORIES].sort());
  });

  it("shares one read between the sidebar and the overview and publishes only real changes", async () => {
    const read = vi.spyOn(api, "routingOverview").mockResolvedValue(overview([client("codex", { keyCount: 1 }), client("pi")]));
    const changed = vi.fn();
    const stop = useClientsInUse.subscribe(changed);
    const [left, right] = await Promise.all([readRoutingOverview(), readRoutingOverview()]);
    expect(left).toBe(right);
    expect(read).toHaveBeenCalledTimes(1);
    expect([...useClientsInUse.getState().ids!]).toEqual(["codex"]);
    await readRoutingOverview();
    expect(read).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenCalledTimes(1);
    stop();
  });

  it("keeps the last grouping when a read fails and reads again next time", async () => {
    useClientsInUse.setState({ ids: new Set<CategoryType>(["codex"]) });
    const read = vi.spyOn(api, "routingOverview").mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(overview([client("pi", { running: true })]));
    await expect(readRoutingOverview()).rejects.toThrow("offline");
    expect([...useClientsInUse.getState().ids!]).toEqual(["codex"]);
    await readRoutingOverview();
    expect([...useClientsInUse.getState().ids!]).toEqual(["pi"]);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
