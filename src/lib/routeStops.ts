import type { TFunc } from "@/lib/i18n";
import { connectionReason, type CategoryOverview, type KeyStop, type RoutingOverview } from "@/lib/routingOverview";
import type { CategoryType } from "@/types";

/** 现在不会选它：连续失败被暂停，或被上游限流。 */
export const isBlocked = (stop: KeyStop) => stop.state === "paused" || stop.state === "rateLimited";

/**
 * 请求现在走第几条 Key；没有请求能走时是 null。
 *
 * 先看正在传输的，再看上次真正接下请求的那条，都没有才按顺序推断：
 * 实际走哪条还受模型、会话亲和、智能选路影响，排在前面只是其中一项。
 */
export function litStop({ running, stops, latest }: Pick<CategoryOverview, "running" | "stops" | "latest">, vaultLocked: boolean): number | null {
  if (!running || vaultLocked) return null;
  const find = (match: (stop: KeyStop) => boolean) => {
    const index = stops.findIndex(match);
    return index < 0 ? null : index;
  };
  return find((stop) => stop.inFlight > 0)
    ?? find((stop) => !isBlocked(stop) && !!latest?.ok && latest.keyId === stop.id)
    ?? find((stop) => stop.state === "ready" || stop.state === "unreachable")
    ?? find((stop) => !isBlocked(stop));
}

/** 一共 `columns` 格，放不下时最后一格写「还有 N 条」。请求现在走的那条一定画出来。 */
export function shownStops(stops: KeyStop[], lit: number | null, columns: number): { shown: KeyStop[]; hidden: number } {
  if (stops.length <= columns) return { shown: stops, hidden: 0 };
  const room = Math.max(1, columns - 1);
  const shown = lit !== null && lit >= room ? [...stops.slice(0, room - 1), stops[lit]] : stops.slice(0, room);
  return { shown, hidden: stops.length - shown.length };
}

export function remainingText(ms: number, t: TFunc): string {
  const total = Math.max(1, Math.ceil(ms / 1000));
  return total < 60 ? t("overview.seconds", { s: total }) : t("overview.minutes", { m: Math.floor(total / 60), s: total % 60 });
}

export interface StopNote {
  text: string;
  tone: "danger" | "warning" | "live" | "quiet";
}

/** Key 名字下面那句话。同时有几种情况时，先说会影响请求走向的。 */
export function stopNote(row: Pick<CategoryOverview, "running" | "latest">, stop: KeyStop, lit: boolean, now: number, t: TFunc): StopNote | null {
  if (isBlocked(stop)) {
    const time = remainingText((stop.resumeAt ?? now) - now, t);
    return { text: t(stop.state === "paused" ? "overview.stop.paused" : "overview.stop.rateLimited", { time }), tone: "danger" };
  }
  if (stop.inFlight > 0) return { text: t("overview.stop.inFlight"), tone: "live" };
  if (stop.state === "exhausted" || stop.state === "overBudget") return { text: t(`overview.stop.${stop.state}`), tone: "warning" };
  const last = row.latest?.keyId === stop.id ? row.latest : null;
  if (last?.ok) return { text: t("overview.stop.last", { ms: last.latencyMs }), tone: lit ? "live" : "quiet" };
  if (stop.state === "unreachable") return { text: t("overview.stop.unreachable"), tone: "warning" };
  if (last) return { text: last.status === null ? t("overview.stop.lastNoResponse") : t("overview.stop.lastFailed", { status: last.status }), tone: "danger" };
  if (!row.running) return null;
  return { text: t(lit ? "overview.stop.next" : "overview.stop.standby"), tone: lit ? "live" : "quiet" };
}

/** 总览顶上那几个数字。 */
export function overviewNumbers(inUse: CategoryOverview[]) {
  const running = inUse.filter((row) => row.running);
  const attempts = inUse.flatMap((row) => (row.latest ? [row.latest] : []));
  return {
    running: running.length,
    keys: inUse.reduce((total, row) => total + row.enabledCount, 0),
    blocked: running.flatMap((row) => row.stops.filter(isBlocked)).length,
    latest: attempts.length ? attempts.reduce((a, b) => (b.observedAt > a.observedAt ? b : a)) : null,
  };
}

/** 排在前面的 Key 全断了、请求改走后面那条时，是第几条；没有绕行就是 null。 */
export function detourAt(row: CategoryOverview, vaultLocked: boolean): number | null {
  const lit = litStop(row, vaultLocked);
  return lit !== null && lit > 0 && row.stops.slice(0, lit).every(isBlocked) ? lit + 1 : null;
}

export interface OverviewTask {
  id: string;
  text: string;
  action: string;
  /** 点了去哪一页。 */
  target: CategoryType | "settings";
}

/** 「要你处理」：只列放着不管请求就会失败、或已经少了一条 Key 可用的事。会自己恢复的限流不算。 */
export function overviewTasks(data: RoutingOverview, inUse: CategoryOverview[], t: TFunc): OverviewTask[] {
  const tasks: OverviewTask[] = [];
  if (data.vaultLocked) tasks.push({ id: "vault", text: t("overview.todo.vault"), action: t("overview.do.unlock"), target: "settings" });
  const perClient = inUse.map((row) => {
    const client = t(`nav.${row.categoryId}`);
    const add = (id: string, key: string, action: string, vars: Record<string, string> = {}) =>
      ({ id: `${row.categoryId}-${id}`, text: t(key, { client, ...vars }), action: t(action), target: row.categoryId });
    const { state, reason } = row.connection;
    const broken = state === "needs_attention" || (state === "not_configured" && row.running);
    return {
      client: [
        ...(broken ? [add("connection", "overview.todo.connection", "overview.do.fix", { reason: t(connectionReason(reason)) })] : []),
        ...(state === "configured" && !row.running ? [add("stopped", "overview.todo.stopped", "overview.do.start")] : []),
        ...(row.running && row.stops.length === 0 ? [add("no-keys", "overview.todo.noKeys", "overview.do.addKey")] : []),
      ],
      keys: row.running ? row.stops.flatMap((stop) =>
        stop.state === "ready" || stop.state === "rateLimited" ? [] : [add(stop.id, `overview.todo.${stop.state}`, "overview.do.view", { key: stop.name })]) : [],
      backup: row.running && row.stops.length === 1 ? [add("single", "overview.todo.single", "overview.do.addBackup")] : [],
    };
  });
  return [...tasks, ...perClient.flatMap((row) => row.client), ...perClient.flatMap((row) => row.keys), ...perClient.flatMap((row) => row.backup)];
}
