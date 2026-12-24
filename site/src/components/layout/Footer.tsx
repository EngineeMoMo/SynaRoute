import { Link } from "react-router-dom";
import { Logo } from "@/components/ui/Logo";
import { siteConfig } from "@/config/site";
import { docs } from "@/data/docs";
import { useLocalizedPath, useOtherLanguage, useT } from "@/hooks/useLang";
import { externalLinkProps } from "@/lib/utils";

const link = "underline-offset-4 hover:text-text-primary hover:underline";

export function Footer() {
  const t = useT();
  const path = useLocalizedPath();
  const other = useOtherLanguage();

  return (
    <footer className="mt-24 border-t border-border">
      <div className="wrap grid gap-x-8 gap-y-10 py-12 text-[0.94rem] sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
        <div className="max-w-xs">
          <Logo size={26} />
          <p className="mt-4 text-text-secondary">{t("footer.tagline")}</p>
        </div>

        <nav aria-label={t("footer.product")}>
          <h2 className="font-bold">{t("footer.product")}</h2>
          <ul className="mt-3 space-y-2 text-text-secondary">
            <li><Link className={link} to={path("features")}>{t("nav.features")}</Link></li>
            <li><Link className={link} to={path("download")}>{t("nav.download")}</Link></li>
            <li><Link className={link} to={path("changelog")}>{t("nav.changelog")}</Link></li>
            <li>
              <Link className={link} to={other.to} hrefLang={other.lang} lang={other.lang} state={{ keepScroll: true }}>
                {t("common.otherLanguage")}
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label={t("nav.docs")}>
          <h2 className="font-bold">
            <Link className="underline-offset-4 hover:underline" to={path("docs")}>{t("nav.docs")}</Link>
          </h2>
          <ul className="mt-3 space-y-2 text-text-secondary">
            {docs.map(({ slug, i18nPrefix }) => (
              <li key={slug}>
                <Link className={link} to={path(`docs/${slug}`)}>{t(`${i18nPrefix}.title`)}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label={t("footer.more")}>
          <h2 className="font-bold">{t("footer.more")}</h2>
          <ul className="mt-3 space-y-2 text-text-secondary">
            <li><Link className={link} to={path("privacy")}>{t("privacy.title")}</Link></li>
            <li><Link className={link} to={path("terms")}>{t("terms.title")}</Link></li>
            <li><a className={link} href={siteConfig.github.url} {...externalLinkProps}>{t("footer.source")}</a></li>
            <li><a className={link} href={siteConfig.github.issues} {...externalLinkProps}>{t("footer.issues")}</a></li>
            <li><a className={link} href={`mailto:${siteConfig.author.email}`}>{siteConfig.author.email}</a></li>
          </ul>
        </nav>
      </div>
      <div className="wrap border-t border-border py-6 text-sm text-text-secondary">
        {t("footer.copyright", { year: __BUILD_YEAR__ })}
      </div>
    </footer>
  );
}
