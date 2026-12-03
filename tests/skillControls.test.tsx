import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillActionButton, SkillActivity, SkillActivityContext } from "@/components/SkillControls";
import { ManagedSkillCard } from "@/components/ManagedSkillCard";
import { createSkillsMock } from "@/lib/mockData.skills";
import { translate, type TFunc } from "@/lib/i18n";
import { useStore } from "@/store";

vi.mock("@/lib/useT", () => ({ useT: (): TFunc => (key, vars) => translate(useStore.getState().lang, key, vars) }));
afterEach(() => useStore.setState({ lang: "zh" }));

describe("Skills operation feedback", () => {
  it.each(["zh", "en"] as const)("shows the active action and locks competing actions in %s", (lang) => {
    const message = translate(lang, "skills.installing");
    const html = renderToStaticMarkup(<SkillActivityContext.Provider value={{ id: "install:demo", message }}>
      <SkillActivity />
      <SkillActionButton activity="install:demo">Install</SkillActionButton>
      <SkillActionButton activity="update:other">Update</SkillActionButton>
    </SkillActivityContext.Provider>);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    expect(html.match(/aria-busy="true"/g)).toHaveLength(1);
    expect(html).toContain(message);
    expect(html).toContain("animate-spin");
    expect(html).toContain(">Update</button>");
  });

  it("restores the label and interactivity when an operation finishes or fails", () => {
    const html = renderToStaticMarkup(<SkillActivityContext.Provider value={null}>
      <SkillActivity /><SkillActionButton activity="install:demo">Install</SkillActionButton>
    </SkillActivityContext.Provider>);
    expect(html).toContain(">Install</button>");
    expect(html).not.toMatch(/aria-busy|disabled=|role="status"|animate-spin/);
  });

  it("keeps feedback attached to the correct card and target", async () => {
    const skill = (await createSkillsMock().getSkillCatalog()).skills[0];
    const html = renderToStaticMarkup(<SkillActivityContext.Provider value={{ id: `target:${skill.id}:codex`, message: "Syncing" }}>
      <ManagedSkillCard skill={skill} selected={false} busy updateAvailable={false} onSelect={vi.fn()} onTarget={vi.fn()} onReadme={vi.fn()} onUpdate={vi.fn()} onExport={vi.fn()} onUninstall={vi.fn()} />
    </SkillActivityContext.Provider>);
    expect(html.match(/aria-busy="true"/g)).toHaveLength(1);
    expect(html.match(/role="switch"/g)).toHaveLength(1);
    expect(html).toContain("桌面端 ZIP");
    expect(html).toContain("line-clamp-2");
  });
});
