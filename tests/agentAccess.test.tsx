import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AGENT_CLIENTS, createAgentPreview, type AgentConfigView } from "@/lib/agentAccess";
import { translate } from "@/lib/i18n";
import { categoryEn, categoryZh } from "@/lib/i18n.category";
import { AgentConfigChanges, AgentConfigPanel } from "@/components/AgentConfigPanel";
import { Sidebar } from "@/components/Sidebar";
import { DEFAULT_PORTS, isAgentCategory, isCategory, ROUTING_CATEGORIES } from "@/lib/clientCategories";

describe("native agent access", () => {
  it("keeps all destinations named and the current client marked in compact navigation", () => {
    const sidebar = renderToStaticMarkup(<Sidebar active="kimi" onSelect={vi.fn()} collapsed />);
    expect(sidebar.match(/aria-current="page"/g)).toHaveLength(1);
    expect(sidebar).toMatch(/<button[^>]*aria-label="Kimi Code"[^>]*aria-current="page"/);
    for (const key of [...ROUTING_CATEGORIES, "overview", "sessions", "logs", "settings"]) {
      expect(sidebar).toContain(`aria-label="${translate("zh", `nav.${key}`)}"`);
    }
  });

  it("uses distinct titles for local sessions and individual client configuration", () => {
    for (const lang of ["zh", "en"] as const) {
      expect(translate(lang, "agents.title")).not.toContain("{name}");
      expect(translate(lang, "agents.configTitle", { name: "OpenCode" })).toContain("OpenCode");
    }
  });

  it("coalesces model changes during a preview and publishes only the final result", async () => {
    let release!: (value: AgentConfigView) => void;
    const old = new Promise<AgentConfigView>((resolve) => { release = resolve; });
    const current = { revision: "new" } as AgentConfigView;
    const read = vi.fn().mockReturnValueOnce(old).mockResolvedValue(current);
    const accept = vi.fn();
    const refresh = createAgentPreview(read, accept);
    const first = refresh();
    await Promise.resolve();
    void refresh();
    void refresh();
    release({ revision: "stale" } as AgentConfigView);
    await first;
    expect(read).toHaveBeenCalledTimes(2);
    expect(accept).toHaveBeenCalledExactlyOnceWith(current);
  });

  it("waits for an existing write before reading the file again", async () => {
    let finish!: (value: AgentConfigView) => void;
    const writing = new Promise<AgentConfigView>((resolve) => { finish = resolve; });
    const read = vi.fn().mockResolvedValue({ revision: "after" });
    const accept = vi.fn();
    const refresh = createAgentPreview(read, accept);
    const result = refresh(writing);
    await Promise.resolve();
    expect(read).not.toHaveBeenCalled();
    finish({ revision: "written" } as AgentConfigView);
    await result;
    expect(read).toHaveBeenCalledTimes(1);
    expect(accept).toHaveBeenCalledExactlyOnceWith({ revision: "after" });
  });

  it("can recover a preview after a failed write without resubmitting it", async () => {
    const read = vi.fn().mockResolvedValue({ revision: "unchanged" });
    const accept = vi.fn();
    const refresh = createAgentPreview(read, accept);
    await refresh(Promise.reject(new Error("changed on disk")));
    expect(read).toHaveBeenCalledTimes(1);
    expect(accept).toHaveBeenCalledExactlyOnceWith({ revision: "unchanged" });
  });

  it("only reports changes after comparing a valid preview with the client file", () => {
    const offline: AgentConfigView = {
      path: "config.yaml", config: null, revision: "a", canApply: false, canRestore: true,
      current: false, issue: null, changes: [],
    };
    const render = (view: AgentConfigView) => renderToStaticMarkup(<AgentConfigChanges view={view} />);
    expect(render(offline)).toBe("");
    const preview = { ...offline, config: "models: []" };
    expect(render({ ...preview, issue: "invalid file" })).toBe("");
    expect(render({ ...preview, current: true })).toContain(translate("zh", "agents.noChanges"));
    const changes = render({ ...preview, canApply: true, changes: [{ path: "models", kind: "added" }] });
    expect(changes).toContain("models");
    expect(changes).not.toContain(translate("zh", "agents.noChanges"));
  });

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
      expect(markup.includes("自动识别")).toBe(category === "opencode");
      expect(markup.includes("指定 1.x")).toBe(category === "opencode");
      expect(markup).toContain("disabled");
      expect(markup).not.toContain(".synaroute-agent-backup");
    }
    expect(AGENT_CLIENTS.map(({ id }) => id).sort()).toEqual([...agents, "opencode-v1"].sort());
    expect(AGENT_CLIENTS.find(({ id }) => id === "opencode")?.name).toBe("OpenCode");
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
