import { create } from "zustand";
import { api } from "./bridge";
import type { CategoryType, ProxyState } from "@/types";

export type ProxySnapshot = ProxyState | { categoryId: CategoryType; status: "stale"; port: null; restorePending?: undefined };

export const useProxyStates = create<Partial<Record<CategoryType, ProxySnapshot>>>(() => ({}));
const revisions = new Map<CategoryType, number>();
const pendingActions = new Map<CategoryType, Promise<void>>();

function advance(category: CategoryType) {
  const revision = (revisions.get(category) ?? 0) + 1;
  revisions.set(category, revision);
  return revision;
}

export function runProxyAction<T>(category: CategoryType, action: () => Promise<T>): Promise<T> {
  const previous = pendingActions.get(category) ?? Promise.resolve();
  const result = previous.then(action).finally(async () => {
    await readProxyState(category).catch((error) => console.error("proxy state refresh failed", error));
  });
  pendingActions.set(category, result.then(() => undefined, () => undefined));
  return result;
}

export async function readProxyState(category: CategoryType): Promise<ProxyState> {
  const revision = advance(category);
  try {
    const proxy = await api.getProxyState(category);
    if (revisions.get(category) === revision) useProxyStates.setState({ [category]: proxy });
    return proxy;
  } catch (error) {
    if (revisions.get(category) === revision) {
      useProxyStates.setState({ [category]: { categoryId: category, status: "stale", port: null } });
    }
    throw error;
  }
}
