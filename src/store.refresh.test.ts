import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStore } from "./store";
import { api } from "./lib/bridge";
import type { ProviderKey } from "./types";

beforeEach(() => {
  useStore.setState({ activeCategory: "codex", keys: [], loading: false });
  vi.spyOn(api, "getProxyState").mockResolvedValue({ categoryId: "codex", status: "stopped", port: null });
  vi.spyOn(api, "getBrainConfig").mockResolvedValue({ categoryId: "codex" } as Awaited<ReturnType<typeof api.getBrainConfig>>);
  vi.spyOn(api, "listEventDelta").mockResolvedValue({ cursor: { epoch: "test", revision: 0 }, reset: true, entries: [], removed: [] });
});
afterEach(() => vi.restoreAllMocks());

describe("category refresh ordering", () => {
  const original = { id: "key", categoryId: "codex", name: "before", enabled: true, priority: 0, health: { status: "up", failCount: 0 } } as ProviderKey;

  it("applies only health when an earlier probe snapshot arrives after edits", async () => {
    useStore.setState({ keys: [original] });
    vi.spyOn(api, "checkHealth").mockResolvedValue(undefined);
    let complete!: (keys: ProviderKey[]) => void;
    vi.spyOn(api, "listKeys").mockImplementation(() => new Promise((resolve) => { complete = resolve; }));
    const probe = useStore.getState().checkHealth(original.id);
    await Promise.resolve();
    const edited = { ...useStore.getState().keys[0], name: "after", priority: 2, enabled: false };
    useStore.setState({ keys: [edited] });
    const health = { ...original.health, lastChecked: 100 };
    complete([{ ...original, health }]);
    await probe;
    expect(useStore.getState().keys).toEqual([{ ...edited, health }]);
  });

  it("keeps a pending health check across a background key refresh", async () => {
    useStore.setState({ keys: [original] });
    let finishHealth!: () => void;
    let finishRefresh!: (keys: ProviderKey[]) => void;
    vi.spyOn(api, "checkHealth").mockImplementation(() => new Promise((resolve) => { finishHealth = resolve; }));
    const edited = { ...original, name: "renamed", health: { ...original.health } };
    const health = { ...original.health, lastChecked: 100, latencyMs: 42 };
    vi.spyOn(api, "listKeys").mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = resolve; }))
      .mockResolvedValue([{ ...original, health }]);
    const probe = useStore.getState().checkHealth(original.id);
    const refresh = useStore.getState().refreshCategory();
    await new Promise((resolve) => setTimeout(resolve, 0));
    finishRefresh([edited]);
    await refresh;
    expect(useStore.getState().keys[0].health.status).toBe("checking");
    finishHealth();
    await probe;
    expect(useStore.getState().keys).toEqual([{ ...edited, health }]);
  });

  it("does not roll back a completed health check when an earlier refresh arrives", async () => {
    useStore.setState({ keys: [original] });
    let finish!: (keys: ProviderKey[]) => void;
    const health = { ...original.health, lastChecked: 100, latencyMs: 42 };
    vi.spyOn(api, "checkHealth").mockResolvedValue(undefined);
    vi.spyOn(api, "listKeys").mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue([{ ...original, health }]);
    const refresh = useStore.getState().refreshCategory();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await useStore.getState().checkHealth(original.id);
    finish([{ ...original, name: "renamed" }]);
    await refresh;
    expect(useStore.getState().keys).toEqual([{ ...original, name: "renamed", health }]);
  });

  it("discards a late health snapshot after returning to the same client", async () => {
    useStore.setState({ keys: [original] });
    vi.spyOn(api, "checkHealth").mockResolvedValue(undefined);
    let complete!: (keys: ProviderKey[]) => void;
    const current = { ...original, name: "saved", health: { ...original.health, lastChecked: 200 } };
    vi.spyOn(api, "listKeys").mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; })).mockResolvedValue([current]);
    const probe = useStore.getState().checkHealth(original.id);
    await Promise.resolve();
    useStore.getState().setActiveCategory("claude-cli");
    useStore.getState().setActiveCategory("codex");
    await useStore.getState().refreshCategory();
    complete([original]);
    await probe;
    expect(useStore.getState().keys).toEqual([current]);
  });

  it("clears the checking state when the key disappears from the probe result", async () => {
    useStore.setState({ keys: [original] });
    vi.spyOn(api, "checkHealth").mockResolvedValue(undefined);
    vi.spyOn(api, "listKeys").mockResolvedValue([]);
    await useStore.getState().checkHealth(original.id);
    expect(useStore.getState().keys[0]?.health.status).not.toBe("checking");
  });

  it.each(["checkHealth", "listKeys"] as const)("allows retry after a %s failure", async (failure) => {
    useStore.setState({ keys: [original] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(api, "checkHealth").mockResolvedValue(undefined);
    vi.spyOn(api, "listKeys").mockResolvedValue([original]);
    vi.mocked(api[failure]).mockRejectedValueOnce(new Error("offline"));
    await useStore.getState().checkHealth(original.id);
    expect(useStore.getState().keys[0].health.status).toBe("unknown");
    await useStore.getState().checkHealth(original.id);
    expect(useStore.getState().keys[0].health.status).toBe("up");
  });

  it("does not let an old probe failure clear a newer result", async () => {
    useStore.setState({ keys: [original] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(api, "checkHealth").mockResolvedValue(undefined);
    let fail!: (error: Error) => void;
    vi.spyOn(api, "listKeys").mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; })).mockResolvedValue([original]);
    const first = useStore.getState().checkHealth(original.id);
    await Promise.resolve();
    await useStore.getState().checkHealth(original.id);
    fail(new Error("late failure"));
    await first;
    expect(useStore.getState().keys[0].health.status).toBe("up");
  });

  it.each(["checkHealth", "toggleKey", "deleteKey"] as const)("%s does not refresh a different client after a switch", async (action) => {
    useStore.setState({ keys: [original] });
    const reads = vi.spyOn(api, "listKeys").mockResolvedValue([]);
    vi.spyOn(api, action).mockResolvedValue(undefined);
    const store = useStore.getState();
    const operation = action === "toggleKey" ? store.toggleKey(original.id, false) : store[action](original.id);
    useStore.setState({ activeCategory: "claude-cli", keys: [] });
    await operation;
    expect(reads).not.toHaveBeenCalled();
  });

  it("ignores a drop originating from a previously displayed client", async () => {
    const visible = { ...original, priority: 7 };
    useStore.setState({ keys: [visible] });
    const reorder = vi.spyOn(api, "reorderKey").mockResolvedValue(true);
    vi.spyOn(api, "listKeys").mockResolvedValue([visible]);
    await useStore.getState().reorderKey("old-client-key");
    expect(reorder).not.toHaveBeenCalled();
    expect(useStore.getState().keys).toEqual([visible]);
  });

  it("a full load and event refresh cannot overwrite a newer key mutation", async () => {
    let resolveOld!: (keys: ProviderKey[]) => void;
    const key = { id: "key", enabled: false } as ProviderKey;
    const reads = vi.spyOn(api, "listKeys")
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValue([key]);
    const first = useStore.getState().loadCategory("codex");
    await Promise.resolve();
    const latest = useStore.getState().refreshCategory();
    resolveOld([{ ...key, enabled: true }]);
    await Promise.all([first, latest]);
    expect(reads).toHaveBeenCalledTimes(2);
    expect(useStore.getState().keys[0].enabled).toBe(false);
    expect(useStore.getState().loading).toBe(false);
    expect(api.getBrainConfig).toHaveBeenCalledTimes(2);
  });

  it("switching A to B to A invalidates the first A snapshot", async () => {
    let resolveOld!: (keys: ProviderKey[]) => void;
    const key = { id: "fresh", enabled: true } as ProviderKey;
    const reads = vi.spyOn(api, "listKeys")
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValue([key]);
    const first = useStore.getState().loadCategory("codex");
    await Promise.resolve();
    useStore.getState().setActiveCategory("claude-cli");
    useStore.getState().setActiveCategory("codex");
    resolveOld([{ ...key, id: "stale" }]);
    await first;
    expect(reads).toHaveBeenCalledTimes(2);
    expect(useStore.getState().keys[0].id).toBe("fresh");
    expect(useStore.getState().loading).toBe(false);
  });
});
