import type { Bill, Entry, Profile, Report } from "./agentHub";
import { startOfWeekKey } from "./usagePeriods";

export const flags: Record<string, [string, string]> = {
  disabled: ["已停用", "Disabled"], paused: ["熔断或模型暂停", "Circuit or model paused"],
  limited: ["上游限流", "Rate limited"], fallback: ["全组受限，兜底候选", "All limited; fallback"],
  model: ["避免替换指定模型", "Named model protected"], budget: ["已超预算", "Over budget"],
  balance: ["余额耗尽", "Balance exhausted"], kept: ["会话保持", "Affinity"], failures: ["有失败记录", "Failure history"],
  prefer: ["规则优先", "Preferred"], defer: ["规则后移", "Deferred"], observe: ["规则计数", "Observed"], quota: ["预计超过本地额度", "Local capacity risk"],
};

export function forecast(profile: Profile, usage: Report["windows"][string] | undefined, now: number) {
  if (!usage || !profile.capacity || !profile.hours || usage.reset <= now || (usage.reset - profile.resetAt) % (profile.hours * 3600000)) return null;
  const { last = 0, since = 0, samples = 0, baseline = 0, used } = usage;
  if (samples < 4 || last - since < 300000 || now < last || now - last > 3600000 || used <= baseline) return null;
  const at = now + Math.floor(Math.max(0, profile.capacity - used) * (last - since) / (used - baseline));
  return { at, early: at < usage.reset };
}

export function similarMemories(entries: Entry[]) {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\s\p{P}]+/gu, "");
  const rows = entries.filter(item => item.kind === "memory" && !item.archived && item.markdown.trim()).map(item => {
    const value = normalize(item.markdown.slice(0, 1536)).slice(0, 768);
    const pairs = new Set(Array.from(value, (_, index) => value.slice(index, index + 2)));
    return { item, value, title: normalize(item.title), pairs };
  });
  const matches: { first: Entry; second: Entry; conflict: boolean }[] = [];
  for (const [index, left] of rows.entries()) {
    for (const right of rows.slice(index + 1)) {
      if (left.item.project && right.item.project && left.item.project !== right.item.project) continue;
      if (!left.item.clients.some(client => right.item.clients.includes(client))) continue;
      const sameTitle = !!left.title && left.title === right.title;
      const conflict = sameTitle && left.value !== right.value;
      let common = 0;
      for (const pair of left.pairs) if (right.pairs.has(pair)) common++;
      if (conflict || (common > 0 && 2 * common >= .82 * (left.pairs.size + right.pairs.size))) {
        matches.push({ first: left.item, second: right.item, conflict });
        if (matches.length === 12) return matches;
      }
    }
  }
  return matches;
}

export function memoryCandidates(markdown: string) {
  const result = new Set<string>();
  let code = false;
  for (const line of markdown.slice(0, 256000).split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) { code = !code; continue; }
    const text = line.trim();
    if (code || text.length < 5 || text.length > 320 || /api.?key|secret|password|token\s*[:=]|bearer |sk-|密码|密钥|凭据|@/i.test(text)) continue;
    if (/记住|偏好|约定|始终|不要|请用|必须|优先|默认|remember|prefer|always|never|convention|please use/i.test(text)) result.add(text);
    if (result.size >= 12) break;
  }
  return [...result];
}

export function billDate(row: Bill) { return row.day || ""; }
export type Period = "day" | "week" | "month";
export const dimensions = ["project", "category", "model", "keyId"] as const;
export type Dimension = typeof dimensions[number];
export type Filters = Partial<Record<Dimension | "from" | "to" | "month" | "session", string>>;
export const dimensionValue = (row: Bill, field: Dimension) => row[field] ?? "-";
export function filterBills(rows: Bill[], filters: Filters) {
  return rows.filter(row => {
    if (dimensions.some(field => filters[field] && dimensionValue(row, field) !== filters[field])) return false;
    if (filters.session && !row.session.includes(filters.session.trim().toLowerCase())) return false;
    const date = billDate(row);
    if (!date) return !(filters.from || filters.to || filters.month);
    return (!filters.month || date.startsWith(`${filters.month}-`)) && (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
  });
}

export function costBuckets(rows: Bill[], period: Period | "keyId") {
  const buckets = new Map<string, Bill[]>();
  for (const row of rows) {
    const date = billDate(row);
    if (!date && period !== "keyId") continue;
    const name = period === "keyId" ? row.keyId : period === "day" ? date : period === "month" ? date.slice(0, 7) : startOfWeekKey(new Date(`${date}T12:00:00`));
    const group = buckets.get(name);
    if (group) group.push(row); else buckets.set(name, [row]);
  }
  const result = Array.from(buckets, ([name, parts]) => ({ name, ...totals(parts) }));
  if (period === "keyId") return result.filter(item => item.savings !== null).sort((left, right) => (right.savings ?? 0) - (left.savings ?? 0));
  return result.sort((left, right) => right.name.localeCompare(left.name));
}

export const attempts = (row: Bill) => row.requests + (row.attemptsFailed ?? 0);
export function totals(rows: Bill[]) {
  const sum = (read: (row: Bill) => number) => rows.reduce((total, row) => total + read(row), 0);
  const missing = sum(row => row.missing + row.unpriced);
  const known = sum(attempts) > missing;
  const tokens = sum(row => row.usage.input + row.usage.output + (row.usage.cacheRead ?? 0) + (row.usage.cacheCreation ?? 0));
  const failed = sum(row => row.attemptsFailed ?? 0), retryUnknown = sum(row => row.retryUnknown ?? 0);
  return { requests: sum(attempts), missing, tokens, cost: known ? sum(row => row.costNano) : null,
    savings: known ? sum(row => row.savingsNano) : null, unit: known && !missing && tokens > 0 ? sum(row => row.costNano) * 1e6 / tokens : null,
    failed, retry: failed && retryUnknown >= failed ? null : sum(row => row.retryNano ?? 0), retryUnknown,
    cancelled: sum(row => row.cancelled ?? 0), interrupted: sum(row => row.interrupted ?? 0) };
}

export function billCsv(rows: Bill[]) {
  const cell = (item: string | number) => {
    const text = typeof item === "string" && /^[\s\uFEFF]*[=+@-]/u.test(item) ? `'${item}` : String(item);
    return `"${text.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + [["day", "client", "project_digest", "session_digest", "key_id", "model", "attempts", "tokens", "estimated_usd", "saved_usd", "unknown", "failed_estimated_usd", "failed_unknown", "cancelled", "interrupted"], ...rows.map(row => {
    const total = totals([row]);
    return [billDate(row), row.category, row.project ?? "", row.session, row.keyId, row.model, total.requests, total.tokens,
      total.cost === null ? "" : total.cost / 1e9, total.savings === null ? "" : total.savings / 1e9, total.missing,
      total.retry === null ? "" : total.retry / 1e9, total.retryUnknown, total.cancelled, total.interrupted];
  })].map(line => line.map(cell).join(",")).join("\r\n");
}

export function diffLines(previous: unknown, next: unknown) {
  const lines = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? "").split("\n");
  const before = lines(previous), after = lines(next);
  const changes = [];
  for (let index = 0; index < Math.max(before.length, after.length); index++) {
    if (before[index] === after[index]) continue;
    if (before[index] !== undefined) changes.push(`− ${before[index]}`);
    if (after[index] !== undefined) changes.push(`+ ${after[index]}`);
  }
  return changes.join("\n");
}
