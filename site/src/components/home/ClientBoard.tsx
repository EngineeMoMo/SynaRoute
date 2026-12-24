import { useRef } from "react";
import { Link } from "react-router-dom";
import { clients, type Client } from "@/data/clients";
import { useLocalizedPath, useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/**
 * 客户端列表，画成一条竖着的线路：实心站点会自动接好，空心站点要先看改动再确认。
 * 鼠标指到哪一站，列车就开到哪一站。
 */
export function ClientBoard() {
  const t = useT();
  const path = useLocalizedPath();
  const train = useRef<HTMLSpanElement>(null);

  const goTo = (row: HTMLElement) => {
    const track = train.current?.parentElement;
    if (!track) return;
    const stop = row.getBoundingClientRect().top - track.getBoundingClientRect().top + row.offsetHeight / 2;
    track.style.setProperty("--stop", `${stop}px`);
  };

  const group = (automatic: boolean) => {
    const rows = clients.filter((client) => client.automatic === automatic);
    const id = automatic ? "board-automatic" : "board-confirm";
    return (
      <div className={cn("pl-10", !automatic && "mt-9")}>
        <div className="flex items-baseline justify-between gap-4">
          <h3 id={id} className="text-lg font-bold">
            {t(automatic ? "board.automatic" : "board.confirm")}
          </h3>
          {/* 端口那一列的表头。和标题排在同一行，手机上标题长了会换行，不会压住它 */}
          {automatic && <span className="shrink-0 text-sm text-text-secondary">{t("board.port")}</span>}
        </div>
        <p className="text-[0.94rem] text-text-secondary">{t(automatic ? "board.automaticNote" : "board.confirmNote")}</p>
        {/* 每行高 48px，线从第一站的中心画到最后一站的中心，上面的说明换几行都不影响 */}
        <div className="relative mt-2" style={{ "--stop": "1.5rem" } as React.CSSProperties}>
          <span
            aria-hidden="true"
            className={cn("absolute inset-y-6 -left-[33px] w-1.5", automatic ? "bg-primary" : "bg-rail")}
          />
          <ul aria-labelledby={id}>
            {rows.map((client: Client) => (
              <li
                key={client.id}
                onPointerEnter={(event) => goTo(event.currentTarget)}
                className="relative flex h-12 items-center border-b border-border"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -left-10 h-5 w-5 rounded-full border-[5px]",
                    automatic ? "border-primary bg-primary" : "border-rail bg-background",
                  )}
                />
                <span className="font-label text-xl font-semibold">
                  {client.id === "claude-desktop" ? t("board.claudeDesktop") : client.name}
                </span>
                <span className="ml-auto font-label text-xl tabular-nums text-text-secondary">{client.port}</span>
              </li>
            ))}
          </ul>
          {automatic && (
            <span
              ref={train}
              aria-hidden="true"
              className="pointer-events-none absolute -left-10 -top-[13px] hidden h-[26px] w-5 rounded-[4px] border-[3px] border-[#15131f] bg-go transition-transform duration-500 ease-out lg:block"
              style={{ transform: "translateY(var(--stop))" }}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <section aria-labelledby="board-title" className="border-t border-border">
      <div className="wrap grid gap-x-16 gap-y-10 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:py-24">
        <div>
          <h2 id="board-title" className="title-section">
            {t("board.heading")}
          </h2>
          <p className="mt-5 max-w-[30em] text-text-secondary">{t("board.body")}</p>
          <p className="mt-5">
            <Link to={path("docs/clients")} className="link">
              {t("board.link")}
            </Link>
          </p>
        </div>
        <div>
          {group(true)}
          {group(false)}
        </div>
      </div>
    </section>
  );
}
