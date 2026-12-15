import type { HealthState, ProviderKey } from "@/types";
import { api } from "./bridge";

const probeRevisions = new Map<string, number>();

export async function probeKeyHealth(
  key: ProviderKey,
  isCurrent: () => boolean,
  update: (change: (keys: ProviderKey[]) => ProviderKey[]) => void,
) {
  const revision = (probeRevisions.get(key.id) ?? 0) + 1;
  probeRevisions.set(key.id, revision);
  const isProbeCurrent = () => isCurrent() && probeRevisions.get(key.id) === revision;
  const checking: HealthState = { ...key.health, status: "checking" };
  const replaceHealth = (health: HealthState) => {
    if (!isProbeCurrent()) return;
    update((keys) => keys.map((item) => item.id === key.id ? { ...item, health } : item));
  };
  replaceHealth(checking);
  let result: HealthState = { ...key.health, status: "unknown" };
  try {
    await api.checkHealth(key.id);
    if (!isProbeCurrent()) return;
    const latest = await api.listKeys(key.categoryId);
    result = latest.find((item) => item.id === key.id)?.health ?? result;
  } finally {
    replaceHealth(result);
  }
}
