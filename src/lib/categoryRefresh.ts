import type { BrainConfig, CategoryType, ProviderKey } from "@/types";
import { api } from "./bridge";
import { readProxyState } from "./proxyStates";
import { createRefreshQueue } from "./refreshQueue";
import { reuseUnchanged } from "./reuseUnchanged";

interface CategoryState {
  activeCategory: CategoryType;
  keys: ProviderKey[];
  brain: BrainConfig | null;
  loading: boolean;
  keyLoadError: string | null;
}

function mergeHealthFromCurrent(current: ProviderKey[], next: ProviderKey[]): ProviderKey[] {
  const currentById = new Map(current.map((key) => [key.id, key]));
  return next.map((key) => {
    const previous = currentById.get(key.id);
    if (!previous) return key;
    const previousHealth = previous.health;
    const nextHealth = key.health;
    const nextChecked = nextHealth.lastChecked ?? 0;
    const previousChecked = previousHealth.lastChecked ?? 0;
    const previousIsNewer = previousChecked > nextChecked ||
      (previousHealth.lastChecked !== undefined && nextHealth.lastChecked === undefined);
    const pendingProbe = previousHealth.status === "checking" && !(
      nextHealth.lastChecked !== undefined && nextChecked > previousChecked
    );
    return previousIsNewer || pendingProbe ? { ...key, health: previousHealth } : key;
  });
}

export function createCategoryRefresh(
  get: () => CategoryState,
  set: (update: Partial<CategoryState>) => void,
) {
  return createRefreshQueue(
    async (request: { category: CategoryType; full: boolean }) => {
      const results = await Promise.allSettled([
        api.listKeys(request.category),
        request.full ? api.getBrainConfig(request.category) : Promise.resolve(undefined),
        readProxyState(request.category),
      ]);
      for (const result of results) {
        if (result.status === "rejected") console.error("category refresh failed", result.reason);
      }
      return results;
    },
    ([keys, brain], request) => {
      const state = get();
      if (state.activeCategory !== request.category) return;
      set({
        keys: keys.status === "fulfilled" ? reuseUnchanged(state.keys, mergeHealthFromCurrent(state.keys, keys.value)) : state.keys,
        keyLoadError: keys.status === "rejected" ? String(keys.reason) : null,
        brain: brain.status === "fulfilled" && brain.value !== undefined ? brain.value : state.brain,
        ...(request.full ? { loading: false } : {}),
      });
    },
    (previous, next) => ({ ...next, full: next.full || (previous.category === next.category && previous.full) }),
  );
}
