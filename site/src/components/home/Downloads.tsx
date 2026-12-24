import { Link } from "react-router-dom";
import { DownloadList, VersionLine } from "@/components/DownloadList";
import { LogoMark } from "@/components/ui/Logo";
import { useLocalizedPath, useT } from "@/hooks/useLang";

export function Downloads() {
  const t = useT();
  const path = useLocalizedPath();
  return (
    <section aria-labelledby="download-title" className="section !pt-0">
      <div className="wrap">
        <div className="mx-auto max-w-[44rem] text-center">
          <span aria-hidden="true" className="mb-8 inline-block rounded-[26px] shadow-[0_24px_48px_-16px_rgb(var(--primary)/0.6)]">
            <LogoMark size={112} />
          </span>
          <h2 id="download-title" className="title-section">
            {t("home.download.heading")}
          </h2>
          <VersionLine className="lead mt-5" />
        </div>
        <DownloadList />
        <p className="mt-9 text-center">
          <Link to={path("download")} className="link">
            {t("home.download.link")}
          </Link>
        </p>
      </div>
    </section>
  );
}
