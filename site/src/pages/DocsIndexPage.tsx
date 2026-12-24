import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { PageIcon, type PageIconId } from "@/components/ui/PageIcon";
import { docs } from "@/data/docs";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";

/** 键是 data/docs.ts 里的 slug */
const ICONS: Record<string, PageIconId> = {
  cli: "terminal",
  clients: "apps",
  routing: "policies",
  brain: "brain",
  mcp: "mcp",
  skills: "skills",
};

export default function DocsIndexPage() {
  const t = useT();
  const path = useLocalizedPath();
  useSeo({ title: t("docs.seoTitle"), description: t("docs.seoDesc"), lang: useLang() });

  return (
    <div className="wrap page">
      <h1 className="title-page text-center">{t("docs.heading")}</h1>
      <p className="lead mx-auto mt-5 max-w-[40em] text-center">{t("docs.lead")}</p>
      <ul className="mt-12 grid gap-5 sm:mt-16 sm:grid-cols-2 lg:grid-cols-3">
        {docs.map(({ slug, i18nPrefix }) => (
          <li key={slug} className="tile group relative p-7 transition-colors duration-200 hover:bg-surface-hover sm:p-8">
            <PageIcon id={ICONS[slug]} size={48} />
            <h2 className="title-tile mt-7">
              {/* 整块都能点：链接的热区铺满色块 */}
              <Link to={path(`docs/${slug}`)} className="before:absolute before:inset-0 before:rounded-tile">
                {t(`${i18nPrefix}.title`)}
              </Link>
            </h2>
            <p className="mt-2 text-text-secondary">{t(`${i18nPrefix}.desc`)}</p>
            <ChevronRight
              size={22}
              strokeWidth={2}
              aria-hidden="true"
              className="absolute right-7 top-7 text-text-muted transition-transform duration-200 group-hover:translate-x-0.5 sm:right-8 sm:top-8"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
