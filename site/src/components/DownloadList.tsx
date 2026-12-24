import { siteConfig } from "@/config/site";
import { platforms } from "@/data/platforms";
import { useLatestRelease } from "@/hooks/useRelease";
import { useLang, useT } from "@/hooks/useLang";
import { resolveDownload, resolveExtraDownloads, releaseUrl } from "@/lib/releases";
import { quietButton } from "@/components/ui/Button";
import { PlatformIcon } from "@/components/ui/PlatformIcon";
import { cn, externalLinkProps, formatBytes, formatDate } from "@/lib/utils";

/**
 * 三个平台的安装包，首页和下载页共用。访客自己的系统那一块由 styles.css 标出来。
 * 找不到安装包时链接指向 GitHub 发布页，不会出现点不动的按钮。
 */
export function DownloadList() {
  const t = useT();
  const { release } = useLatestRelease();

  return (
    <ul className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-3">
      {platforms.map((platform) => {
        const main = resolveDownload(platform, release);
        const extras = resolveExtraDownloads(platform, release);
        const link = main.isReleasePage ? externalLinkProps : {};
        return (
          <li
            key={platform.id}
            data-platform={platform.id}
            className="tile flex flex-col gap-x-10 p-7 sm:flex-row sm:items-center sm:justify-between lg:flex-col lg:items-stretch xl:p-9"
          >
            <div>
              <PlatformIcon id={platform.id} size={40} className="hidden lg:block" />
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 lg:mt-6">
                <PlatformIcon id={platform.id} size={28} className="lg:hidden" />
                <h3 className="title-group">{t(`platform.${platform.id}.name`)}</h3>
                <span className="os-tag whitespace-nowrap rounded-full bg-primary/12 px-3 py-1 text-[0.8125rem] font-semibold leading-snug text-primary">
                  {t("download.yourSystem")}
                </span>
              </div>
              <p className="clauses mt-3 text-[0.97rem] text-text-secondary lg:mt-2">{t(`platform.${platform.id}.requires`)}</p>
            </div>
            {/* 三列时链接最多排成两行，三张卡都留出两行的高度，按钮才能对齐 */}
            <div className="pt-7 sm:w-72 sm:shrink-0 sm:pt-0 lg:w-auto lg:pt-7">
              <a href={main.href} {...link} className={cn(quietButton, "os-button w-full !px-3 !text-[0.94rem] min-[360px]:!text-base")}>
                {main.isReleasePage ? t("download.onGithub") : t(`platform.${platform.id}.package`)}
              </a>
              <p className="mt-3 flex min-h-6 flex-wrap content-start justify-center gap-x-4 text-[0.875rem] tabular-nums text-text-secondary lg:min-h-12 xl:min-h-6">
                {main.size > 0 && <span>{formatBytes(main.size)}</span>}
                {extras.map(({ label, href, size }) => (
                  <a key={label} href={href} className="link whitespace-nowrap">
                    {label} {formatBytes(size)}
                  </a>
                ))}
              </p>
            </div>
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
  // 日期里的空格不断行，英文的月和日才不会分在两行
  const date = formatDate(release.publishedAt, lang).replace(/ /g, "\u00a0");
  return (
    <p className={className}>
      {date ? t("download.version", { version: release.version, date }) : t("download.versionOnly", { version: release.version })}{" "}
      <a href={releaseUrl(release.version)} {...externalLinkProps} className="link whitespace-nowrap">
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
