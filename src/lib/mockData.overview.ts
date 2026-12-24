import type { AppSettings, CategoryType, ProviderKey, ProxyState } from "@/types";
import type { KeyStop, RoutingOverview } from "./routingOverview";
import { DEFAULT_PORTS, isAgentCategory, ROUTING_CATEGORIES } from "./clientCategories";

const observedAt = Date.now();

function stop(key: ProviderKey): KeyStop {
  const resumeAt = key.health.breakerUntil && key.health.breakerUntil > Date.now() ? key.health.breakerUntil : null;
  return { id: key.id, name: key.name, state: resumeAt ? "paused" : key.health.status === "down" ? "unreachable" : "ready", resumeAt, inFlight: 0 };
}

export function mockRoutingOverview(keys: Record<CategoryType, ProviderKey[]>, proxies: Record<CategoryType, ProxyState>, settings: AppSettings): RoutingOverview {
  return {
    capturedAt: Date.now(),
    vaultLocked: false,
    categories: ROUTING_CATEGORIES.map((categoryId, index) => {
      const all = keys[categoryId];
      const enabled = all.filter((k) => k.enabled).sort((a, b) => a.priority - b.priority);
      const key = enabled[1] ?? enabled[0];
      return {
        categoryId,
        running: proxies[categoryId].status === "running",
        endpoint: `http://127.0.0.1:${proxies[categoryId].port ?? settings.proxyPorts?.[categoryId] ?? DEFAULT_PORTS[categoryId]}`,
        keyCount: all.length,
        enabledCount: enabled.length,
        stops: enabled.map(stop),
        primaryKey: enabled[0]?.name ?? null,
        configuredModel: settings.activeModels?.[categoryId] || null,
        configuredEffort: settings.activeEfforts?.[categoryId] || null,
        connection: {
          state: isAgentCategory(categoryId) ? "unknown" : index === 1 ? "not_configured" : "configured",
          reason: isAgentCategory(categoryId) ? "manual_config" : index === 1 ? "desktop_not_selected" : "matches",
          clientModel: categoryId === "codex" ? "gpt-5" : categoryId === "claude-cli" ? "claude-sonnet-4-5" : null,
        },
        latest: key && index !== 1 ? {
          categoryId,
          keyId: key.id,
          keyName: key.name,
          requestedModel: categoryId === "codex" ? "gpt-5" : "claude-sonnet-4-5",
          realModel: key.models[0]?.realName ?? "glm-4.6",
          streaming: true,
          ok: categoryId !== "codex",
          status: categoryId === "codex" ? 429 : 200,
          latencyMs: categoryId === "codex" ? 840 : 1230,
          observedAt,
        } : null,
      };
    }),
  };
}
