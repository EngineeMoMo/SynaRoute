import { create } from "zustand";
import { api } from "./bridge";
import type { CategoryType, ProxyState } from "@/types";

export type ProxySnapshot = ProxyState | { categoryId: CategoryType; status: "stale"; port: null; restorePending?: undefined };

export function proxyStatus(proxy?: ProxySnapshot) {
  return proxy?.restorePending ? "restorePending" : proxy?.status ?? "unknown";
}

export const useProxyStates = create<Partial<Record<CategoryType, ProxySnapshot>>>(() => ({}));
const sameProxySnapshot = (left?: ProxySnapshot, right?: ProxySnapshot) => {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.categoryId === right.categoryId && left.status === right.status && left.port === right.port &&
    !!left.restorePending === !!right.restorePending &&
    ("message" in left ? left.message : undefined) === ("message" in right ? right.message : undefined);
};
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
    if (revisions.get(category) === revision && !sameProxySnapshot(useProxyStates.getState()[category], proxy)) {
      useProxyStates.setState({ [category]: proxy });
    }
    return proxy;
  } catch (error) {
    if (revisions.get(category) === revision) {
      const stale: ProxySnapshot = { categoryId: category, status: "stale", port: null };
      if (!sameProxySnapshot(useProxyStates.getState()[category], stale)) useProxyStates.setState({ [category]: stale });
    }
    throw error;
  }
}
