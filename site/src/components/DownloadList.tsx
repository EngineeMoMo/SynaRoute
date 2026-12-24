import { siteConfig } from "@/config/site";
import { platforms } from "@/data/platforms";
import { useLatestRelease } from "@/hooks/useRelease";
import { useLang, useT } from "@/hooks/useLang";
import { resolveDownload, resolveExtraDownloads, releaseUrl } from "@/lib/releases";
import { outlineButton } from "@/components/ui/Button";
import { cn, externalLinkProps, formatBytes, formatDate } from "@/lib/utils";

/**
 * 三个平台的安装包，首页和下载页共用。访客自己的系统那一行左边有标记（见 styles.css）。
 * 找不到安装包时链接指向 GitHub 发布页，不会出现点不动的按钮。
 */
export function DownloadList() {
  const t = useT();
  const { release } = useLatestRelease();

  return (
    <ul className="border-t border-border">
      {platforms.map((platform) => {
        const main = resolveDownload(platform, release);
        const extras = resolveExtraDownloads(platform, release);
        const link = main.isReleasePage ? externalLinkProps : {};
        return (
          <li
            key={platform.id}
            data-platform={platform.id}
            className="flex flex-col gap-x-8 gap-y-3 border-b border-border py-5 pl-6 sm:flex-row sm:items-center"
          >
            <div className="sm:mr-auto">
              <h3 className="font-label text-[1.6rem] font-semibold leading-tight">{t(`platform.${platform.id}.name`)}</h3>
              <p className="flex flex-wrap gap-x-4 text-[0.94rem] text-text-secondary">
                <span>{t(`platform.${platform.id}.requires`)}</span>
                {extras.map(({ label, href, size }) => (
                  <a key={label} href={href} className="link whitespace-nowrap">
                    {label} <span className="font-label tabular-nums">{formatBytes(size)}</span>
                  </a>
                ))}
              </p>
            </div>
            <a href={main.href} {...link} className={cn(outlineButton, "gap-2.5 self-start sm:self-auto sm:whitespace-nowrap")}>
              {main.isReleasePage ? t("download.onGithub") : t(`platform.${platform.id}.package`)}
              {main.size > 0 && <span className="whitespace-nowrap font-label font-normal tabular-nums">{formatBytes(main.size)}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** 当前版本、发布日期和发布说明的链接；联网核对失败时补一句说明。 */
export function VersionLine({ className }: { className?: string }) {
  const t = useT();
  const lang = useLang();
  const { release, checkFailed } = useLatestRelease();
  const date = formatDate(release.publishedAt, lang);
  return (
    <p className={cn("text-text-secondary", className)}>
      {date ? t("download.version", { version: release.version, date }) : t("download.versionOnly", { version: release.version })}{" "}
      <a href={releaseUrl(release.version)} {...externalLinkProps} className="link">
        {t("download.notes")}
      </a>
      {checkFailed && (
        <span className="mt-1 block">
          {t("download.checkFailed")}{" "}
          <a href={siteConfig.github.releases} {...externalLinkProps} className="link">
            {t("download.releases")}
          </a>
        </span>
      )}
    </p>
  );
}
