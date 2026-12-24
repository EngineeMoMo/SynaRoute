import { useRef, useState, type KeyboardEvent } from "react";
import { SHOT, screenshots, shotUrl, type ShotTheme } from "@/data/screenshots";
import { useLang, useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/** 图片在页面上的宽度，浏览器据此决定下载大图还是小图 */
const SIZES = "(min-width: 1440px) 940px, (min-width: 1024px) 68vw, 92vw";

/** 五张程序截图，左边选、右边看。点图片打开原图，手机上可以直接放大。 */
export function Screens() {
  const t = useT();
  const lang = useLang();
  const [current, setCurrent] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent) => {
    const last = screenshots.length - 1;
    const next: Record<string, number> = {
      ArrowDown: current === last ? 0 : current + 1,
      ArrowRight: current === last ? 0 : current + 1,
      ArrowUp: current === 0 ? last : current - 1,
      ArrowLeft: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setCurrent(target);
    tabs.current[target]?.focus();
  };

  const shot = (id: string, theme: ShotTheme, className: string) => (
    <a href={shotUrl(lang, id, theme)} className={className} aria-label={t("screens.open", { name: t(`screens.${id}.title`) })}>
      <img
        src={shotUrl(lang, id, theme)}
        srcSet={`${shotUrl(lang, id, theme, true)} ${SHOT.small}w, ${shotUrl(lang, id, theme)} ${SHOT.width}w`}
        sizes={SIZES}
        width={SHOT.width}
        height={SHOT.height}
        alt={`${t(`screens.${id}.title`)}${t("common.colon")}${t(`screens.${id}.desc`)}`}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full border border-border-strong"
      />
    </a>
  );

  return (
    <section aria-labelledby="screens-title" className="border-t border-border">
      <div className="wrap py-16 lg:py-24">
        <h2 id="screens-title" className="title-section">
          {t("screens.heading")}
        </h2>
        <div className="mt-9 grid gap-x-12 gap-y-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <div
            role="tablist"
            aria-labelledby="screens-title"
            aria-orientation="vertical"
            onKeyDown={onKeyDown}
            className="-mx-5 flex gap-1 overflow-x-auto px-5 [scrollbar-width:none] lg:mx-0 lg:block lg:px-0 [&::-webkit-scrollbar]:hidden"
          >
            {screenshots.map(({ id, i18nPrefix }, index) => (
              <button
                key={id}
                ref={(element) => {
                  tabs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`screen-tab-${id}`}
                aria-controls={`screen-${id}`}
                aria-selected={index === current}
                tabIndex={index === current ? 0 : -1}
                onClick={() => setCurrent(index)}
                className={cn(
                  "shrink-0 border-b-[3px] px-3 py-2.5 text-left lg:block lg:w-full lg:border-b-0 lg:border-l-[6px] lg:py-3 lg:pl-5 lg:pr-0",
                  index === current
                    ? "border-primary text-text-primary"
                    : "border-transparent text-text-secondary hover:text-text-primary lg:border-rail",
                )}
              >
                <span className={cn("block text-[1.06rem]", index === current && "font-bold")}>{t(`${i18nPrefix}.title`)}</span>
                <span className={cn("mt-1 hidden text-[0.94rem] leading-relaxed text-text-secondary", index === current && "lg:block")}>
                  {t(`${i18nPrefix}.desc`)}
                </span>
              </button>
            ))}
            <p className="mt-6 hidden pl-5 text-sm text-text-secondary lg:block">{t("screens.sample")}</p>
          </div>
          <div>
            {screenshots.map(({ id, i18nPrefix }, index) => (
              <div key={id} role="tabpanel" id={`screen-${id}`} aria-labelledby={`screen-tab-${id}`} hidden={index !== current}>
                {shot(id, "light", "block dark:hidden")}
                {shot(id, "dark", "hidden dark:block")}
                <p className="mt-3 text-[0.94rem] text-text-secondary lg:hidden">
                  {t(`${i18nPrefix}.desc`)}
                  {t("screens.sample")}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
