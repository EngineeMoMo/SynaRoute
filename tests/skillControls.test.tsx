import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillActionButton, SkillActivity, SkillActivityContext, SkillTargetsPicker } from "@/components/SkillControls";
import { ManagedSkillCard } from "@/components/ManagedSkillCard";
import { SkillDoctor } from "@/components/SkillDoctor";
import { SkillSyncPlan } from "@/components/SkillSyncPlan";
import { noTargets } from "@/lib/skills";
import { createSkillsMock } from "@/lib/mockData.skills";
import { translate, type TFunc } from "@/lib/i18n";
import { useStore } from "@/store";
import type { ManagedSkill, SkillRoot, SkillSyncAction, SkillSyncPreview } from "@/types";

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
    const { skills: [skill], roots } = await createSkillsMock().getSkillCatalog();
    const html = renderToStaticMarkup(<SkillActivityContext.Provider value={{ id: `target:${skill.id}:codex`, message: "Syncing" }}>
      <ManagedSkillCard skill={skill} roots={roots} selected={false} busy updateAvailable={false} {...handlers()} />
    </SkillActivityContext.Provider>);
    expect(html.match(/aria-busy="true"/g)).toHaveLength(1);
    expect(html.match(/role="switch"/g)).toHaveLength(2);
    expect(html).toContain("桌面端 ZIP");
    expect(html).toContain("line-clamp-2");
  });
});

const handlers = () => ({ onSelect: vi.fn(), onTarget: vi.fn(), onAdopt: vi.fn(), onReadme: vi.fn(), onUpdate: vi.fn(), onExport: vi.fn(), onUninstall: vi.fn() });
const missing = (roots: SkillRoot[]): SkillRoot[] => roots.map((root) => root.target === "antigravity" ? { ...root, status: "notInstalled", available: false } : root);

describe("Skill targets", () => {
  const card = (skill: ManagedSkill, roots: SkillRoot[]) =>
    renderToStaticMarkup(<ManagedSkillCard skill={skill} roots={roots} selected={false} busy={false} updateAvailable={false} {...handlers()} />);

  it("hides a tool that is not installed but keeps its switch while it is still enabled", async () => {
    const { skills: [skill], roots } = await createSkillsMock().getSkillCatalog();
    expect(card(skill, roots)).toContain("Antigravity");
    expect(card(skill, missing(roots))).not.toContain("Antigravity");
    const enabled = { ...skill, targets: { ...skill.targets, antigravity: true } };
    expect(card(enabled, missing(roots))).toContain("Antigravity");
  });

  it("offers takeover only for an original that is in use", async () => {
    const { skills: [skill], roots } = await createSkillsMock().getSkillCatalog();
    expect(card(skill, roots)).not.toContain("接管 ");
    const kept = { ...skill, externalTargets: { ...noTargets(), codex: true } };
    expect(card(kept, roots)).toContain("接管 code-review · Codex");
    expect(card({ ...kept, targets: noTargets() }, roots)).not.toContain("接管 ");
  });

  it("explains why a tool cannot be selected", async () => {
    const { roots } = await createSkillsMock().getSkillCatalog();
    const html = renderToStaticMarkup(<SkillTargetsPicker value={{ ...noTargets(), antigravity: true }} onChange={vi.fn()} disabled={false} roots={missing(roots)} />);
    expect(html).toContain("没有检测到 Antigravity");
    expect(html.match(/disabled=""/g)).toHaveLength(1);
    expect(html).not.toContain('aria-checked="true"');
  });
});

describe("Skill sync preview and check", () => {
  const plan = (...actions: SkillSyncAction[]): SkillSyncPreview => ({
    items: actions.map((action, index) => ({ id: "id", directory: `demo-${index}`, target: "codex", action, detail: null })),
    skippedTargets: [], movesLibrary: false, token: "token",
  });
  const settings = { location: "app", syncMethod: "copy" } as const;
  const applyDisabled = (preview: SkillSyncPreview, next: typeof settings | null) => {
    const html = renderToStaticMarkup(<SkillSyncPlan plan={preview} settings={next} busy={false} onApply={vi.fn()} onBack={vi.fn()} />);
    return /<button[^>]*disabled=""[^>]*>(执行同步|保存并同步)<\/button>/.test(html);
  };

  it("lets an ordinary sync skip conflicts but blocks a settings change", () => {
    expect(applyDisabled(plan("update", "modifiedCopy"), null)).toBe(false);
    expect(applyDisabled(plan("update", "modifiedCopy"), settings)).toBe(true);
    expect(applyDisabled(plan("update"), settings)).toBe(false);
    // 设置本身要保存，没有目录改动也得能执行；普通同步没有可做的就不给点。
    expect(applyDisabled(plan(), settings)).toBe(false);
    expect(applyDisabled(plan(), null)).toBe(true);
    expect(applyDisabled(plan("externalLink"), null)).toBe(true);
  });

  it("shows advice for every issue and offers a sync only when something is out of sync", async () => {
    const report = await createSkillsMock().diagnoseSkills();
    const html = renderToStaticMarkup(<SkillDoctor report={report} busy={false} onSync={vi.fn()} />);
    expect(html).toContain("链接已失效");
    expect(html).toContain("重新同步</button>");
    expect(html).not.toContain("skills.");
    const clean = renderToStaticMarkup(<SkillDoctor report={{ issues: [], entries: [], sharedNames: [] }} busy={false} onSync={vi.fn()} />);
    expect(clean).toContain("没有发现问题");
    expect(clean).not.toContain("重新同步</button>");
  });
});
