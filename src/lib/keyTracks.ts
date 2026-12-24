import type { TFunc } from "@/lib/i18n";
import { isBlocked, litStop, stopNote, type StopNote } from "@/lib/routeStops";
import type { CategoryOverview, KeyStop } from "@/lib/routingOverview";
import type { ProviderKey } from "@/types";

/** Key 列表左边那条竖着的线路，每一行画自己的一段。 */
export interface KeyTrack {
  /** 主线：继续往下、到这一行为止、没有通到这里（后面没有启用的 Key 了）。 */
  rail: "through" | "end" | "none";
  /** 亮着的线路：穿过这一行往下走、拐进这一行、没有经过。 */
  lit: "through" | "here" | "off";
  /** 暂停或限流中，现在不会选它。 */
  blocked: boolean;
  note: StopNote | null;
}

/**
 * 启用的 Key 各是一站。限流、余额、预算只有后端知道，取总览那份数据；
 * 但它比列表晚到一点，所以有没有这条 Key、是不是在暂停，以列表为准。
 */
function stopsOf(keys: ProviderKey[], known: KeyStop[], now: number): KeyStop[] {
  return keys.filter((key) => key.enabled).map((key) => {
    const stop = known.find((item) => item.id === key.id);
    const base = { id: key.id, name: key.name, inFlight: stop?.inFlight ?? 0 };
    const until = key.health.breakerUntil ?? 0;
    if (until > now) return { ...base, state: "paused" as const, resumeAt: until };
    // 列表已经没有暂停了，或者时间到了：总览里那条旧的暂停状态不算数。
    const stale = !stop || stop.state === "paused" || (isBlocked(stop) && (stop.resumeAt ?? 0) <= now);
    if (!stale) return { ...base, state: stop.state, resumeAt: stop.resumeAt };
    return { ...base, state: key.health.status === "down" ? "unreachable" as const : "ready" as const, resumeAt: null };
  });
}

/** `keys` 按使用顺序排好，含停用的。`row` 还没读到时只按列表自己的数据画。 */
export function keyTracks(
  keys: ProviderKey[],
  row: Pick<CategoryOverview, "stops" | "latest"> | undefined,
  { running, vaultLocked, now }: { running: boolean; vaultLocked: boolean; now: number },
  t: TFunc,
): Map<string, KeyTrack> {
  const stops = stopsOf(keys, row?.stops ?? [], now);
  const line = { running, stops, latest: row?.latest ?? null };
  const lit = litStop(line, vaultLocked);
  const order = keys.map((key) => key.id);
  const litAt = lit === null ? -1 : order.indexOf(stops[lit].id);
  const lastAt = stops.length ? order.indexOf(stops[stops.length - 1].id) : -1;
  return new Map(keys.map((key, index) => {
    const at = stops.findIndex((stop) => stop.id === key.id);
    return [key.id, {
      rail: index < lastAt ? "through" : index === lastAt ? "end" : "none",
      lit: index < litAt ? "through" : index === litAt ? "here" : "off",
      blocked: at >= 0 && isBlocked(stops[at]),
      note: at >= 0 ? stopNote(line, stops[at], at === lit, now, t) : null,
    }];
  }));
}
