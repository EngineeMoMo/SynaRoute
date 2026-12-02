import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStore } from "@/store";
import type { ProxyState } from "@/types";
import { api } from "./bridge";
import { readProxyState, useProxyStates } from "./proxyStates";

const cli: ProxyState = { categoryId: "claude-cli", status: "running", port: 47100 };
const codex: ProxyState = { categoryId: "codex", status: "running", port: 47101 };
const stopped: ProxyState = { ...codex, status: "stopped", port: null };

beforeEach(() => {
  useStore.setState({ activeCategory: "claude-cli", configAppliedCategory: null, toast: null });
  useProxyStates.setState({ "claude-cli": cli }, true);
});
afterEach(() => vi.restoreAllMocks());

it("starts and configures only the selected client while navigation still points to CLI", async () => {
  const start = vi.spyOn(api, "startProxy");
  const apply = vi.spyOn(api, "applyToolConfig").mockResolvedValue("");
  vi.spyOn(api, "getProxyState").mockResolvedValue(codex);
  expect(await useStore.getState().startProxy({ category: "codex", announce: false })).toBe(true);
  expect(start).not.toHaveBeenCalled();
  expect(apply).toHaveBeenCalledExactlyOnceWith("codex");
  expect(useStore.getState().configAppliedCategory).toBeNull();
  expect(useProxyStates.getState()).toEqual({ "claude-cli": cli, codex });
});

it("stops and restores only the selected client even if an earlier read finishes afterwards", async () => {
  let release!: (value: ProxyState) => void;
  vi.spyOn(api, "getProxyState")
    .mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
    .mockResolvedValueOnce(stopped);
  const pending = readProxyState("codex");
  const disconnect = vi.spyOn(api, "switchToOfficial").mockResolvedValue(undefined);
  await useStore.getState().stopProxy("codex");
  release(codex);
  await pending;
  expect(disconnect).toHaveBeenCalledExactlyOnceWith("codex");
  expect(useProxyStates.getState()).toEqual({ "claude-cli": cli, codex: stopped });
});

it("marks only the failed client unconfirmed, clears its port and recovers on success", async () => {
  useProxyStates.setState({ codex });
  vi.spyOn(api, "getProxyState").mockRejectedValueOnce(new Error("unavailable")).mockResolvedValueOnce(stopped);
  await expect(readProxyState("codex")).rejects.toThrow("unavailable");
  expect(useProxyStates.getState()).toEqual({ "claude-cli": cli, codex: { ...stopped, status: "stale" } });
  await readProxyState("codex");
  expect(useProxyStates.getState().codex).toEqual(stopped);
});

it("reports a rolled-back start to the wizard and clears the last successful snapshot", async () => {
  useProxyStates.setState({ codex });
  useStore.setState({ configAppliedCategory: "codex" });
  vi.spyOn(api, "applyToolConfig").mockRejectedValue(new Error("config write failed"));
  const read = vi.spyOn(api, "getProxyState").mockResolvedValue(stopped);
  await expect(useStore.getState().startProxy({ category: "codex", announce: false })).resolves.toBe(false);
  expect(read).toHaveBeenCalledExactlyOnceWith("codex");
  expect(useStore.getState()).toMatchObject({ configAppliedCategory: null, toast: { kind: "error", msg: "config write failed" } });
  expect(useProxyStates.getState().codex).toEqual(stopped);
});

it.each([codex, stopped])("reads back $status after a failed disconnect and shows the error", async (actual) => {
  vi.spyOn(api, "switchToOfficial").mockRejectedValue(new Error("disconnect failed"));
  const restore = vi.spyOn(api, "restoreToolConfig");
  vi.spyOn(api, "getProxyState").mockResolvedValue(actual);
  await expect(useStore.getState().stopProxy("codex")).resolves.toBeUndefined();
  expect(restore).not.toHaveBeenCalled();
  expect(useStore.getState().toast).toEqual({ kind: "error", msg: "disconnect failed" });
  expect(useProxyStates.getState().codex).toEqual(actual);
});

it("finishes restoring before the next start, while another category can still connect", async () => {
  let finishRestore!: () => void;
  const restored = new Promise<void>((resolve) => { finishRestore = resolve; });
  let endpoint = "proxy";
  vi.spyOn(api, "switchToOfficial").mockImplementation(async () => { await restored; endpoint = "official"; });
  const apply = vi.spyOn(api, "applyToolConfig").mockImplementation(async (category) => {
    if (category === "codex") {
      expect(endpoint).toBe("official");
      endpoint = "proxy";
    }
    return "";
  });
  vi.spyOn(api, "getProxyState").mockImplementation(async (category) => category === "claude-cli" ? cli : endpoint === "proxy" ? codex : stopped);
  const stop = useStore.getState().stopProxy("codex");
  const start = useStore.getState().startProxy({ category: "codex" });
  await useStore.getState().startProxy({ category: "claude-cli", announce: false });
  expect(apply).toHaveBeenCalledExactlyOnceWith("claude-cli");
  finishRestore();
  await stop;
  await expect(start).resolves.toBe(true);
  expect(endpoint).toBe("proxy");
  expect(useStore.getState().configAppliedCategory).toBe("codex");
  expect(useProxyStates.getState().codex).toEqual(codex);
});

it("ignores a delayed failure after a newer read succeeds", async () => {
  let fail!: (error: Error) => void;
  vi.spyOn(api, "getProxyState")
    .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
    .mockResolvedValueOnce(codex);
  const pending = readProxyState("codex");
  await readProxyState("codex");
  fail(new Error("old failure"));
  await expect(pending).rejects.toThrow("old failure");
  expect(useProxyStates.getState().codex).toEqual(codex);
});
