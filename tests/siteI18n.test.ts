import { describe, expect, it } from "vitest";
import { checkTranslations } from "../site/scripts/check-i18n.mjs";

describe("site translation references", () => {
  it("rejects a step prefix absent from both languages", () => {
    const sources = { "features.ts": 'const steps = [{ i18nPrefix: "steps.s4" }];' };
    expect(checkTranslations(sources, { zh: {}, en: {} })).toEqual(expect.arrayContaining([
      "zh: missing steps.s4.title", "en: missing steps.s4.desc",
    ]));
  });
  it("rejects literal references and one-language gaps", () => {
    const sources = { "Page.tsx": 't("heading"); t("missing");' };
    expect(checkTranslations(sources, { zh: { heading: "标题" }, en: {} })).toContain("en: missing heading");
    expect(checkTranslations(sources, { zh: {}, en: {} })).toContain("zh: missing missing");
  });
  it("accepts complete step dictionaries and ignores commented references", () => {
    const sources = { "Page.tsx": '// t("not-a-reference")\nconst steps = [{ i18nPrefix: "steps.s1" }];' };
    const dictionary = { "steps.s1.title": "Start", "steps.s1.desc": "Install" };
    expect(checkTranslations(sources, { zh: dictionary, en: dictionary })).toEqual([]);
  });
  it("checks both branches of a condition", () => {
    const sources = { "Page.tsx": 't(open ? "menu.close" : "menu.open");' };
    const dictionary = { "menu.close": "Close" };
    expect(checkTranslations(sources, { zh: dictionary, en: dictionary })).toContain("zh: missing menu.open");
  });
  it("reports entries that no source uses", () => {
    const sources = { "Page.tsx": 't("used"); t(`shot.${id}.title`);' };
    const dictionary = { used: "a", stale: "b", "shot.one.title": "c", "shot.one.note": "d" };
    expect(checkTranslations(sources, { zh: dictionary, en: dictionary })).toEqual(["unused stale", "unused shot.one.note"]);
  });
  it("rejects a template that matches no entry", () => {
    const sources = { "Page.tsx": "t(`shot.${id}.title`);" };
    expect(checkTranslations(sources, { zh: {}, en: {} })).toEqual(["no key matches shot.*.title"]);
  });
  it("requires every platform to have its own texts", () => {
    const sources = { "platforms.ts": 'export const platforms = [{ id: "linux" }];' };
    expect(checkTranslations(sources, { zh: {}, en: {} })).toEqual(expect.arrayContaining([
      "zh: missing platform.linux.requires", "en: missing hero.download.linux",
    ]));
  });
});
