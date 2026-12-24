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
    <div className="wrap pt-12 lg:pt-16">
      <h1 className="title-page">{t("changelog.heading")}</h1>
      <p className="mt-5 max-w-[44em] text-text-secondary">
        {t("changelog.lead")}{" "}
        <a href={siteConfig.github.releases} {...externalLinkProps} className="link">
          {t("download.releases")}
        </a>
      </p>
      {checkFailed && <p className="mt-2 text-text-secondary">{t("changelog.checkFailed")}</p>}

      <div className="mt-10">
        {notes.map(({ version, publishedAt, html }) => (
          <article
            key={version}
            id={version}
            className="grid gap-x-12 gap-y-4 border-t border-border py-9 lg:grid-cols-[13rem_minmax(0,1fr)]"
          >
            <header className="self-start lg:sticky lg:top-8">
              <h2 className="font-label text-[2rem] font-semibold leading-none">
                <a href={releaseUrl(version)} {...externalLinkProps} className="underline-offset-4 hover:underline">
                  {version}
                </a>
              </h2>
              <time dateTime={publishedAt} className="mt-2 block text-[0.94rem] text-text-secondary">
                {formatDate(publishedAt, lang)}
              </time>
            </header>
            {html ? (
              // 构建时渲染的内容已转义原文里的 HTML；浏览器里补的新版本还过了 DOMPurify
              <div className="prose-doc max-w-prose" dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <p className="text-text-secondary">{t("changelog.noNotes")}</p>
            )}
          </article>
        ))}
        {!notes.length && <p className="border-t border-border py-9 text-text-secondary">{t("changelog.empty")}</p>}
      </div>
    </div>
  );
}
