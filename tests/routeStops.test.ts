import { describe, expect, it } from "vitest";
import { detourAt, litStop, overviewNumbers, overviewTasks, remainingText, shownStops, stopNote } from "@/lib/routeStops";
import { overviewEn, overviewZh } from "@/lib/i18n.overview";
import { translate, type TFunc } from "@/lib/i18n";
import type { CategoryOverview, KeyStop, LatestAttempt, RoutingOverview, StopState } from "@/lib/routingOverview";

const t: TFunc = (key, vars) => translate("zh", key, vars);
const NOW = 1_800_000_000_000;
const stop = (id: string, state: StopState = "ready", over: Partial<KeyStop> = {}): KeyStop =>
  ({ id, name: id.toUpperCase(), state, resumeAt: state === "paused" || state === "rateLimited" ? NOW + 42_000 : null, inFlight: 0, ...over });
const latest = (keyId: string, ok = true, status: number | null = ok ? 200 : 429): LatestAttempt =>
  ({ categoryId: "claude-cli", keyId, keyName: keyId, requestedModel: "m", realModel: "m", streaming: true, ok, status, latencyMs: 540, observedAt: NOW });
const row = (stops: KeyStop[], over: Partial<CategoryOverview> = {}): CategoryOverview => ({
  categoryId: "claude-cli", running: true, endpoint: "http://127.0.0.1:47100", keyCount: stops.length, enabledCount: stops.length, stops, primaryKey: null,
  configuredModel: null, configuredEffort: null, latest: null, connection: { state: "configured", reason: "matches", clientModel: null }, ...over,
});
const data = (categories: CategoryOverview[], vaultLocked = false): RoutingOverview => ({ capturedAt: NOW, vaultLocked, categories });

describe("which key takes the request", () => {
  it("prefers what is really happening over the configured order", () => {
    const stops = [stop("a"), stop("b"), stop("c")];
    expect(litStop(row(stops), false)).toBe(0);
    expect(litStop(row(stops, { latest: latest("b") }), false)).toBe(1);
    expect(litStop(row([stops[0], stops[1], stop("c", "ready", { inFlight: 2 })], { latest: latest("b") }), false)).toBe(2);
    // 失败的那次不说明以后还会走它
    expect(litStop(row(stops, { latest: latest("b", false) }), false)).toBe(0);
  });

  it("never lights a blocked key, and falls back to demoted keys only when nothing else is left", () => {
    expect(litStop(row([stop("a", "paused"), stop("b", "rateLimited"), stop("c")], { latest: latest("a") }), false)).toBe(2);
    expect(litStop(row([stop("a", "exhausted"), stop("b", "overBudget"), stop("c", "unreachable")]), false)).toBe(2);
    expect(litStop(row([stop("a", "paused"), stop("b", "exhausted")]), false)).toBe(1);
    expect(litStop(row([stop("a", "paused"), stop("b", "rateLimited")]), false)).toBeNull();
  });

  it("lights nothing when requests cannot go out", () => {
    expect(litStop(row([stop("a")], { running: false }), false)).toBeNull();
    expect(litStop(row([stop("a")]), true)).toBeNull();
    expect(litStop(row([]), false)).toBeNull();
  });

  it("always draws the lit stop and counts the rest", () => {
    const stops = ["a", "b", "c", "d", "e", "f"].map((id) => stop(id));
    expect(shownStops(stops, 0, 6)).toEqual({ shown: stops, hidden: 0 });
    expect(shownStops(stops, 0, 4)).toEqual({ shown: stops.slice(0, 3), hidden: 3 });
    expect(shownStops(stops, 5, 4)).toEqual({ shown: [stops[0], stops[1], stops[5]], hidden: 3 });
    expect(shownStops(stops, 5, 2)).toEqual({ shown: [stops[5]], hidden: 5 });
  });
});

describe("what is written under a key", () => {
  const note = (state: CategoryOverview, target: KeyStop, lit = false) => stopNote(state, target, lit, NOW, t);
  it("puts what changes the route first", () => {
    expect(note(row([], { latest: latest("a", false) }), stop("a", "paused", { inFlight: 1 }))).toEqual({ text: "暂停，42 秒后重试", tone: "danger" });
    expect(note(row([]), stop("a", "rateLimited", { resumeAt: NOW + 252_000 }))).toEqual({ text: "被限流，4 分 12 秒后重试", tone: "danger" });
    expect(note(row([]), stop("a", "exhausted", { inFlight: 1 }))!.text).toBe("正在用");
    expect(note(row([], { latest: latest("a") }), stop("a", "exhausted"))!.text).toBe("余额用完，排到最后");
    // 真实请求刚成功过，就不再说健康检查连不上
    expect(note(row([], { latest: latest("a") }), stop("a", "unreachable"), true)).toEqual({ text: "上次用它，540 ms", tone: "live" });
    expect(note(row([]), stop("a", "unreachable"))).toEqual({ text: "健康检查连不上", tone: "warning" });
    expect(note(row([], { latest: latest("a", false) }), stop("a"))).toEqual({ text: "上次失败，HTTP 429", tone: "danger" });
    expect(note(row([], { latest: latest("a", false, null) }), stop("a"))!.text).toBe("上次失败，没有响应");
    expect(note(row([]), stop("a"), true)!.text).toBe("下一个请求先走这条");
    expect(note(row([]), stop("a"))).toEqual({ text: "待命", tone: "quiet" });
    expect(note(row([], { running: false }), stop("a"))).toBeNull();
  });

  it("never shows a zero or negative countdown", () => {
    expect(remainingText(-5, t)).toBe("1 秒");
    expect(remainingText(59_001, t)).toBe("1 分 0 秒");
  });

  it("has words for every state in both languages", () => {
    for (const state of ["paused", "rateLimited", "exhausted", "overBudget", "unreachable"]) {
      for (const dict of [overviewZh, overviewEn]) expect(dict[`overview.stop.${state}`], state).toBeTruthy();
    }
    for (const state of ["paused", "exhausted", "overBudget", "unreachable"]) {
      for (const dict of [overviewZh, overviewEn]) expect(dict[`overview.todo.${state}`], state).toBeTruthy();
    }
  });
});

describe("numbers and tasks", () => {
  it("names the detour only when every earlier key is down", () => {
    const around = row([stop("a", "paused"), stop("b")]);
    expect(detourAt(around, false)).toBe(2);
    expect(detourAt(around, true)).toBeNull();
    expect(detourAt({ ...around, running: false }, false)).toBeNull();
    // 走第 2 条是因为上次用的是它，第 1 条并没有断
    expect(detourAt(row([stop("a"), stop("b")], { latest: latest("b") }), false)).toBeNull();
  });

  it("counts keys of every connected client but blocked ones only where the proxy runs", () => {
    const around = row([stop("a", "paused"), stop("b")], { latest: latest("b") });
    const newer = { ...latest("x"), observedAt: NOW + 5 };
    const other = row([stop("x", "rateLimited")], { categoryId: "codex", latest: newer });
    expect(overviewNumbers([around, other])).toEqual({ running: 2, keys: 3, blocked: 2, latest: newer });
    expect(overviewNumbers([{ ...around, running: false, latest: null }])).toEqual({ running: 0, keys: 2, blocked: 0, latest: null });
  });

  it("lists what breaks requests first and leaves out what recovers by itself", () => {
    const rows = [
      row([stop("a", "paused"), stop("b", "rateLimited"), stop("c", "overBudget")]),
      row([stop("only")], { categoryId: "codex", connection: { state: "needs_attention", reason: "placeholder_armed", clientModel: null } }),
      row([], { categoryId: "claude-desktop" }),
      row([stop("x")], { categoryId: "pi", running: false }),
      row([stop("y", "paused")], { categoryId: "kimi", running: false, connection: { state: "unknown", reason: "manual_config", clientModel: null } }),
    ];
    const tasks = overviewTasks(data(rows, true), rows, t);
    expect(tasks.map((task) => task.id)).toEqual(["vault", "codex-connection", "claude-desktop-no-keys", "pi-stopped", "claude-cli-a", "claude-cli-c", "codex-single"]);
    expect(tasks[0].target).toBe("settings");
    expect(tasks.every((task) => task.text && task.action && !task.text.includes("{"))).toBe(true);
    expect(overviewTasks(data([rows[4]]), [rows[4]], t)).toEqual([]);
  });

  it("does not ask to fix a client that is simply switched off", () => {
    const off = row([stop("a"), stop("b")], { running: false, connection: { state: "not_configured", reason: "not_pointing", clientModel: null } });
    expect(overviewTasks(data([off]), [off], t)).toEqual([]);
    const on = { ...off, running: true };
    expect(overviewTasks(data([on]), [on], t).map((task) => task.id)).toEqual(["claude-cli-connection"]);
  });
});
