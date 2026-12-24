import { useEffect, useRef } from "react";
import { create } from "zustand";
import { api } from "@/lib/bridge";
import { createOverviewRefresher, type CategoryOverview, type RoutingOverview } from "@/lib/routingOverview";
import { FALLBACK_POLL_MS, useBackendEvent } from "@/lib/useBackendEvents";
import { usePolling } from "@/lib/usePolling";
import type { CategoryType } from "@/types";

/**
 * 「在用的客户端」：路由在跑、加过 Key，或它自己的配置已经指向（或本该指向）本应用。
 *
 * 支持的客户端有十几个，多数人只用其中一两个。侧栏与总览先列在用的，其余收起，
 * 否则真正在用的那几个会被挤出视野。
 */
export function isClientInUse({ running, keyCount, connection }: Pick<CategoryOverview, "running" | "keyCount" | "connection">): boolean {
  return running || keyCount > 0 || connection.state === "configured" || connection.state === "needs_attention";
}

/** `null` = 还没读到。此时各处按「全部显示」处理，不要先把东西藏起来。 */
export const useClientsInUse = create<{ ids: ReadonlySet<CategoryType> | null }>(() => ({ ids: null }));

function publish(data: RoutingOverview) {
  const ids = new Set(data.categories.filter(isClientInUse).map((client) => client.categoryId));
  const before = useClientsInUse.getState().ids;
  if (before && before.size === ids.size && [...ids].every((id) => before.has(id))) return;
  useClientsInUse.setState({ ids });
}

let reading: Promise<RoutingOverview> | null = null;

/** 侧栏与总览页会同时要这份数据：正在读就共用同一次，不重复读各客户端的配置文件。 */
export function readRoutingOverview(): Promise<RoutingOverview> {
  reading ??= api
    .routingOverview()
    .then((data) => {
      publish(data);
      return data;
    })
    .finally(() => {
      reading = null;
    });
  return reading;
}

/** 按「在用 / 还没接入」分两组，各自保持原顺序。没读到数据、或一个都没接入时不分组。 */
export function splitByUse(categories: readonly CategoryType[], inUse: ReadonlySet<CategoryType> | null) {
  const used = inUse ? categories.filter((category) => inUse.has(category)) : [];
  if (!inUse || used.length === 0) return { used: [...categories], unused: [] as CategoryType[] };
  return { used, unused: categories.filter((category) => !inUse.has(category)) };
}

/** 让「在用的客户端」跟着配置走。App 层挂一次；总览页打开时由它自己的刷新顺带更新。 */
export function useTrackClientsInUse() {
  const refresher = useRef<ReturnType<typeof createOverviewRefresher> | null>(null);
  useEffect(() => {
    const current = createOverviewRefresher(
      readRoutingOverview,
      () => {}, // 结果由 readRoutingOverview 发布；读失败就沿用上一次的分组
      () => {},
      () => document.visibilityState === "visible",
    );
    refresher.current = current;
    return () => {
      current.dispose();
      refresher.current = null;
    };
  }, []);
  useBackendEvent(["config", "settings", "proxy"], () => refresher.current?.schedule());
  usePolling(() => void refresher.current?.refresh(), FALLBACK_POLL_MS);
}
