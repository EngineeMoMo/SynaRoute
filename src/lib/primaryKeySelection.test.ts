import { afterEach, expect, it, vi } from "vitest";
import { useStore } from "@/store";
import { api } from "./bridge";

afterEach(() => vi.restoreAllMocks());

it("changes the chosen category's primary key before navigation has loaded its keys", async () => {
  useStore.setState({ activeCategory: "codex", keys: [] });
  const keys = (await api.listKeys("claude-cli")).filter((key) => key.enabled).sort((left, right) => left.priority - right.priority);
  const [primary, backup] = keys;
  const setPrimary = vi.spyOn(api, "setPrimaryKey");
  try {
    await expect(useStore.getState().setPrimaryKey(backup.id, "claude-cli")).resolves.toBe(true);
    expect(setPrimary).toHaveBeenCalledExactlyOnceWith("claude-cli", backup.id);
    expect((await api.listKeys("claude-cli")).find((key) => key.priority === 0)?.id).toBe(backup.id);
    expect(useStore.getState()).toMatchObject({ activeCategory: "codex", keys: [] });
    await expect(useStore.getState().setPrimaryKey(backup.id, "claude-cli")).resolves.toBe(true);
  } finally {
    await api.setPrimaryKey("claude-cli", primary.id);
  }
});

it("rejects a selection that no longer belongs to the target category", async () => {
  useStore.setState({ activeCategory: "codex", keys: [], toast: null });
  await expect(useStore.getState().setPrimaryKey("removed", "claude-cli")).resolves.toBe(false);
  expect(useStore.getState().toast?.kind).toBe("error");
});
