import { Link } from "react-router-dom";
import { SectionHead } from "@/components/home/SectionHead";
import { useLocalizedPath, useT } from "@/hooks/useLang";

/**
 * 什么情况下换 Key、停多久。数字来自 src-tauri/src/health.rs 和 quota_window.rs 的常量，
 * tests/siteFacts.test.ts 会核对，改了规则要同步这里和文档 routing.md。
 *
 * code 是上游返回的状态码；没有状态码的两种情况用词条 codeKey。
 */
const RULES: { id: string; code?: string; codeKey?: string; i18nPrefix: string }[] = [
  { id: "rejected", code: "401, 403", i18nPrefix: "rules.rejected" },
  { id: "missing", code: "404", i18nPrefix: "rules.missing" },
  { id: "limited", code: "429", i18nPrefix: "rules.limited" },
  { id: "broken", code: "5xx", i18nPrefix: "rules.broken" },
  { id: "timeout", codeKey: "rules.timeout.code", i18nPrefix: "rules.timeout" },
  { id: "empty", codeKey: "rules.empty.code", i18nPrefix: "rules.empty" },
];

const COLUMNS = "lg:grid lg:grid-cols-[10.5rem_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.5fr)] lg:gap-x-8";

export function RulesTable() {
  const t = useT();
  const path = useLocalizedPath();

  return (
    <section aria-labelledby="rules-title" className="section wrap !pt-0">
      <SectionHead
        id="rules-title"
        title={t("rules.heading")}
        lead={t("rules.body")}
        link={
          <Link to={path("docs/routing")} className="link">
            {t("rules.link")}
          </Link>
        }
      />

      <div role="table" aria-labelledby="rules-title" className="mt-10 border-y border-border lg:mt-14">
        <div role="row" className={`${COLUMNS} hidden border-b border-border py-3.5 text-[0.875rem] text-text-secondary`}>
          <span role="columnheader">{t("rules.colCode")}</span>
          <span role="columnheader">{t("rules.colReason")}</span>
          <span role="columnheader">{t("rules.colEffect")}</span>
          <span role="columnheader">{t("rules.colBack")}</span>
        </div>
        {RULES.map(({ id, code, codeKey, i18nPrefix }) => (
          <div
            key={id}
            role="row"
            className={`${COLUMNS} flex flex-col gap-y-1 border-b border-border py-6 last:border-b-0 lg:items-baseline`}
          >
            <span role="rowheader" className="text-[1.75rem] font-semibold leading-tight tracking-[-0.03em] tabular-nums">
              {codeKey ? t(codeKey) : code}
            </span>
            <span role="cell" className="font-semibold">
              {t(`${i18nPrefix}.name`)}
            </span>
            <span role="cell" className="clauses">
              {t(`${i18nPrefix}.effect`)}
            </span>
            <span role="cell" className="clauses text-text-secondary">
              <span className="lg:hidden">
                {t("rules.backShort")}
                {t("common.colon")}
              </span>
              {t(`${i18nPrefix}.back`)}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-6 max-w-[46rem] text-text-secondary">{t("rules.end")}</p>
    </section>
  );
}
