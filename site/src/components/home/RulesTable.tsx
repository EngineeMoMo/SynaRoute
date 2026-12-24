import { Link } from "react-router-dom";
import { useLocalizedPath, useT } from "@/hooks/useLang";

/**
 * 什么情况下换 Key、停多久。数字来自 src-tauri/src/health.rs 和 quota_window.rs 的常量，
 * tests/siteFacts.test.ts 会核对，改了规则要同步这里和文档 routing.md。
 *
 * code 是上游返回的状态码；没有状态码的两种情况用词条 codeKey。
 */
const RULES: { id: string; code?: string; codeKey?: string; i18nPrefix: string }[] = [
  { id: "rejected", code: "401 403", i18nPrefix: "rules.rejected" },
  { id: "missing", code: "404", i18nPrefix: "rules.missing" },
  { id: "limited", code: "429", i18nPrefix: "rules.limited" },
  { id: "broken", code: "5xx", i18nPrefix: "rules.broken" },
  { id: "timeout", codeKey: "rules.timeout.code", i18nPrefix: "rules.timeout" },
  { id: "empty", codeKey: "rules.empty.code", i18nPrefix: "rules.empty" },
];

export function RulesTable() {
  const t = useT();
  const path = useLocalizedPath();

  return (
    <section aria-labelledby="rules-title" className="border-t border-border">
      <div className="wrap py-16 lg:py-24">
        <div className="flex flex-col gap-x-16 gap-y-4 lg:flex-row lg:items-end lg:justify-between">
          <h2 id="rules-title" className="title-section">
            {t("rules.heading")}
          </h2>
          <p className="max-w-[34em] text-text-secondary">{t("rules.body")}</p>
        </div>

        <div role="table" aria-labelledby="rules-title" className="mt-10">
          <div role="row" className="hidden gap-x-8 border-b-2 border-border-strong pb-2 text-sm text-text-secondary lg:grid lg:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1.3fr)]">
            <span role="columnheader">{t("rules.colCode")}</span>
            <span role="columnheader">{t("rules.colReason")}</span>
            <span role="columnheader">{t("rules.colEffect")}</span>
            <span role="columnheader">{t("rules.colBack")}</span>
          </div>
          {RULES.map(({ id, code, codeKey, i18nPrefix }) => (
            <div
              key={id}
              role="row"
              className="grid gap-x-8 gap-y-1 border-b border-border py-4 lg:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1.3fr)] lg:items-baseline lg:py-3.5"
            >
              <span role="rowheader" className="font-label text-[1.75rem] font-semibold leading-tight tracking-tight lg:text-[2.1rem]">
                {codeKey ? t(codeKey) : code}
              </span>
              <span role="cell" className="text-lg font-bold">
                {t(`${i18nPrefix}.name`)}
              </span>
              <span role="cell">{t(`${i18nPrefix}.effect`)}</span>
              <span role="cell" className="flex gap-x-3 lg:text-text-secondary">
                <span className="shrink-0 text-text-secondary lg:hidden">{t("rules.backShort")}</span>
                {t(`${i18nPrefix}.back`)}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-6 max-w-[52em] text-text-secondary">
          {t("rules.end")}
          <Link to={path("docs/routing")} className="link ml-2">
            {t("rules.link")}
          </Link>
        </p>
      </div>
    </section>
  );
}
