import { Link } from "react-router-dom";
import { siteConfig } from "@/config/site";
import { useLocalizedPath, useT } from "@/hooks/useLang";
import { externalLinkProps } from "@/lib/utils";

const FACTS = [
  { i18nPrefix: "data.stored" },
  { i18nPrefix: "data.sent" },
  { i18nPrefix: "data.access" },
  { i18nPrefix: "data.collected" },
];

export function DataPrivacy() {
  const t = useT();
  const path = useLocalizedPath();
  return (
    <section aria-labelledby="data-title" className="border-t border-border">
      <div className="wrap grid gap-x-16 gap-y-8 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:py-24">
        <h2 id="data-title" className="title-section">
          {t("data.heading")}
        </h2>
        <div>
          <dl className="space-y-5">
            {FACTS.map(({ i18nPrefix }) => (
              <div key={i18nPrefix} className="grid gap-x-8 gap-y-1 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
                <dt className="text-lg font-bold leading-relaxed">{t(`${i18nPrefix}.name`)}</dt>
                <dd className="leading-relaxed text-text-secondary">{t(`${i18nPrefix}.desc`)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-7 flex flex-wrap gap-x-7 gap-y-2">
            <Link to={path("privacy")} className="link">
              {t("privacy.title")}
            </Link>
            <a href={siteConfig.github.url} {...externalLinkProps} className="link">
              {t("data.source")}
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}
