import { Link } from "react-router-dom";
import { SectionHead } from "@/components/home/SectionHead";
import { AppIcon } from "@/components/ui/AppIcon";
import { clients } from "@/data/clients";
import { useLocalizedPath, useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/** 支持的客户端，按接入方式分成两组。 */
export function ClientBoard() {
  const t = useT();
  const path = useLocalizedPath();

  const group = (automatic: boolean) => {
    const titleId = automatic ? "board-automatic" : "board-confirm";
    return (
      <section
        aria-labelledby={titleId}
        className="tile flex flex-col justify-between gap-12 p-7 sm:p-10"
      >
        {/* 左边只有三个，图标大一号，放在这块地方的正中 */}
        <ul className={cn("grid grid-cols-3 gap-x-2 gap-y-9", automatic ? "my-auto" : "sm:grid-cols-4")}>
          {clients
            .filter((client) => client.automatic === automatic)
            .map(({ id, name, port }) => (
              <li key={id} className="flex flex-col items-center text-center leading-snug">
                <AppIcon id={id} size={automatic ? 88 : 72} />
                <span className="mt-3.5 break-keep text-[0.94rem] font-semibold">{id === "claude-desktop" ? t("board.claudeDesktop") : name}</span>
                <span className="text-[0.8125rem] tabular-nums text-text-secondary">{t("board.port", { port })}</span>
              </li>
            ))}
        </ul>
        <div className="statement">
          <h3 id={titleId}>
            {t(automatic ? "board.automatic.title" : "board.confirm.title")}
            {t("common.stop")}
          </h3>
          <p>{t(automatic ? "board.automatic.desc" : "board.confirm.desc")}</p>
        </div>
      </section>
    );
  };

  return (
    <section aria-labelledby="board-title" className="section wrap !pt-0">
      <SectionHead
        id="board-title"
        title={t("board.heading")}
        lead={t("board.body")}
        link={
          <Link to={path("docs/clients")} className="link">
            {t("board.link")}
          </Link>
        }
      />
      <div className="mt-10 grid gap-5 lg:mt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {group(true)}
        {group(false)}
      </div>
    </section>
  );
}
