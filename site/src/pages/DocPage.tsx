import { NavLink, useParams } from "react-router-dom";
import { SideIndex } from "@/components/SideIndex";
import { siteConfig } from "@/config/site";
import { docs } from "@/data/docs";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";
import { contentOf } from "@/lib/content";
import { externalLinkProps } from "@/lib/utils";
import NotFoundPage from "@/pages/NotFoundPage";

export default function DocPage() {
  const { slug } = useParams();
  const doc = docs.find((item) => item.slug === slug);
  // key：换一篇文档时整页重建，手机上展开的目录随之收起
  return doc ? <Doc key={doc.slug} {...doc} /> : <NotFoundPage />;
}

function Doc({ slug, i18nPrefix }: (typeof docs)[number]) {
  const t = useT();
  const lang = useLang();
  const path = useLocalizedPath();
  const Content = contentOf(lang, slug);
  useSeo({ title: t(`${i18nPrefix}.title`), description: t(`${i18nPrefix}.desc`), lang, type: "article" });

  const guides = (
    <ul className="space-y-2.5">
      {docs.map((item) => (
        <li key={item.slug}>
          <NavLink
            to={path(`docs/${item.slug}`)}
            className="block leading-snug text-text-secondary underline-offset-4 hover:text-text-primary hover:underline aria-[current=page]:font-bold aria-[current=page]:text-text-primary"
          >
            {t(`${item.i18nPrefix}.title`)}
          </NavLink>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="wrap grid gap-x-14 pt-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:pt-14 xl:grid-cols-[14rem_minmax(0,1fr)_14rem]">
      <details className="mb-8 border-y border-border py-3 lg:hidden">
        <summary className="cursor-pointer font-bold">{t("docs.all")}</summary>
        <div className="py-3">{guides}</div>
      </details>
      <nav aria-label={t("docs.all")} className="sticky top-8 hidden self-start text-[0.96rem] lg:block">
        <p className="font-bold">{t("docs.all")}</p>
        <div className="mt-3">{guides}</div>
      </nav>
      {Content && (
        <Content>
          {({ html, toc }) => (
            <>
              <article className="min-w-0 max-w-prose">
                <h1 className="title-page !text-[clamp(2.1rem,1.6rem+2vw,3.1rem)]">{t(`${i18nPrefix}.title`)}</h1>
                <div className="prose-doc mt-7" dangerouslySetInnerHTML={{ __html: html }} />
                <p className="mt-14 border-t border-border pt-5 text-[0.94rem] text-text-secondary">
                  {t("docs.mistake")}{" "}
                  <a
                    href={`${siteConfig.github.url}/edit/master/site/src/content/${lang}/${slug}.md`}
                    {...externalLinkProps}
                    className="link"
                  >
                    {t("docs.edit")}
                  </a>
                </p>
              </article>
              <SideIndex items={toc} className="sticky top-8 hidden max-h-[calc(100vh-4rem)] self-start overflow-y-auto xl:block" />
            </>
          )}
        </Content>
      )}
    </div>
  );
}
