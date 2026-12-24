import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Sidebar } from "@/components/Sidebar";
import { ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { translate } from "@/lib/i18n";
import type { CategoryType } from "@/types";

// 服务端渲染读的是 zustand 的初始状态（还没读到数据），所以这里直接给侧栏一份已读到的分组。
vi.mock("@/lib/clientsInUse", async (original) => {
  const ids = new Set<CategoryType>(["claude-cli", "codex"]);
  return { ...(await original<typeof import("@/lib/clientsInUse")>()), useClientsInUse: (pick: (state: { ids: typeof ids }) => unknown) => pick({ ids }) };
});

describe("sidebar clients", () => {
  it("folds clients that are not set up behind one named button, in both sidebar widths", () => {
    const label = translate("zh", "sidebar.unused", { n: ROUTING_CATEGORIES.length - 2 });
    for (const collapsed of [false, true]) {
      const html = renderToStaticMarkup(<Sidebar active="overview" onSelect={vi.fn()} collapsed={collapsed} />);
      const toggle = html.match(/<button[^>]*aria-controls="sidebar-unused-clients"[^>]*>/)?.[0];
      expect(toggle).toContain(`aria-label="${label}"`);
      expect(toggle).toContain('aria-expanded="false"');
      expect(html).toContain('id="sidebar-unused-clients" hidden=""');
      expect(html).toContain(`aria-label="${translate("zh", "nav.codex")}"`);
      expect(html).not.toContain(`aria-label="${translate("zh", "nav.pi")}"`);
    }
  });
});
