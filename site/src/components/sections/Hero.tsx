import { Check, Github } from "lucide-react";
import { Container } from "@/components/ui/Section";
import { ButtonExternal } from "@/components/ui/Button";
import { HeroDownloadButton, HeroPlatformLink, PlatformBadges } from "@/components/DownloadUI";
import { Screenshot } from "@/components/ui/Screenshot";
import { heroScreenshot, responsiveScreenshotSrcSet } from "@/data/screenshots";
import { siteConfig } from "@/config/site";
import { useLatestRelease } from "@/hooks/useRelease";
import { useT } from "@/hooks/useLang";
import { useTheme } from "@/hooks/useTheme";

const heroSignals = [
  "hero.signalFailover",
  "hero.signalProfiles",
  "hero.signalAffinity",
] as const;

export function Hero() {
  const t = useT();
  const { theme } = useTheme();
  const { release } = useLatestRelease();

  return (
    <section className="relative overflow-hidden pt-24 sm:pt-28 lg:pt-32">
      <Container>
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-16">
          <div className="min-w-0 max-w-2xl text-center lg:text-left">
            <p className="animate-fade-in inline-flex items-center gap-2 rounded-pill border border-border bg-surface/80 px-3.5 py-1.5 text-xs font-medium text-text-secondary backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
              {t("hero.badge")}
            </p>

            <h1 className="animate-fade-up mt-6 text-balance text-hero-xs font-semibold tracking-[-0.04em] text-text-primary xs:text-hero-sm sm:text-hero lg:max-w-[13ch]">
              <span className="block">{t("hero.titleLead")}</span>
              <span className="block">{t("hero.titleTail")}</span>
            </h1>

            <p className="animate-fade-up mx-auto mt-7 max-w-xl text-balance text-base leading-relaxed text-text-primary sm:text-lg lg:mx-0">
              {t("hero.desc")}
            </p>
            <p className="animate-fade-up mx-auto mt-4 max-w-lg text-balance text-sm leading-relaxed text-text-secondary sm:text-[15px] lg:mx-0">
              {t("hero.descSecond")}
            </p>

            <div className="animate-fade-up mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
              <HeroDownloadButton />
              <ButtonExternal href={siteConfig.github.url} variant="outline" size="xl" className="w-full sm:w-auto">
                <Github size={19} aria-hidden="true" />
                {t("hero.ctaSecondary")}
              </ButtonExternal>
            </div>

            <div className="animate-fade-up mt-3 flex justify-center lg:justify-start">
              <HeroPlatformLink />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 lg:justify-start">
              <PlatformBadges />
              <span aria-hidden="true" className="hidden h-3.5 w-px bg-border sm:block" />
              <p className="text-xs text-text-secondary">
                {t("hero.versionPrefix")} <span className="font-mono">{release.version}</span>
              </p>
            </div>
          </div>

          <div className="relative min-w-0 lg:-mr-12">
            <div className="overflow-hidden rounded-[1.75rem] border border-border bg-surface/90 p-2 shadow-raised backdrop-blur-sm sm:p-3">
              <div className="flex items-center justify-between px-3 py-2.5 sm:px-4">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-danger/70" />
                    <span className="h-2 w-2 rounded-full bg-warning/70" />
                    <span className="h-2 w-2 rounded-full bg-success/70" />
                  </span>
                  <span className="text-xs font-medium text-text-secondary">SynaRoute</span>
                </div>
                <span className="text-[11px] font-medium text-text-secondary">
                  {t("hero.previewStatus")}
                </span>
              </div>

              <div className="overflow-hidden rounded-[1.25rem] border border-border bg-background">
                <Screenshot
                  src={theme === "dark" ? heroScreenshot.dark : heroScreenshot.light}
                  srcSet={responsiveScreenshotSrcSet(theme === "dark" ? heroScreenshot.dark : heroScreenshot.light)}
                  sizes="(min-width: 1024px) min(58vw, 720px), 100vw"
                  alt={t("hero.screenshotAlt")}
                  width={heroScreenshot.width}
                  height={heroScreenshot.height}
                  eager
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-4">
                <div>
                  <p className="text-sm font-semibold text-text-primary">{t("hero.previewLabel")}</p>
                  <p className="mt-0.5 text-xs text-text-secondary">{t("hero.previewDetail")}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-16 grid border-y border-border sm:grid-cols-3 sm:divide-x sm:divide-border">
          {heroSignals.map((key) => (
            <div key={key} className="flex items-center gap-3 px-1 py-4 text-sm text-text-secondary sm:px-6 sm:py-5">
              <Check size={16} className="shrink-0 text-primary" aria-hidden="true" />
              <span>{t(key)}</span>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
