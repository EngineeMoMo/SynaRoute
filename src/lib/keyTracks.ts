import type { TFunc } from "@/lib/i18n";
import { isBlocked, litStop, stopNote, type StopNote } from "@/lib/routeStops";
import type { CategoryOverview, KeyStop } from "@/lib/routingOverview";
import type { ProviderKey } from "@/types";

/** Key 列表里每张卡片现在的处境。 */
export interface KeyTrack {
  /** 请求现在走的那一条。 */
  lit: boolean;
  /** 暂停或限流中，现在不会选它。 */
  blocked: boolean;
  note: StopNote | null;
}

/**
 * 启用的 Key 现在各是什么状态。限流、余额、预算只有后端知道，取总览那份数据；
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

/** `keys` 按使用顺序排好，含停用的。`row` 还没读到时只按列表自己的数据算。 */
export function keyTracks(
  keys: ProviderKey[],
  row: Pick<CategoryOverview, "stops" | "latest"> | undefined,
  { running, vaultLocked, now }: { running: boolean; vaultLocked: boolean; now: number },
  t: TFunc,
): Map<string, KeyTrack> {
  const stops = stopsOf(keys, row?.stops ?? [], now);
  const line = { running, stops, latest: row?.latest ?? null };
  const lit = litStop(line, vaultLocked);
  return new Map(keys.map((key) => {
    const at = stops.findIndex((stop) => stop.id === key.id);
    return [key.id, {
      lit: at >= 0 && at === lit,
      blocked: at >= 0 && isBlocked(stops[at]),
      note: at >= 0 ? stopNote(line, stops[at], at === lit, now, t) : null,
    }];
  }));
}
