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
    <section className="grid gap-x-10 gap-y-2 border-b border-border py-7 md:grid-cols-[15rem_minmax(0,1fr)]">
      <h2 className="text-lg font-bold leading-relaxed">{title}</h2>
      <div className="min-w-0 max-w-[46em] space-y-3 leading-relaxed text-text-secondary">{children}</div>
    </section>
  );
}

export default function DownloadPage() {
  const t = useT();
  const path = useLocalizedPath();
  useSeo({ title: t("download.seoTitle"), description: t("download.seoDesc"), lang: useLang() });

  return (
    <div className="wrap pt-12 lg:pt-16">
      <h1 className="title-page">{t("download.heading")}</h1>
      <p className="mt-5 text-lg">{t("download.lead")}</p>
      <VersionLine className="mt-1" />
      <div className="mt-9">
        <DownloadList />
      </div>

      <div className="mt-14">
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
      <p className="mt-8 flex flex-wrap gap-x-7 gap-y-2">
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
