import { Link } from "react-router-dom";
import { quietButton, solidButton } from "@/components/ui/Button";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";

export default function NotFoundPage() {
  const t = useT();
  const path = useLocalizedPath();
  useSeo({ title: t("notFound.heading"), description: t("notFound.desc"), lang: useLang(), indexable: false });

  return (
    <div className="wrap flex min-h-[70vh] flex-col items-center justify-center py-20 text-center">
      <h1 className="title-page">{t("notFound.heading")}</h1>
      <p className="lead mt-5 max-w-[36em]">{t("notFound.desc")}</p>
      <p className="mt-9 flex flex-wrap justify-center gap-3">
        <Link to={path("")} className={solidButton}>
          {t("notFound.home")}
        </Link>
        <Link to={path("docs")} className={quietButton}>
          {t("nav.docs")}
        </Link>
      </p>
    </div>
  );
}
