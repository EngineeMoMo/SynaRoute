import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { KeyCard } from "@/components/KeyCard";
import { translate } from "@/lib/i18n";
import type { ProviderKey } from "@/types";

vi.mock("@/lib/useT", () => ({ useT: () => (key: string, vars?: Record<string, string | number>) => translate("zh", key, vars) }));

const key: ProviderKey = {
  id: "relay", categoryId: "claude-cli", name: "relay-a", vendor: "custom", baseUrl: "https://relay.example/v1",
  protocol: "anthropic", hasSecret: true, enabled: true, allowInAggregate: false, priority: 0, params: {},
  models: [], mappings: [], health: { status: "down", failCount: 3 },
};
const zh = (id: string, vars?: Record<string, string | number>) => translate("zh", id, vars);
const row = (note: string, tone: "danger" | "warning", health: Partial<ProviderKey["health"]> = {}) => renderToStaticMarkup(createElement(KeyCard, {
  k: { ...key, health: { ...key.health, ...health } }, order: 1, onEdit: vi.fn(), onDuplicate: vi.fn(), isFirst: true, isLast: true, isRoutingPrimary: true,
  lit: false, blocked: tone === "danger", moving: false, note, noteTone: tone, onDragHandleDown: vi.fn(), dragging: false, dropBefore: false,
}));

describe("名字下面那一行的健康检查结果", () => {
  const paused = zh("overview.stop.paused", { time: "45 秒" });
  const unreachable = zh("overview.stop.unreachable");

  it("暂停的 Key 照样写出检查结果，不只剩一个刷新图标", () => {
    const html = row(paused, "danger");
    expect(html).toContain(paused);
    expect(html).toContain(zh("health.downProbe"));
    expect(html).toContain(`aria-label="${zh("key.checkHealth")}"`);
  });

  it("名字后面已经写了连不上，下面就不再重复", () => {
    const html = row(unreachable, "warning", { latencyMs: 1251 });
    expect(html.split(zh("health.downProbe"))).toHaveLength(2);
    expect(html).toContain(zh("health.failedAfter", { ms: 1251 }));
  });

  it("连用时也没有时，刷新按钮写出字", () => {
    const html = row(unreachable, "warning");
    expect(html).toContain(zh("key.checkAgain"));
    expect(html).not.toContain(`aria-label="${zh("key.checkHealth")}"`);
  });
});
