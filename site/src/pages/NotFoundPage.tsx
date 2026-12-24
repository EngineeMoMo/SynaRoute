import { Link } from "react-router-dom";
import { solidButton } from "@/components/ui/Button";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";

export default function NotFoundPage() {
  const t = useT();
  const path = useLocalizedPath();
  useSeo({ title: t("notFound.heading"), description: t("notFound.desc"), lang: useLang(), indexable: false });

  return (
    <div className="pt-12 lg:pt-20">
      <div className="wrap">
        <h1 className="title-page">{t("notFound.heading")}</h1>
        <p className="mt-5 max-w-[36em] text-lg text-text-secondary">{t("notFound.desc")}</p>
        <p className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
          <Link to={path("")} className={solidButton}>
            {t("notFound.home")}
          </Link>
          <Link to={path("docs")} className="link">
            {t("nav.docs")}
          </Link>
        </p>
      </div>
      {/* 一条到这里为止的线路，和首页同一套图形 */}
      <svg viewBox="0 0 1440 120" aria-hidden="true" className="mt-16 block w-full overflow-visible">
        <path d="M-480 60 H900" strokeWidth="14" className="stroke-rail" />
        <path d="M900 24 V96" strokeWidth="14" className="stroke-danger" />
      </svg>
    </div>
  );
}
