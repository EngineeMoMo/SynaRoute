import { ChevronDown } from "lucide-react";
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
    <ul className="space-y-1">
      {docs.map((item) => (
        <li key={item.slug}>
          <NavLink
            to={path(`docs/${item.slug}`)}
            className="block rounded-[10px] px-3.5 py-2 leading-snug text-text-secondary transition-colors hover:text-text-primary aria-[current=page]:bg-text-primary/[0.07] aria-[current=page]:font-semibold aria-[current=page]:text-text-primary"
          >
            {t(`${item.i18nPrefix}.title`)}
          </NavLink>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="wrap page grid gap-x-14 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_13rem]">
      <details className="group mb-9 rounded-[18px] bg-tile lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 font-semibold [&::-webkit-details-marker]:hidden">
          {t("docs.all")}
          <ChevronDown size={20} className="text-text-secondary transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="px-2 pb-2.5">{guides}</div>
      </details>
      <nav aria-label={t("docs.all")} className="sticky top-24 -ml-3.5 hidden self-start text-[0.94rem] lg:block">
        <p className="px-3.5 pb-2 font-semibold">{t("docs.all")}</p>
        {guides}
      </nav>
      {Content && (
        <Content>
          {({ html, toc }) => (
            <>
              <article className="min-w-0 max-w-prose">
                <h1 className="title-doc">{t(`${i18nPrefix}.title`)}</h1>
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
              <SideIndex items={toc} className="xl:block" />
            </>
          )}
        </Content>
      )}
    </div>
  );
}
