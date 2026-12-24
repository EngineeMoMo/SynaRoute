import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { inspectableLines } from "../scripts/lib/rust-source.mjs";
import { RoutingOverviewPage } from "@/pages/RoutingOverviewPage";
import { RouteEmptyState } from "@/components/RouteEmptyState";
import { attemptLabel, connectionReason, createOverviewRefresher, type RoutingOverview } from "@/lib/routingOverview";
import { overviewEn, overviewZh } from "@/lib/i18n.overview";
import { categoryZh } from "@/lib/i18n.category";
import { useStore } from "@/store";
import { ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { translate, type TFunc } from "@/lib/i18n";
import type { CategoryType } from "@/types";

vi.mock("@/lib/useT", () => ({ useT: (): TFunc => (key, vars) => translate(useStore.getState().lang, key, vars) }));

const state = vi.hoisted(() => ({ data: null as RoutingOverview | null, failed: false, loading: false, refresh: vi.fn(), activeRoutes: new Set<CategoryType>() }));
vi.mock("@/lib/useRoutingOverview", () => ({ useRoutingOverview: () => state }));

function fixture(): RoutingOverview {
  return {
    capturedAt: 1_800_000_000_000,
    vaultLocked: false,
    categories: ["claude-cli", "claude-desktop", "codex"].map((categoryId, i) => ({
      categoryId: categoryId as "claude-cli" | "claude-desktop" | "codex",
      running: i !== 1, endpoint: `http://127.0.0.1:${47100 + i}`, keyCount: i === 1 ? 0 : 2, enabledCount: i === 1 ? 0 : 2,
      stops: i === 1 ? [] : [
        { id: "primary-id", name: "Configured primary", state: "ready" as const, resumeAt: null, inFlight: 0 },
        { id: "backup-id", name: "Actual backup", state: "ready" as const, resumeAt: null, inFlight: 0 },
      ],
      primaryKey: i === 1 ? null : "Configured primary", configuredModel: "configured-model", configuredEffort: "high",
      connection: { state: i === 2 ? "unknown" as const : "configured" as const, reason: i === 2 ? "invalid_toml" : "matches", clientModel: i === 1 ? null : "client-model" },
      latest: i === 1 ? null : { categoryId: categoryId as "claude-cli" | "codex", keyId: "backup-id", keyName: "Actual backup", requestedModel: "routing-alias", realModel: "actual-model", streaming: true, ok: i === 0, status: i === 0 ? 200 : 429, latencyMs: 128, observedAt: 1_799_999_999_000 },
    })),
  };
}
function render() {
  return renderToStaticMarkup(createElement(RoutingOverviewPage, { onManage: vi.fn(), onOpenPolicies: vi.fn(), onOpenLogs: vi.fn(), onOpenReliability: vi.fn() }));
}

beforeEach(() => { state.data = fixture(); state.failed = false; state.loading = false; state.activeRoutes.clear(); useStore.setState({ lang: "zh" }); });
afterEach(() => vi.unstubAllGlobals());

describe("routing overview", () => {
  it("provides one localized management shortcut per client", () => {
    state.data!.categories = ROUTING_CATEGORIES.map((categoryId) => ({ ...fixture().categories[1], categoryId }));
    for (const lang of ["zh", "en"] as const) {
      useStore.setState({ lang });
      const html = render();
      for (const categoryId of ROUTING_CATEGORIES) {
        expect(html.split(`aria-label="${translate(lang, `nav.${categoryId}`)} · ${translate(lang, "overview.manage")}"`)).toHaveLength(2);
      }
    }
  });

  it("keeps the empty route state visual and actionable", () => {
    const html = renderToStaticMarkup(
      createElement(RouteEmptyState, {
        title: "还没有配置任何 Key",
        description: categoryZh["category.emptyHint"],
        action: createElement("button", { type: "button" }, "添加第一个 Key"),
      }),
    );
    expect(html).toContain("route-empty-visual");
    expect(html).toContain(categoryZh["category.emptyHint"]);
    expect(html).toContain("添加第一个 Key");
  });

  it("keeps client and key names in readable HTML outside the SVG graphics", () => {
    for (const lang of ["zh", "en"] as const) {
      useStore.setState({ lang });
      const html = render();
      const graphics = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map((match) => match[0]).join("");
      expect(graphics).not.toContain("<text");
      const list = html.match(/<ol[\s\S]*?<\/ol>/)?.[0] ?? "";
      for (const name of ["Configured primary", "Actual backup"]) {
        expect(list).toContain(`>${name}</p>`);
        expect(graphics).not.toContain(name);
      }
      for (const key of ["nav.claude-cli", "nav.claude-desktop", "nav.codex"]) {
        expect(html).toMatch(new RegExp(`<h2[^>]*>${translate(lang, key)}</h2>`));
      }
    }
  });

  /** 「路由中枢」里的一格：名字，下面一句状态。 */
  const tiles = (html: string) => Object.fromEntries([...html.matchAll(/<button type="button" class="sr-client-tile"([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attributes, body]) => {
    const [name, state] = [...body.matchAll(/<span class="[^"]*truncate[^"]*">([^<]*)<\/span>/g)].map((match) => match[1]);
    return [name, { state, live: attributes.includes("data-live") }];
  }));
  const card = (html: string, key: string) => html.match(/<article[\s\S]*?<\/article>/g)!.find((row) => row.includes(`>${translate("zh", key)}</h2>`))!;

  it("pulses only the client with request activity, not idle listeners or stopped routes", () => {
    expect(render()).not.toContain("status-pulse");

    state.activeRoutes = new Set<CategoryType>(["codex", "claude-desktop"]);
    const requested = render();
    expect(card(requested, "nav.codex")).toContain("status-pulse");
    expect(card(requested, "nav.claude-cli")).not.toContain("status-pulse");
    expect(card(requested, "nav.claude-desktop")).not.toContain("status-pulse"); // 代理没启动
    expect(requested.match(/status-pulse/g)).toHaveLength(1);

    state.activeRoutes = new Set<CategoryType>(["codex", "claude-cli"]);
    expect(render().match(/status-pulse/g)).toHaveLength(2);

    state.data!.vaultLocked = true;
    const locked = render();
    expect(locked).not.toContain("status-pulse");
    expect(locked).not.toContain("data-lit");
    expect(locked).toContain(overviewZh["overview.line.locked"]);
  });

  it("marks the key the request really takes and the one that is paused", () => {
    const [primary, backup] = state.data!.categories[0].stops;
    Object.assign(primary, { state: "paused", resumeAt: Date.now() + 42_000 });
    const html = render();
    const cli = card(html, "nav.claude-cli");
    const steps = cli.match(/<li[\s\S]*?<\/li>/g)!;
    expect(steps.map((step) => [step.includes("data-lit"), step.includes("data-blocked")])).toEqual([[false, true], [true, false]]);
    expect(steps[0]).toMatch(/暂停，4[12] 秒后重试/);
    expect(steps[1]).toContain("上次用它，128 ms");
    expect(cli).toContain("前面的走不通，现在走第 2 条");
    expect(html).toContain("Claude CLI 的「Configured primary」连续失败，已暂停");
    expect(card(html, "nav.codex")).not.toContain("data-blocked");
    expect(backup.state).toBe("ready");
  });

  it("puts the four headline numbers in cards", () => {
    Object.assign(state.data!.categories[0].stops[0], { state: "paused", resumeAt: Date.now() + 42_000 });
    const values = [...render().matchAll(/<div class="sr-metric">[\s\S]*?<p[^>]*>([^<]*)<\/p><p[^>]*>([^<]*)<\/p>/g)].map((match) => [match[1], match[2]]);
    expect(values).toEqual([
      [overviewZh["overview.metric.running"], "2/3"],
      [overviewZh["overview.metric.keys"], "4"],
      [overviewZh["overview.metric.blocked"], "1"],
      [overviewZh["overview.metric.latest"], "128 ms"],
    ]);
  });

  it("keeps the pulse in CSS that respects the reduced-motion preference", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const reducedMotionRule = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(css).toMatch(/\.status-pulse/);
    expect(reducedMotionRule).toMatch(/\.status-pulse[^{}]*\{[^}]*animation: none/);
  });

  it("renders all clients and distinguishes configured values from observed attempts", () => {
    const html = render();
    expect(html.match(/<article /g)).toHaveLength(3);
    for (const key of ["overview.logs", "overview.reliability"]) expect(html).toContain(translate("zh", key));
    for (const value of ["Configured primary", "Actual backup", "configured-model", "client-model", "routing-alias", "actual-model"]) expect(html).toContain(value);
    expect(html).toContain("流式已建流");
    expect(html).toContain("尝试失败");
    expect(html).toContain("HTTP 429");
    expect(html).toContain("路由模型（覆盖后）");
    expect(html).toContain("配置无法确认");
    expect(html).toContain("Codex TOML 配置无法解析");
    expect(html).toContain("本次运行尚无线路尝试记录");
    expect(html).not.toContain(">已接入<");
  });

  it("shows every client in the hub and gives a card only to those in use", () => {
    const idle = { ...fixture().categories[1], running: false, keyCount: 0, connection: { state: "unknown" as const, reason: "manual_config", clientModel: null } };
    state.data!.categories.push({ ...idle, categoryId: "pi" }, { ...idle, categoryId: "kimi" });
    const html = render();
    expect(html.match(/<article /g)).toHaveLength(3);
    expect(html).toContain(`${overviewZh["overview.hubTitle"]}</h2>`);
    expect(html).toContain(translate("zh", "routing.manage"));
    expect(tiles(html)).toEqual({
      "Claude CLI": { state: "运行中", live: true },
      "Claude 桌面端": { state: "已停止", live: false },
      "Codex 桌面端": { state: "运行中", live: true },
      Pi: { state: "还没接入", live: false },
      "Kimi Code": { state: "还没接入", live: false },
    });
    for (const id of ["pi", "kimi"]) expect(html).not.toContain(`${translate("zh", `nav.${id}`)} · `);
  });

  it("says in the hub when a client is not really being served", () => {
    state.data!.categories[1].connection.state = "needs_attention";
    expect(tiles(render())["Claude 桌面端"]).toEqual({ state: overviewZh["overview.needs_attention"], live: false });
    state.data!.vaultLocked = true;
    const locked = tiles(render());
    expect(locked["Claude CLI"]).toEqual({ state: overviewZh["overview.line.locked"], live: false });
    expect(Object.values(locked).some((tile) => tile.live)).toBe(false);
  });

  it("starts from the client list when nothing is connected yet", () => {
    state.data!.categories = state.data!.categories.map((row) => ({ ...row, running: false, keyCount: 0, stops: [], latest: null, connection: { state: "unknown" as const, reason: "manual_config", clientModel: null } }));
    const html = render();
    expect(html).toContain(overviewZh["overview.emptyTitle"]);
    expect(html).toContain("route-empty-visual");
    expect(html).not.toContain("<article");
    expect(Object.keys(tiles(html))).toEqual(["Claude CLI", "Claude 桌面端", "Codex 桌面端"]);
  });

  it("never labels established streams as completed responses", () => {
    const attempt = fixture().categories[0].latest!;
    expect(attemptLabel(attempt)).toBe("streamEstablished");
    expect(attemptLabel({ ...attempt, streaming: false })).toBe("responseReceived");
    expect(attemptLabel({ ...attempt, ok: false })).toBe("failed");
  });

  it("shows stale snapshots, empty loading and read failure as different states", () => {
    state.failed = true;
    expect(render()).toContain(overviewZh["overview.stale"]);
    expect(render()).toContain("Actual backup");
    state.data = null;
    expect(render()).toContain(overviewZh["overview.error"]);
    expect(render()).not.toContain("<article");
    state.failed = false; state.loading = true;
    expect(render()).toContain('role="status"');
    expect(render()).toContain('data-testid="overview-placeholder"');
  });

  it("discloses a locked vault and translates all new presentation", () => {
    state.data!.vaultLocked = true;
    expect(render()).toContain(overviewZh["overview.vaultLocked"]);
    useStore.setState({ lang: "en" });
    const html = render();
    expect(html).toContain("Routing overview");
    expect(html).toContain("Stream established");
    expect(html).toContain(overviewEn["overview.vaultLocked"]);
    expect(html).not.toMatch(/overview\.[a-zA-Z]/);
    expect(html).not.toMatch(/[\u4e00-\u9fff]/);
    expect(connectionReason("future_reason")).toBe("overview.reason.unknown");
  });

  it("keeps unknown and unspecified client models distinct from a session choice", () => {
    state.data!.categories[0].connection.clientModel = null;
    state.data!.categories[2].connection.clientModel = null;
    const html = render();
    expect(html).toContain(overviewZh["overview.clientUnknown"]);
    expect(html).toContain(overviewZh["overview.clientUnset"]);
    expect(html).toContain(overviewZh["overview.clientChoice"]);
  });

  it("keeps backend reason codes translated and does not perform writes or probes", () => {
    const source = readFileSync("src-tauri/src/tools/overview.rs", "utf8");
    const rust = inspectableLines(source, "overview.rs").map((line: { text: string }) => line.text).join("\n");
    const codes = [...rust.matchAll(/"([a-z]+(?:_[a-z]+)*)"/g)].map((m) => m[1]);
    const reasons = [...new Set(codes.filter((code) => overviewZh[`overview.reason.${code}`]))];
    expect(reasons.length).toBeGreaterThanOrEqual(18);
    for (const reason of reasons) {
      expect(connectionReason(reason)).toBe(`overview.reason.${reason}`);
      expect(overviewEn[`overview.reason.${reason}`]).toBeTruthy();
    }
    expect(rust).not.toMatch(/(?:fs::write|File::create|\.write_all|\.set_active_model|\.start|\.stop)\s*\(/);
    expect(rust).not.toContain("reqwest::");
  });

  it("wires the route, command, backend registration and event refresh", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    const sidebar = readFileSync("src/components/Sidebar.tsx", "utf8");
    const bridge = readFileSync("src/lib/bridge.ts", "utf8");
    const rust = readFileSync("src-tauri/src/lib.rs", "utf8");
    const hook = readFileSync("src/lib/useRoutingOverview.ts", "utf8");
    expect(sidebar).toContain('key: "overview"');
    expect(app).toContain('nav === "overview"');
    expect(app).toContain("<RoutingOverviewPage onManage={handleNav}");
    expect(bridge).toContain('call<RoutingOverview>("routing_overview"');
    expect(bridge).toContain('call<RouteActivity[]>("route_activity"');
    expect(rust.slice(rust.indexOf("generate_handler!"))).toContain("tools::overview::routing_overview");
    expect(rust.slice(rust.indexOf("generate_handler!"))).toContain("proxy::active_requests::route_activity");
    expect(hook).toContain("readRoutingOverview");
    expect(readFileSync("src/lib/clientsInUse.ts", "utf8")).toMatch(/api\s*\.routingOverview\(\)/);
    expect(hook).toContain('useBackendEvent(["config", "settings", "health", "proxy", "vault", "logs"]');
    expect(hook).toContain("usePolling(() => void refresh(), FALLBACK_POLL_MS)");
    expect(hook).toContain("createOverviewRefresher(");
    expect(hook).toContain("current.dispose()");
    expect(hook).not.toContain("listAllEvents");
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe("overview refresh lifecycle", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("coalesces bursts without concurrent IPC and keeps one trailing refresh", async () => {
    const first = deferred<RoutingOverview>();
    const read = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(fixture());
    const update = vi.fn();
    const loading = vi.fn();
    const runner = createOverviewRefresher(read, update, loading, () => true);
    const pending = runner.refresh();
    for (let i = 0; i < 100; i += 1) runner.schedule();
    await vi.advanceTimersByTimeAsync(500);
    expect(read).toHaveBeenCalledTimes(1);
    runner.schedule();
    first.resolve(fixture());
    await pending;
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(read).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
    expect(loading.mock.calls).toEqual([[true], [false], [true], [false]]);
    runner.dispose();
  });

  it("does not read after the window becomes hidden and refreshes on return", async () => {
    let visible = true;
    const read = vi.fn().mockResolvedValue(fixture());
    const runner = createOverviewRefresher(read, vi.fn(), vi.fn(), () => visible);
    runner.schedule();
    visible = false;
    await vi.advanceTimersByTimeAsync(500);
    await runner.refresh();
    runner.schedule();
    expect(read).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    visible = true;
    await runner.refresh();
    expect(read).toHaveBeenCalledTimes(1);
    runner.dispose();
  });

  it("drops old successes and failures after cleanup while a fresh mount can load", async () => {
    for (const failed of [false, true]) {
      const previous = deferred<RoutingOverview>();
      const oldUpdate = vi.fn();
      const oldLoading = vi.fn();
      const oldRead = vi.fn(() => previous.promise);
      const old = createOverviewRefresher(oldRead, oldUpdate, oldLoading, () => true);
      const pending = old.refresh();
      old.schedule();
      old.dispose();
      const nextUpdate = vi.fn();
      const current = createOverviewRefresher(async () => fixture(), nextUpdate, vi.fn(), () => true);
      await current.refresh();
      if (failed) previous.reject(new Error("late")); else previous.resolve(fixture());
      await pending;
      await vi.advanceTimersByTimeAsync(1000);
      expect(oldUpdate).not.toHaveBeenCalled();
      expect(oldLoading.mock.calls).toEqual([[true]]);
      expect(oldRead).toHaveBeenCalledTimes(1);
      expect(nextUpdate).toHaveBeenCalledTimes(1);
      current.dispose();
    }
  });

  it("keeps the last successful snapshot through failure and clears the error on retry", async () => {
    const before = fixture();
    const after = { ...before, capturedAt: before.capturedAt + 1 };
    const read = vi.fn().mockResolvedValueOnce(before).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(after);
    let last: RoutingOverview | null = null;
    let failed = false;
    const runner = createOverviewRefresher(read, (data, error) => { if (data !== null) last = data; failed = error; }, vi.fn(), () => true);
    await runner.refresh();
    expect(last).toBe(before);
    await runner.refresh();
    expect(last).toBe(before);
    expect(failed).toBe(true);
    await runner.refresh();
    expect(last).toBe(after);
    expect(failed).toBe(false);
    runner.dispose();
  });
});
