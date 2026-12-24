import { Link } from "react-router-dom";
import { SideIndex } from "@/components/SideIndex";
import { siteConfig } from "@/config/site";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";
import { contentOf } from "@/lib/content";
import { formatDate } from "@/lib/utils";

/** 日期手工维护：改了哪份正文就同时改它的日期。 */
const PAGES = {
  privacy: { i18nPrefix: "privacy", updated: "2026-12-23", other: "terms" },
  terms: { i18nPrefix: "terms", updated: "2026-12-23", other: "privacy" },
} as const;

export default function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const t = useT();
  const lang = useLang();
  const path = useLocalizedPath();
  const Content = contentOf(lang, kind);
  const { i18nPrefix, updated, other } = PAGES[kind];
  useSeo({ title: t(`${i18nPrefix}.title`), description: t(`${i18nPrefix}.seoDesc`), lang, type: "article" });

  return (
    <div className="wrap grid gap-x-16 pt-12 lg:grid-cols-[minmax(0,1fr)_16rem] lg:pt-16">
      {Content && (
        <Content>
          {({ html, toc }) => (
            <>
              <article className="min-w-0 max-w-prose">
                <h1 className="title-page">{t(`${i18nPrefix}.title`)}</h1>
                <p className="mt-4 text-text-secondary">
                  {t("common.updated", { date: formatDate(updated, lang) })}
                </p>
                <div className="prose-doc mt-8" dangerouslySetInnerHTML={{ __html: html }} />
                <p className="mt-14 flex flex-wrap gap-x-7 gap-y-2 border-t border-border pt-5">
                  <Link to={path(other)} className="link">
                    {t(`${PAGES[other].i18nPrefix}.title`)}
                  </Link>
                  <a href={`mailto:${siteConfig.author.email}`} className="link">
                    {siteConfig.author.email}
                  </a>
                </p>
              </article>
              <SideIndex
                items={toc.filter(({ level }) => level === 2)}
                className="sticky top-8 hidden max-h-[calc(100vh-4rem)] self-start overflow-y-auto lg:block"
              />
            </>
          )}
        </Content>
      )}
    </div>
  );
}
