import { afterEach, expect, it, vi } from "vitest";
import { useStore } from "@/store";
import { api } from "./bridge";

afterEach(() => vi.restoreAllMocks());

it("clears the previous category immediately and recovers after a failed key read", async () => {
  const previous = await api.listKeys("claude-cli");
  const target = await api.listKeys("codex");
  expect(previous.length).toBeGreaterThan(0);
  useStore.setState({ activeCategory: "claude-cli", keys: previous });
  vi.spyOn(api, "listKeys").mockRejectedValue(new Error("keys unavailable"));
  useStore.getState().setActiveCategory("codex");
  expect(useStore.getState()).toMatchObject({ activeCategory: "codex", keys: [], brain: null });
  await useStore.getState().loadCategory("codex");
  expect(useStore.getState()).toMatchObject({ keys: [], loading: false, keyLoadError: "Error: keys unavailable" });
  vi.mocked(api.listKeys).mockResolvedValue(target);
  await useStore.getState().refreshCategory();
  expect(useStore.getState()).toMatchObject({ keys: target, keyLoadError: null });
});
