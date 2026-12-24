/**
 * 官网截图用的展示数据：预览网址带 `?showcase=zh` 或 `?showcase=en` 时，换成这一份。
 *
 * 平时的示例数据故意把各种异常都铺出来，方便开发时一眼看全。截图要的是另一件事：
 * 一眼看懂「第 1 条 Key 断了，请求走到第 2 条」。所以单独写一份，两边互不迁就。
 *
 * 五张图要对得上：同一条 Key 在每一页都用同一个名字和同一组模型，名字也和官网首页的
 * 线路图一致；花费按内置单价表算。这里不能出现真实的密钥、账号和中转地址。
 *
 * 只被 mockData.ts 引用，生产构建不会带上它（见 mockData.prod.ts）。
 */
import type { ActiveRequest } from "./activeRequests";
import type { AgentSession } from "./agentSessions";
import type { CategoryOverview } from "./routingOverview";
import { lastNDayKeys } from "./usagePeriods";
import type {
  AggregateResult, BalanceResult, BrainConfig, CategoryType, CodexSessionRow, DailyCost,
  ProviderKey, TokenUsage, UsageCostRow,
} from "@/types";

const param = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("showcase");

/** 截图用的界面语言；不是展示模式时为 null。 */
export const SHOWCASE: "zh" | "en" | null = param === null ? null : param === "en" ? "en" : "zh";

const say = (zh: string, en: string) => (SHOWCASE === "en" ? en : zh);
const now = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const CLAUDE = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];

function key(
  categoryId: CategoryType,
  priority: number,
  name: string,
  rest: Pick<ProviderKey, "vendor" | "baseUrl" | "protocol" | "health"> & { models: string[] } & Partial<Omit<ProviderKey, "models">>,
): ProviderKey {
  return {
    id: `${categoryId}/${name}`, categoryId, name, priority,
    hasSecret: true, enabled: true, params: {}, mappings: [], ...rest,
    models: rest.models.map((realName) => ({ realName, source: "fetched" })),
  };
}

const up = (latencyMs: number, secondsAgo: number) => ({ status: "up" as const, latencyMs, lastChecked: now - secondsAgo * 1000, failCount: 0 });
const balanceQuery = { enabled: true, template: "generic", url: "{{baseUrl}}/v1/usage", method: "GET", auth: "bearer", timeoutSecs: 10, autoIntervalMin: 0 };

/** 三个正在用的客户端。Claude CLI 的第 1 条 Key 刚连续失败，暂停中。 */
export function showcaseKeys(): Partial<Record<CategoryType, ProviderKey[]>> {
  const relayA = { vendor: "custom", protocol: "anthropic" as const, models: CLAUDE, baseUrl: "https://relay-a.example.com", balanceQuery };
  const relayB = { ...relayA, baseUrl: "https://relay-b.example.com" };
  const official = { vendor: "anthropic", protocol: "anthropic" as const, models: CLAUDE, baseUrl: "https://api.anthropic.com" };
  const openai = { vendor: "openai", protocol: "openai_responses" as const, models: ["gpt-6-sol", "gpt-6-luna"], baseUrl: "https://api.openai.com/v1" };
  return {
    "claude-cli": [
      key("claude-cli", 0, "relay-a", { ...relayA, health: { status: "down", lastChecked: now - 9000, failCount: 3, breakerUntil: now + 48_000 } }),
      key("claude-cli", 1, "relay-b", { ...relayB, health: up(412, 12) }),
      key("claude-cli", 2, "official", { ...official, health: up(286, 15) }),
      key("claude-cli", 3, "glm", {
        vendor: "zhipu", protocol: "openai_chat", models: ["glm-5.3", "glm-5.3-flash"], baseUrl: "https://open.bigmodel.cn/api/paas/v4", health: up(530, 17),
        mappings: CLAUDE.map((expectedName, index) => ({ id: expectedName, expectedName, realName: index < 2 ? "glm-5.3" : "glm-5.3-flash" })),
      }),
    ],
    "claude-desktop": [
      key("claude-desktop", 0, "relay-b", { ...relayB, health: up(398, 14) }),
      key("claude-desktop", 1, "official", { ...official, health: up(291, 16) }),
    ],
    codex: [
      key("codex", 0, "openai", { ...openai, health: up(344, 11) }),
      key("codex", 1, "relay-b", { ...openai, vendor: "custom", models: ["gpt-6-sol", "relay-coder-2"], baseUrl: "https://relay-b.example.com/v1", health: up(405, 13) }),
    ],
  };
}

/** 每个客户端最近一次请求走了哪条 Key。Claude CLI 那次还在传。 */
const LATEST: Partial<Record<CategoryType, { keyName: string; model: string; latencyMs: number; secondsAgo: number }>> = {
  "claude-cli": { keyName: "relay-b", model: "claude-opus-5-5", latencyMs: 1240, secondsAgo: 2 },
  "claude-desktop": { keyName: "relay-b", model: "claude-sonnet-5-5", latencyMs: 860, secondsAgo: 47 },
  codex: { keyName: "openai", model: "gpt-6-sol", latencyMs: 980, secondsAgo: 21 },
};

export function showcaseOverviewRow(row: CategoryOverview): CategoryOverview {
  const last = LATEST[row.categoryId];
  if (!last) return row;
  const { keyName, model, latencyMs, secondsAgo } = last;
  return {
    ...row,
    stops: row.stops.map((stop) => ({ ...stop, inFlight: row.categoryId === "claude-cli" && stop.name === keyName ? 1 : 0 })),
    connection: { state: "configured", reason: "matches", clientModel: model },
    latest: {
      categoryId: row.categoryId, keyId: `${row.categoryId}/${keyName}`, keyName, latencyMs,
      requestedModel: model, realModel: model, streaming: true, ok: true, status: 200, observedAt: now - secondsAgo * 1000,
    },
  };
}

export function showcaseActiveRequests(categoryId: CategoryType): ActiveRequest[] {
  const model = "claude-opus-5-5";
  return categoryId !== "claude-cli" ? [] : [{
    requestId: "6f0c2b1e-4a7d-4c39-9d52-8e1b7a30c4f6", categoryId, phase: "receiving", streaming: true, requestedModel: model, realModel: model,
    keyId: "claude-cli/relay-b", keyName: "relay-b", attempts: 2, elapsedMs: 3200, attemptMs: 1900, bytesReceived: 18_432, lastReadMs: 120,
  }];
}

export function showcaseBalance(keyId: string): BalanceResult {
  const [remaining, total] = keyId.endsWith("relay-b") ? [84.2, 200] : [31.5, 50];
  return { ok: true, remaining, total, unit: "USD", isValid: true, queriedAt: Date.now() - 2 * MINUTE };
}

/** 内置单价表里的官方价（美元 / 百万 token）：输入、输出、缓存读取。 */
const PRICE: Record<string, [number, number, number]> = {
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-sonnet-5-5": [2, 10, 0.1],
  "gpt-6-sol": [2, 10, 0.2],
  "glm-5.3": [1.4, 4.4, 0.26],
};

function costNano(model: string, { input, output, cacheRead = 0 }: TokenUsage): number {
  const [inPrice, outPrice, readPrice] = PRICE[model];
  return Math.round((input * inPrice + output * outPrice + cacheRead * readPrice) * 1000);
}

/** 最后一行的模型不在单价表里：不写 0，而是说清楚为什么没有金额。 */
const USAGE: [CategoryType, string, string, TokenUsage, number?][] = [
  ["claude-cli", "relay-b", "claude-opus-5-5", { input: 1_846_200, output: 126_400, cacheRead: 9_214_000 }, 30],
  ["codex", "openai", "gpt-6-sol", { input: 912_700, output: 88_300, cacheRead: 4_402_000 }, 20],
  ["claude-cli", "relay-a", "claude-opus-5-5", { input: 418_500, output: 31_900, cacheRead: 2_106_000 }],
  ["claude-desktop", "relay-b", "claude-sonnet-5-5", { input: 236_100, output: 42_600, cacheRead: 1_180_000 }],
  ["claude-cli", "glm", "glm-5.3", { input: 164_300, output: 17_200, cacheRead: 402_000 }],
  ["codex", "relay-b", "relay-coder-2", { input: 41_800, output: 6_100, cacheRead: 88_000 }],
];

export function showcaseUsage(): UsageCostRow[] {
  return USAGE.map(([categoryId, keyName, model, usage, budgetUsd]) => ({
    categoryId, keyId: `${categoryId}/${keyName}`, keyName, usage, budgetUsd, hasRecordedUsage: true, multiplier: "1.0",
    ...(model in PRICE
      ? { costNano: costNano(model, usage), pricingSource: "exact" as const, pricedByModel: model }
      : { costNano: null, pricingSource: "unknown" as const, unpricedReason: { kind: "modelNotInTable" as const, model } }),
  }));
}

/** 近 14 天每天的花费，最新在前。合计要小于上面表格的累计：「本月」不可能超过「累计」。 */
export function showcaseDailyCost(): DailyCost[] {
  const dollars = [1.6243, 2.0817, 0.9364, 0.4128, 1.8719, 1.3562, 1.1205, 0.8791, 1.2436, 0.3487, 0, 1.0523, 0.7214, 0.9638];
  const days = lastNDayKeys(new Date(), dollars.length).reverse();
  return dollars.flatMap((usd, index) => usd === 0 ? [] : [{
    date: days[index], costNano: Math.round(usd * 1e9), tokens: Math.round(usd * 1_190_000), unpricedTokens: index === 5 ? 21_400 : 0,
  }]);
}

const PROJECTS = "D:\\Projects\\";

export function showcaseBrain(): Partial<BrainConfig> {
  return {
    enabled: true,
    workDir: `${PROJECTS}api-service`,
    deciderRef: "claude-cli/relay-b::claude-opus-5-5",
    members: [["relay-b", "claude-sonnet-5-5"], ["official", "claude-opus-5-5"], ["glm", "glm-5.3"]]
      .map(([keyName, modelName]) => ({ id: keyName, keyId: `claude-cli/${keyName}`, modelName })),
  };
}

/** 问题由 site/scripts/capture-shots.mjs 填进输入框，改这里的回答时两边一起看。 */
export function showcaseAnswer(): AggregateResult {
  return {
    resultType: "plan",
    source: "synthesis",
    memberCount: 3,
    workDir: `${PROJECTS}api-service`,
    planStartedMs: Date.now(),
    content: say(
      "## 最可能的原因\n空闲连接先被上游关掉了，重试会换一条新连接，所以第二次能成功。三位成员都指向这里。\n\n" +
        "## 先做这两步\n1. 在网关日志里看这些 502，是不是都落在空闲超过 60 秒的连接上。\n2. 把连接池的空闲时间改成 50 秒，比上游的 60 秒短。\n\n" +
        "## 还没有定论的地方\nglm 认为也可能是上游发布时断开了连接。核对一下发布时间就能排除。",
      "## Most likely cause\nThe upstream closes idle pooled connections first. A retry opens a new one, which is why the second try works. All three members point here.\n\n" +
        "## Do these two things first\n1. Check in the gateway log whether these 502s all hit connections idle for over 60 seconds.\n2. Set the pool's idle timeout to 50 seconds, shorter than the upstream's 60.\n\n" +
        "## Still open\nglm thinks connections may also drop when the upstream deploys. Compare the deploy times to rule that out.",
    ),
  };
}

/** [客户端, 项目, 标题, 多久以前]。Codex 那几条在 `showcaseCodexSessions` 里补成它自己的格式。 */
const SESSIONS: ["claude" | "desktop" | "codex", string, string, number][] = [
  ["claude", "api-service", say("登录接口偶尔返回 502", "Login endpoint sometimes returns 502"), 6 * MINUTE],
  ["codex", "api-service", say("给导出任务加上进度", "Add progress to the export job"), 3 * HOUR],
  ["desktop", "web-shop", say("购物车页面适配手机", "Make the cart page work on phones"), 5 * HOUR],
  ["codex", "web-shop", say("把商品图换成 WebP", "Switch product images to WebP"), 26 * HOUR],
  ["claude", "web-shop", say("结算按钮点两次会重复下单", "Double click on checkout orders twice"), 51 * HOUR],
  ["claude", "docs-site", say("整理安装说明", "Tidy up the install guide"), 75 * HOUR],
];

export function showcaseAgentSessions(): AgentSession[] {
  return SESSIONS.flatMap(([client, project, title, ago], index) => client === "codex" ? [] : [{
    key: `showcase-${index}`, client: "claude" as const, surface: client === "desktop" ? "desktop" as const : "cli" as const,
    id: `showcase-${index}`, title, cwd: PROJECTS + project, updatedAtMs: now - ago, archived: false,
    path: `~/.claude/projects/${project}/showcase-${index}.jsonl`, resumeCommand: `claude --resume showcase-${index}`,
  }]);
}

export function showcaseCodexSessions(): CodexSessionRow[] {
  return SESSIONS.flatMap(([client, project, title, ago], index) => {
    if (client !== "codex") return [];
    const threadId = `01a0${index}c85-7405-72c1-9fcb-778b38bf390${index}`;
    return [{
      relPath: `sessions/rollout-${threadId}.jsonl`, threadId, provider: "synaroute", archived: false, cwd: PROJECTS + project,
      timestamp: new Date(now - ago).toISOString(), bytes: 182_343, threadSource: "user", forked: false, title,
      model: "gpt-6-sol", effort: "high", tokens: 254_540, modelUnserviceable: false, project,
    }];
  });
}
