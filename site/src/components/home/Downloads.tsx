import { Link } from "react-router-dom";
import { DownloadList, VersionLine } from "@/components/DownloadList";
import { useLocalizedPath, useT } from "@/hooks/useLang";

export function Downloads() {
  const t = useT();
  const path = useLocalizedPath();
  return (
    <section aria-labelledby="download-title" className="border-t border-border">
      <div className="wrap grid gap-x-16 gap-y-8 pt-16 lg:pt-24 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div>
          <h2 id="download-title" className="title-section">
            {t("home.download.heading")}
          </h2>
          <VersionLine className="mt-5" />
          <p className="mt-3">
            <Link to={path("download")} className="link">
              {t("home.download.link")}
            </Link>
          </p>
        </div>
        <DownloadList />
      </div>
    </section>
  );
}
