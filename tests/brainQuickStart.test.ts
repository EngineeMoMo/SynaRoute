import { describe, it, expect } from "vitest";
import { computeQuickFill, hasBrainMember, prepareConsultation, usableAggregateKeys } from "@/lib/brainQuickStart";
import type { BrainConfig, ProviderKey } from "@/types";

function key(over: Partial<ProviderKey> & { id: string }): ProviderKey {
  return {
    categoryId: "claude-cli",
    name: over.id,
    vendor: "anthropic",
    baseUrl: "https://x",
    protocol: "anthropic",
    hasSecret: true,
    enabled: true,
    priority: 0,
    params: {},
    models: [{ realName: `${over.id}-model`, source: "manual" }],
    mappings: [],
    health: { status: "unknown", failCount: 0 },
    ...over,
  };
}

function cfg(over: Partial<BrainConfig> = {}): BrainConfig {
  return {
    categoryId: "claude-cli",
    enabled: false,
    aggregateMode: "compressed",
    concurrencyLimit: 3,
    totalTimeoutMs: 60000,
    members: [],
    retrievalEnabled: false,
    ...over,
  };
}

describe("usableAggregateKeys", () => {
  it("手动输入与已选成员按同一条 Key 和去空格后的模型名匹配", () => {
    const members = [{ id: "existing", keyId: "a", modelName: "opus-4-8" }];
    expect(hasBrainMember(members, "a", "  opus-4-8  ")).toBe(true);
    expect(hasBrainMember(members, "b", "opus-4-8")).toBe(false);
    expect(hasBrainMember(members, "a", "opus-4-7")).toBe(false);
  });

  it("含 allowInAggregate 的禁用 Key，排除无模型的 Key", () => {
    const keys = [
      key({ id: "on" }), // 启用 + 有模型 → 可用
      key({ id: "off", enabled: false }), // 纯禁用 → 不可用
      key({ id: "agg", enabled: false, allowInAggregate: true }), // 禁用但勾了允许聚合 → 可用
      key({ id: "nomodel", models: [] }), // 无模型 → 不可用
    ];
    expect(usableAggregateKeys(keys).map((k) => k.id)).toEqual(["on", "agg"]);
  });
});

describe("prepareConsultation", () => {
  const keys = [key({ id: "a" }), key({ id: "b", enabled: false, allowInAggregate: true })];
  const custom = { id: "custom", keyId: "b", modelName: "manual-model" };

  it("空白配置只选有凭据或共享凭据的可用模型", () => {
    const setup = prepareConsultation(cfg({ deciderRef: "  " }), [
      key({ id: "empty", hasSecret: false }), key({ id: "shared", credentialRef: "a", hasSecret: false }), ...keys,
    ], false);
    expect(setup).toMatchObject({ save: true, action: "configureAndRun", decider: "shared / shared-model",
      members: ["shared / shared-model", "a / a-model", "b / b-model"], next: { enabled: true } });
  });

  it("保留已选手输成员，不顺带添加其他付费模型", () => {
    const setup = prepareConsultation(cfg({ members: [custom] }), keys, true);
    expect(setup).toMatchObject({ next: { members: [custom], deciderRef: "b::manual-model" }, members: ["b / manual-model"] });
  });

  it("决策者可独答，只有更改或启用时需要保存", () => {
    const config = cfg({ enabled: true, deciderRef: "a::manual" });
    expect(prepareConsultation(config, keys, false)).toMatchObject({ save: false, action: "runStart", members: [] });
    expect(prepareConsultation(config, keys, true)).toMatchObject({ save: true, action: "saveAndRun", next: config });
    expect(prepareConsultation({ ...config, enabled: false }, keys, false)).toMatchObject({
      action: "enableAndRun", save: true, next: { enabled: true, deciderRef: "a::manual", members: [] },
    });
  });

  it("缺少凭据、已有成员或决策者不可用时不静默替换", () => {
    expect(prepareConsultation(cfg(), [key({ id: "a", hasSecret: false })], false)).toEqual({ error: "quickFillNoKeys" });
    expect(prepareConsultation(cfg({ members: [custom] }), [keys[0]], false)).toEqual({ error: "unavailableMembers" });
    for (const deciderRef of ["missing::model", "a:: ", "invalid", "off::custom"]) {
      expect(prepareConsultation(cfg({ deciderRef }), [...keys, key({ id: "off", enabled: false })], true)).toEqual({ error: "unavailableDecider" });
    }
  });
});

describe("computeQuickFill", () => {
  it("跳过空白模型名，选第一条有效模型", () => {
    const empty = { realName: " ", source: "manual" as const };
    const keys = [key({ id: "a", models: [empty] }), key({ id: "b", models: [empty, { realName: "valid", source: "manual" }] })];
    expect(computeQuickFill(cfg(), keys)).toMatchObject({ deciderRef: "b::valid", members: [{ keyId: "b", modelName: "valid" }] });
  });

  it("对同一 Key 的模型名去掉首尾空白后去重，保留不同 Key 上的同名模型", () => {
    const existing = { id: "existing", keyId: "a", modelName: "opus-4-8" };
    const keys = ["a", "b"].map((id) => key({ id, models: [{ realName: "  opus-4-8  ", source: "manual" }] }));
    expect(computeQuickFill(cfg({ members: [existing] }), keys)).toEqual({
      enabled: true, deciderRef: "a::opus-4-8",
      members: [existing, { id: "bm_b_opus-4-8", keyId: "b", modelName: "opus-4-8" }],
    });
  });

  it("没有可用 Key 时返回 null（而不是写一份空配置）", () => {
    expect(computeQuickFill(cfg(), [key({ id: "off", enabled: false })])).toBeNull();
    expect(computeQuickFill(cfg(), [])).toBeNull();
  });

  it("每个可用 Key 取首个模型加为成员，并开启 + 选首个作决策者", () => {
    const keys = [
      key({ id: "a", models: [{ realName: "a1", source: "manual" }, { realName: "a2", source: "manual" }] }),
      key({ id: "b", models: [{ realName: "b1", source: "manual" }] }),
    ];
    const out = computeQuickFill(cfg(), keys)!;
    expect(out.enabled).toBe(true);
    expect(out.members.map((m) => `${m.keyId}::${m.modelName}`)).toEqual(["a::a1", "b::b1"]);
    expect(out.deciderRef).toBe("a::a1");
  });

  it("幂等：已在成员里的不重复添加，保留已有成员", () => {
    const keys = [key({ id: "a", models: [{ realName: "a1", source: "manual" }] }), key({ id: "b" })];
    const existing = cfg({ members: [{ id: "bm_a_a1", keyId: "a", modelName: "a1" }] });
    const out = computeQuickFill(existing, keys)!;
    // a::a1 已存在 → 不重复；只新增 b
    expect(out.members.map((m) => `${m.keyId}::${m.modelName}`)).toEqual(["a::a1", "b::b-model"]);
  });

  it("已选决策者时保留，不覆盖成用户没选的那个", () => {
    const keys = [key({ id: "a" }), key({ id: "b" })];
    const out = computeQuickFill(cfg({ deciderRef: "b::b-model" }), keys)!;
    expect(out.deciderRef).toBe("b::b-model");
  });
});
