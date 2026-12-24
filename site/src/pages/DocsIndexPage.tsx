import { Link } from "react-router-dom";
import { docs } from "@/data/docs";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";

export default function DocsIndexPage() {
  const t = useT();
  const path = useLocalizedPath();
  useSeo({ title: t("docs.seoTitle"), description: t("docs.seoDesc"), lang: useLang() });

  return (
    <div className="wrap pt-12 lg:pt-16">
      <h1 className="title-page">{t("docs.heading")}</h1>
      <p className="mt-5 max-w-[44em] text-lg text-text-secondary">{t("docs.lead")}</p>
      <ul className="mt-10 border-t border-border">
        {docs.map(({ slug, i18nPrefix }) => (
          <li key={slug} className="group relative grid gap-x-10 gap-y-1 border-b border-border py-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] md:items-baseline">
            <h2 className="text-[1.35rem] font-bold leading-snug">
              {/* 整行都能点：链接的热区铺满这一行 */}
              <Link
                to={path(`docs/${slug}`)}
                className="underline-offset-4 before:absolute before:inset-0 group-hover:underline"
              >
                {t(`${i18nPrefix}.title`)}
              </Link>
            </h2>
            <p className="text-text-secondary">{t(`${i18nPrefix}.desc`)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
