import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../src/pages/LogsPage.tsx", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../src/lib/i18n.ts", import.meta.url), "utf8");

describe("logs page incremental rendering", () => {
  it("caps the initial log render and exposes a show-more action", () => {
    // 500 条一次性挂载 ~1.2 万 DOM 节点；首屏按页增量渲染，用户点击再追加。
    expect(page).toContain("const LOG_PAGE_SIZE = 80");
    expect(page).toContain("const shown = visible.slice(0, shownCount)");
    expect(page).toContain("shown.map((e) =>");
    expect(page).not.toContain("visible.map((e) =>");
    expect(page).toContain('t("logs.showMore"');
    expect(i18n).toContain('"logs.showMore"');
  });

  it("resets paging when filters change and keeps it when new events arrive", () => {
    expect(page).toContain('const pageKey = `${filter ?? ""}:${catFilter ?? ""}:${query}`');
    expect(page).toContain("if (page.key !== pageKey) setPage({ key: pageKey, count: LOG_PAGE_SIZE });");
    expect(page).toContain("page.key === pageKey ? page.count : LOG_PAGE_SIZE");
    expect(page).toContain("count: shownCount + LOG_PAGE_SIZE");
  });
});
