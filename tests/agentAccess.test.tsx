import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AGENT_CLIENTS } from "@/lib/agentAccess";
import { translate } from "@/lib/i18n";
import { categoryEn, categoryZh } from "@/lib/i18n.category";
import { AgentConfigPanel } from "@/components/AgentConfigPanel";
import { Sidebar } from "@/components/Sidebar";
import { DEFAULT_PORTS, isAgentCategory, isCategory, ROUTING_CATEGORIES } from "@/lib/clientCategories";

describe("native agent access", () => {
  it("shows each agent next to Codex in navigation with a distinct port and scoped config controls", () => {
    const sidebar = renderToStaticMarkup(<Sidebar active="pi" onSelect={vi.fn()} />);
    const agents = ROUTING_CATEGORIES.filter(isAgentCategory);
    expect(agents).toEqual(["opencode", "grok", "hermes", "pi", "mcode", "openclaw", "omp", "kimi"]);
    expect(new Set(Object.values(DEFAULT_PORTS)).size).toBe(ROUTING_CATEGORIES.length);
    expect(isCategory("agents")).toBe(false);
    expect(isCategory("opencode-v1")).toBe(false);
    for (const category of agents) {
      expect(sidebar).toContain(translate("zh", `nav.${category}`));
      const markup = renderToStaticMarkup(<AgentConfigPanel category={category} port={null} />);
      expect(markup).toContain(translate("zh", `agents.help.${category}`));
      expect(markup.includes('aria-pressed="true"')).toBe(category === "opencode");
      expect(markup).toContain("disabled");
      expect(markup).not.toContain(".synaroute-agent-backup");
    }
    expect(AGENT_CLIENTS.map(({ id }) => id).sort()).toEqual([...agents, "opencode-v1"].sort());
  });

  it("ships localized connection instructions for every selectable profile", () => {
    expect(Object.keys(categoryZh).sort()).toEqual(Object.keys(categoryEn).sort());
    for (const { id } of AGENT_CLIENTS) {
      const key = `agents.help.${id}`;
      for (const lang of ["en", "zh"] as const) expect(translate(lang, key)).not.toBe(key);
    }
    expect(translate("en", "agents.help.grok")).toContain("models.default");
    expect(translate("zh", "agents.help.grok")).toContain("models.default");
  });
});
