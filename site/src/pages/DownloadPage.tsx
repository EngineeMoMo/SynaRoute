import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { DownloadList, VersionLine } from "@/components/DownloadList";
import { CopyCommand } from "@/components/ui/CopyCommand";
import { siteConfig } from "@/config/site";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";
import { externalLinkProps } from "@/lib/utils";

const MAC_UNQUARANTINE = 'sudo xattr -rd com.apple.quarantine "/Applications/SynaRoute.app"';

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-16 gap-y-3 border-b border-border py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <h2 className="title-tile">{title}</h2>
      <div className="min-w-0 space-y-3.5 text-text-secondary">{children}</div>
    </section>
  );
}

export default function DownloadPage() {
  const t = useT();
  const path = useLocalizedPath();
  useSeo({ title: t("download.seoTitle"), description: t("download.seoDesc"), lang: useLang() });

  return (
    <div className="wrap page">
      <div className="mx-auto max-w-[44rem] text-center">
        <h1 className="title-page">{t("download.heading")}</h1>
        <p className="lead mt-5">{t("download.lead")}</p>
        <VersionLine className="mt-1.5 text-text-secondary" />
      </div>
      <DownloadList />

      <div className="mt-16 border-t border-border lg:mt-20">
        <Note title={t("download.windowsTitle")}>
          <p>{t("download.windowsNote")}</p>
        </Note>
        <Note title={t("download.macTitle")}>
          <p>{t("download.macNote")}</p>
          <CopyCommand command={MAC_UNQUARANTINE} />
          <p>{t("download.macHint")}</p>
        </Note>
        <Note title={t("download.linuxTitle")}>
          <p>{t("download.linuxNote")}</p>
        </Note>
        <Note title={t("download.updateTitle")}>
          <p>{t("download.updateNote")}</p>
          <p>{t("download.updateOld")}</p>
        </Note>
      </div>
      <p className="mt-10 flex flex-wrap justify-center gap-x-8 gap-y-2">
        <Link to={path("docs/cli")} className="link">
          {t("download.next")}
        </Link>
        <a href={siteConfig.github.releases} {...externalLinkProps} className="link">
          {t("download.releases")}
        </a>
      </p>
    </div>
  );
}
