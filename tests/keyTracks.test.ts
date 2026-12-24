import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { keyTracks } from "@/lib/keyTracks";
import type { KeyStop, LatestAttempt } from "@/lib/routingOverview";
import type { ProviderKey } from "@/types";

const NOW = 1_700_000_000_000;
const t = (key: string, vars?: Record<string, string | number>) => translate("zh", key, vars);
const key = (id: string, over: Partial<ProviderKey> = {}, breakerUntil: number | null = null) =>
  ({ id, name: `Key ${id}`, enabled: true, health: { status: "up", breakerUntil }, ...over }) as unknown as ProviderKey;
const stop = (id: string, state: KeyStop["state"], over: Partial<KeyStop> = {}): KeyStop => ({ id, name: id, state, resumeAt: null, inFlight: 0, ...over });
const draw = (keys: ProviderKey[], row?: { stops: KeyStop[]; latest: LatestAttempt | null }, over = {}) =>
  [...keyTracks(keys, row, { running: true, vaultLocked: false, now: NOW, ...over }, t).values()];

describe("Key 列表左边的线路", () => {
  it("亮着的线从上往下穿过走不通和停用的，在第一条能用的 Key 拐进去", () => {
    const rows = draw([key("a", {}, NOW + 42_000), key("off", { enabled: false }), key("b"), key("c"), key("tail", { enabled: false })]);
    expect(rows.map((row) => row.lit)).toEqual(["through", "through", "here", "off", "off"]);
    // 主线只通到最后一条启用的 Key，停用的排在末尾时没有轨道通过去。
    expect(rows.map((row) => row.rail)).toEqual(["through", "through", "through", "end", "none"]);
    expect(rows.map((row) => row.blocked)).toEqual([true, false, false, false, false]);
    expect(rows[0].note).toEqual({ text: t("overview.stop.paused", { time: t("overview.seconds", { s: 42 }) }), tone: "danger" });
    expect(rows[1].note).toBeNull();
    expect(rows[2].note?.text).toBe(t("overview.stop.next"));
  });

  it("限流和余额用完来自总览那份数据，正在传输的那条优先", () => {
    const keys = [key("a"), key("b"), key("c")];
    const row = { stops: [stop("a", "rateLimited", { resumeAt: NOW + 5_000 }), stop("b", "exhausted"), stop("c", "ready", { inFlight: 1 })], latest: null };
    const rows = draw(keys, row);
    expect(rows.map((item) => item.lit)).toEqual(["through", "through", "here"]);
    expect(rows.map((item) => item.note?.tone)).toEqual(["danger", "warning", "live"]);
  });

  it("总览还停在旧的暂停状态时，以列表为准", () => {
    const row = { stops: [stop("a", "paused", { resumeAt: NOW + 30_000 }), stop("b", "rateLimited", { resumeAt: NOW - 1 })], latest: null };
    const rows = draw([key("a"), key("b")], row);
    expect(rows.map((item) => item.blocked)).toEqual([false, false]);
    expect(rows[0].lit).toBe("here");
  });

  it("没有在跑、或密钥库锁着时，一段都不亮", () => {
    for (const over of [{ running: false }, { vaultLocked: true }]) {
      expect(draw([key("a"), key("b")], undefined, over).map((row) => row.lit)).toEqual(["off", "off"]);
    }
    expect(draw([key("a", { enabled: false })]).map((row) => [row.rail, row.lit])).toEqual([["none", "off"]]);
  });
});
