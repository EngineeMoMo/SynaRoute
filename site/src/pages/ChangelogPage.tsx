import builtNotes from "virtual:release-notes";
import { siteConfig } from "@/config/site";
import { useLang, useT } from "@/hooks/useLang";
import { useReleaseNotes } from "@/hooks/useRelease";
import { useSeo } from "@/hooks/useSeo";
import { releaseUrl } from "@/lib/releases";
import { externalLinkProps, formatDate } from "@/lib/utils";

export default function ChangelogPage() {
  const t = useT();
  const lang = useLang();
  const { notes, checkFailed } = useReleaseNotes(builtNotes);
  useSeo({ title: t("changelog.heading"), description: t("changelog.seoDesc"), lang });

  return (
    <div className="wrap page">
      <div className="mx-auto max-w-[44rem] text-center">
        <h1 className="title-page">{t("changelog.heading")}</h1>
        <p className="lead mt-5">
          {t("changelog.lead")}{" "}
          <a href={siteConfig.github.releases} {...externalLinkProps} className="link">
            {t("download.releases")}
          </a>
        </p>
        {checkFailed && <p className="mt-2 text-text-secondary">{t("changelog.checkFailed")}</p>}
      </div>

      <div className="mx-auto mt-12 max-w-[60rem] divide-y divide-border border-t border-border sm:mt-16">
        {notes.map(({ version, publishedAt, html }) => (
          <article key={version} id={version} className="grid gap-x-12 gap-y-4 py-10 sm:py-14 md:grid-cols-[11rem_minmax(0,1fr)]">
            <header className="self-start md:sticky md:top-24">
              <h2 className="text-[1.6rem] font-semibold leading-tight tracking-[-0.024em] tabular-nums">
                <a href={releaseUrl(version)} {...externalLinkProps} className="transition-colors hover:text-primary">
                  {version}
                </a>
              </h2>
              <time dateTime={publishedAt} className="mt-1 block text-[0.94rem] text-text-secondary">
                {formatDate(publishedAt, lang)}
              </time>
            </header>
            {html ? (
              // 构建时渲染的内容已转义原文里的 HTML；浏览器里补的新版本还过了 DOMPurify
              <div className="prose-doc prose-notes min-w-0" dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <p className="text-text-secondary">{t("changelog.noNotes")}</p>
            )}
          </article>
        ))}
        {!notes.length && <p className="py-10 text-center text-text-secondary">{t("changelog.empty")}</p>}
      </div>
    </div>
  );
}
