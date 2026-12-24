import { LockKeyhole } from "lucide-react";
import { Link } from "react-router-dom";
import { siteConfig } from "@/config/site";
import { useLocalizedPath, useT } from "@/hooks/useLang";
import { externalLinkProps } from "@/lib/utils";

const FACTS = ["stored", "sent", "access", "collected"];

/** 两种主题里都是深色的一段，所以外层直接套 .dark，颜色全部取深色那一组。 */
export function DataPrivacy() {
  const t = useT();
  const path = useLocalizedPath();
  return (
    <section aria-labelledby="data-title" className="stage dark bg-tile text-text-primary">
      <div className="wrap grid gap-x-20 gap-y-12 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:py-32">
        <div>
          <LockKeyhole size={60} strokeWidth={1.5} className="-ml-1 text-primary" aria-hidden="true" />
          <h2 id="data-title" className="title-section mt-7">
            {t("data.heading")}
          </h2>
          <p className="mt-7 flex flex-wrap gap-x-7 gap-y-2">
            <Link to={path("privacy")} className="link">
              {t("privacy.title")}
            </Link>
            <a href={siteConfig.github.url} {...externalLinkProps} className="link">
              {t("data.source")}
            </a>
          </p>
        </div>
        <dl className="divide-y divide-border">
          {FACTS.map((id) => (
            <div key={id} className="py-7 first:pt-0 last:pb-0 lg:first:pt-2">
              <dt className="title-tile">{t(`data.${id}.name`)}</dt>
              <dd className="mt-1.5 text-text-secondary">{t(`data.${id}.desc`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
