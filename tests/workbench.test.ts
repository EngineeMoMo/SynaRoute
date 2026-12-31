import { describe, expect, it } from "vitest";
import { defaultProfile, groupBills, type Bill, type Entry } from "../src/lib/agentHub";
import { billCsv, costBuckets, diffLines, filterBills, forecast, memoryCandidates, similarMemories, totals } from "../src/lib/workbench";

const row: Bill = {
  category: "codex", session: "abcd", project: "project-digest", keyId: "key-one", model: "model", requests: 1,
  failovers: 0, usage: { input: 40, output: 10, cacheRead: 30, cacheCreation: 20 }, costNano: 2000,
  savingsNano: 80, missing: 0, unpriced: 0, updatedAt: 1, day: "2026-12-31",
};
const entry: Entry = { id: "one", title: "Language", kind: "memory", markdown: "Please use English.", clients: ["codex"], project: null, archived: false, pinned: false };

describe("local forecasts", () => {
  const profile = { ...defaultProfile(), resetAt: 0, capacity: 100, hours: 2 };
  const usage = { samples: 4, since: 0, last: 300000, used: 80, baseline: 20, reset: 7200000 };
  it("requires enough recent, growing data within the configured window", () => {
    expect(forecast(profile, usage, 300000)).toEqual({ at: 400000, early: true });
    for (const change of [{ samples: 3 }, { last: 299999 }, { reset: 7200010 }, { baseline: 80 }]) {
      expect(forecast(profile, { ...usage, ...change }, 300000)).toBeNull();
    }
    expect(forecast(profile, usage, 3900001)).toBeNull();
    expect(forecast(profile, usage, usage.reset)).toBeNull();
    expect(forecast(profile, undefined, 300000)).toBeNull();
  });
});

describe("session cost analysis", () => {
  it("filters raw attempts before grouping and separates projects and clients", () => {
    const rows = [row, { ...row, keyId: "key-two" }, { ...row, project: null }, { ...row, category: "claude-cli" as const }, { ...row, day: "2027-01-01" }];
    expect(groupBills(rows)).toHaveLength(3);
    const filtered = filterBills(rows, { project: "project-digest", category: "codex", keyId: "key-one", model: "model", month: "2026-12", session: "AB" });
    expect(filtered).toEqual([row]);
    expect(groupBills(filtered)[0].cost).toBe(2000);
    expect(filterBills(rows, { project: "-" })).toEqual([rows[2]]);
    expect(filterBills(rows, { from: "2027-01-01", to: "2027-01-01" })).toEqual([rows[4]]);
  });

  it("does not invent a date for legacy rows or split a local week at New Year", () => {
    const rows = [row, { ...row, day: "2027-01-01" }, { ...row, day: undefined }];
    expect(costBuckets(rows, "day")).toHaveLength(2);
    expect(costBuckets(rows, "week")).toMatchObject([{ name: "2026-12-28", requests: 2 }]);
    expect(costBuckets(rows, "month").map(item => item.name)).toEqual(["2027-01", "2026-12"]);
    expect(filterBills(rows, { to: "2027-01-01" })).toHaveLength(2);
    expect(totals(filterBills(rows, {})).requests).toBe(3);
  });

  it("keeps retry costs inside the total and never prices unknown attempts as free", () => {
    const retry = { ...row, requests: 0, attemptsFailed: 1, retryNano: 2000 };
    expect(totals([row, retry])).toMatchObject({ requests: 2, tokens: 200, cost: 4000, retry: 2000, unit: 20000000 });
    const unknown = { ...retry, unpriced: 1, costNano: 0, retryNano: 0, retryUnknown: 1 };
    expect(totals([unknown])).toMatchObject({ missing: 1, retry: null, cost: null, unit: null, savings: null });
    expect(totals([row, unknown])).toMatchObject({ requests: 2, cost: 2000, unit: null, retry: null });
    expect(costBuckets([row, { ...row, keyId: "other", savingsNano: 100 }], "keyId")[0].name).toBe("other");
  });

  it("quotes CSV, neutralizes leading formulas and leaves unknown money blank", () => {
    const csv = billCsv([{ ...row, keyId: "\t=SUM(3,4)", model: '+"test"\nnext', missing: 1, requests: 0, attemptsFailed: 1, retryUnknown: 1 }]);
    expect(csv.startsWith('\uFEFF"day","client"')).toBe(true);
    expect(csv).toContain(`"'\t=SUM(3,4)"`);
    expect(csv).toContain(`"'+""test""\nnext"`);
    expect(csv).toContain('"100","","","1","","1"');
    expect(csv).not.toContain('"0.000002"');
  });
});

describe("memory review", () => {
  it("finds normalized duplicates, flags conflicts and skips disjoint scopes", () => {
    expect(similarMemories([entry, { ...entry, id: "two", markdown: "PLEASE use English!" }])[0].conflict).toBe(false);
    const project = { ...entry, id: "project", project: "project", markdown: "请用中文回答" };
    expect(similarMemories([entry, project])[0].conflict).toBe(true);
    expect(similarMemories([project, { ...project, project: "different" }])).toEqual([]);
    expect(similarMemories([entry, { ...entry, archived: true }, { ...entry, clients: ["claude-cli"] }])).toEqual([]);
  });
  it("excludes secrets, duplicate preferences and fenced examples", () => {
    expect(memoryCandidates("请用中文回答\n请用中文回答\n```text\nalways run tests\n```\nprefer test@example.org\nremember api_key: sample\nNever deploy directly"))
      .toEqual(["请用中文回答", "Never deploy directly"]);
  });
  it("shows only changed lines and preserves removals", () => {
    expect(diffLines("abc\nbefore", "abc\nafter")).toBe("− before\n+ after");
    expect(diffLines({ value: "same" }, { value: "same" })).toBe("");
    expect(diffLines(["removed"], [])).toContain('−   "removed"');
  });
});
