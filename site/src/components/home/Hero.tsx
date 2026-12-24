import { Link } from "react-router-dom";
import { RoutingYard } from "@/components/home/RoutingYard";
import { solidButton } from "@/components/ui/Button";
import { platforms } from "@/data/platforms";
import { useLatestRelease } from "@/hooks/useRelease";
import { useLocalizedPath, useT } from "@/hooks/useLang";
import { resolveDownload } from "@/lib/releases";

export function Hero() {
  const t = useT();
  const path = useLocalizedPath();
  const { release } = useLatestRelease();

  return (
    <section aria-labelledby="hero-title">
      <div className="wrap grid items-end gap-x-14 gap-y-7 pt-8 sm:pt-12 lg:grid-cols-[minmax(0,1.62fr)_minmax(20rem,1fr)]">
        <h1 id="hero-title" className="hero-title">
          <span className="block">{t("hero.line1.heading")}</span>
          <span className="block">{t("hero.line2.heading")}</span>
        </h1>
        <div>
          <p className="max-w-[29em] text-[1.06rem] leading-[1.75] sm:text-lg">{t("hero.lead")}</p>
          <div className="mt-6">
            {/* 四种按钮都写在页面里，由 <html data-os> 选出一种，见 styles.css */}
            {platforms.map((platform) => (
              <div key={platform.id} data-for-os={platform.id} className="flex-wrap items-center gap-x-5 gap-y-3">
                <a href={resolveDownload(platform, release).href} className={solidButton}>
                  {t(`hero.download.${platform.id}`)}
                </a>
                <span className="text-[0.94rem] text-text-secondary">
                  {t("hero.free")}
                  <Link to={path("download")} className="link ml-1.5">
                    {t(`hero.others.${platform.id}`)}
                  </Link>
                </span>
              </div>
            ))}
            <div data-for-os="other" className="flex-wrap items-center gap-x-5 gap-y-3">
              <Link to={path("download")} className={solidButton}>
                {t("hero.download.other")}
              </Link>
              <span className="text-[0.94rem] text-text-secondary">{t("hero.freeAll")}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-4 sm:mt-6 lg:mt-3">
        <RoutingYard />
      </div>
    </section>
  );
}
