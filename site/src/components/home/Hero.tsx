import { Link } from "react-router-dom";
import { AppShot } from "@/components/home/AppShot";
import { quietButton, solidButton } from "@/components/ui/Button";
import { PlatformIcon } from "@/components/ui/PlatformIcon";
import { siteConfig } from "@/config/site";
import { platforms } from "@/data/platforms";
import { useLatestRelease } from "@/hooks/useRelease";
import { useLocalizedPath, useT } from "@/hooks/useLang";
import { resolveDownload } from "@/lib/releases";
import { cn, externalLinkProps } from "@/lib/utils";

export function Hero() {
  const t = useT();
  const path = useLocalizedPath();
  const { release } = useLatestRelease();
  const wide = "w-full sm:w-auto";

  return (
    <section aria-labelledby="hero-title" className="pt-14 sm:pt-20 lg:pt-24">
      <div className="wrap text-center">
        <h1 id="hero-title" className="title-hero">
          <span className="block">{t("hero.line1.heading")}</span>
          <span className="block">{t("hero.line2.heading")}</span>
        </h1>
        <p className="lead mx-auto mt-6 max-w-[35em]">{t("hero.lead")}</p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row sm:flex-wrap">
          {/* 四种按钮都写在页面里，由 <html data-os> 选出一种，见 styles.css */}
          {platforms.map((platform) => (
            <div key={platform.id} data-for-os={platform.id} className={wide}>
              <a href={resolveDownload(platform, release).href} className={cn(solidButton, wide)}>
                <PlatformIcon id={platform.id} size={17} />
                {t(`hero.download.${platform.id}`)}
              </a>
            </div>
          ))}
          <div data-for-os="other" className={wide}>
            <Link to={path("download")} className={cn(solidButton, wide)}>
              {t("hero.download.other")}
            </Link>
          </div>
          <a href={siteConfig.github.url} {...externalLinkProps} className={cn(quietButton, wide)}>
            {t("footer.source")}
          </a>
        </div>
        <div className="mt-5 text-[0.94rem] text-text-secondary">
          {platforms.map((platform) => (
            <p key={platform.id} data-for-os={platform.id}>
              {t("hero.free")}
              <Link to={path("download")} className="link ml-1.5">
                {t(`hero.others.${platform.id}`)}
              </Link>
            </p>
          ))}
          <p data-for-os="other">{t("hero.freeAll")}</p>
        </div>
      </div>
      <div className="stage mt-12 px-4 py-4 sm:mt-16 sm:px-10 sm:py-12 lg:py-20">
        <span aria-hidden="true" className="wallpaper" />
        <AppShot id="overview" className="rise" />
      </div>
    </section>
  );
}
