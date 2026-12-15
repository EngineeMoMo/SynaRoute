import type { BrainConfig, BrainMember, ProviderKey } from "@/types";

function available(key: ProviderKey) {
  return (key.hasSecret || !!key.credentialRef?.trim()) && (key.enabled || key.allowInAggregate);
}

/**
 * 能参与聚合、且已拉到模型的 Key。
 *
 * 口径必须含 `allowInAggregate`：「全部禁用 + 勾了允许聚合」正是那个开关设想的典型用法，
 * 只认 `enabled` 会把这类明明可用的 Key 判成「没有可用的 Key」。
 */
export function usableAggregateKeys(keys: ProviderKey[]): ProviderKey[] {
  return keys.filter((key) => available(key) && key.models.some((model) => model.realName.trim()));
}

export function hasBrainMember(members: readonly BrainMember[], keyId: string, model: string) {
  const name = model.trim();
  return members.some((member) => member.keyId === keyId && member.modelName.trim() === name);
}

/**
 * 计算「一键配置」后要写进 config 的补丁。
 *
 * - 成员：每个可用 Key 取首个模型，**幂等**——已在成员里的跳过，不覆盖用户已调过的选择。
 * - 决策者：未选时默认第一个可用 Key 的首个模型；已选则原样保留。
 * - 无可用 Key 时返回 `null`（调用方据此提示，而不是写一份空配置）。
 *
 * 返回的 `members.length` 是补丁后的**总**成员数（含既有），供「已填充 N 个」文案使用。
 */
export function computeQuickFill(
  config: BrainConfig,
  keys: ProviderKey[],
): Pick<BrainConfig, "members" | "deciderRef" | "enabled"> | null {
  const usable = usableAggregateKeys(keys);
  if (usable.length === 0) return null;

  const members: BrainMember[] = [...config.members];
  let deciderRef = config.deciderRef?.trim();
  for (const key of usable) {
    const model = key.models.find((item) => item.realName.trim())?.realName.trim();
    if (!model) continue;
    deciderRef ||= `${key.id}::${model}`;
    if (!hasBrainMember(members, key.id, model)) {
      members.push({ id: `bm_${key.id}_${model}`, keyId: key.id, modelName: model });
    }
  }
  return { members, deciderRef, enabled: true };
}

export function prepareConsultation(config: BrainConfig, keys: ProviderKey[], dirty: boolean) {
  const usable = new Map(keys.filter(available).map((key) => [key.id, key]));
  let next = config;
  let action = dirty ? "saveAndRun" : "runStart";
  if (!config.deciderRef?.trim()) {
    const member = config.members.find((item) => usable.has(item.keyId) && item.modelName.trim());
    if (!member && config.members.length) return { error: "unavailableMembers" } as const;
    const patch = member
      ? { enabled: true, deciderRef: `${member.keyId}::${member.modelName}` }
      : computeQuickFill(config, keys);
    if (!patch) return { error: "quickFillNoKeys" } as const;
    next = { ...config, ...patch };
    action = "configureAndRun";
  } else if (!config.enabled) {
    next = { ...config, enabled: true };
    action = "enableAndRun";
  }
  const reference = next.deciderRef ?? "";
  const separator = reference.indexOf("::");
  const decider = usable.get(reference.slice(0, separator));
  const model = reference.slice(separator + 2);
  if (!decider || separator < 1 || !model.trim()) return { error: "unavailableDecider" } as const;
  const members = next.members.filter((member) => usable.has(member.keyId) && member.modelName.trim());
  const summaryRef = next.summarizerRef?.trim();
  const summaryKey = keys.find((key) => summaryRef?.startsWith(`${key.id}::`));
  const summarizer = next.aggregateMode === "compressed" && members.length && summaryRef && summaryKey
    ? `${summaryKey.name} / ${summaryRef.slice(summaryKey.id.length + 2)}`
    : undefined;
  return {
    next, action, save: dirty || next !== config, summarizer,
    decider: `${decider.name} / ${model}`,
    members: members.map((member) => `${usable.get(member.keyId)?.name} / ${member.modelName}`),
  };
}
