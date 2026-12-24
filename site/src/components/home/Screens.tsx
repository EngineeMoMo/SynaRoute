import { useRef, useState, type KeyboardEvent } from "react";
import { AppShot } from "@/components/home/AppShot";
import { screenshots } from "@/data/screenshots";
import { useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/** 首屏已经放了「路由总览」，这里放其余几张 */
const TABS = screenshots.filter(({ id }) => id !== "overview");

/** 程序截图，上面选、下面看。背景的颜色跟着程序里那个页面的图标走。 */
export function Screens() {
  const t = useT();
  const [current, setCurrent] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (index: number) => {
    setCurrent(index);
    tabs.current[index]?.scrollIntoView({ block: "nearest", inline: "center" });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const last = TABS.length - 1;
    const next: Record<string, number> = {
      ArrowRight: current === last ? 0 : current + 1,
      ArrowLeft: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(target);
    tabs.current[target]?.focus();
  };

  return (
    <section aria-labelledby="screens-title" className="pb-[clamp(4.5rem,2.6rem+6vw,8.5rem)]">
      <div className="wrap text-center">
        <h2 id="screens-title" className="title-section">
          {t("screens.heading")}
        </h2>
        <div className="-mx-5 mt-8 flex overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:justify-center sm:px-0 [&::-webkit-scrollbar]:hidden">
          <div role="tablist" aria-labelledby="screens-title" onKeyDown={onKeyDown} className="quiet mx-auto flex gap-0.5 rounded-full p-1 sm:mx-0 sm:gap-1">
            {TABS.map(({ id, i18nPrefix }, index) => (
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
                onClick={() => select(index)}
                className={cn(
                  "h-9 whitespace-nowrap rounded-full px-2.5 text-sm transition-colors sm:h-10 sm:px-5 sm:text-[0.97rem]",
                  index === current ? "bg-surface font-semibold shadow-control" : "text-text-secondary hover:text-text-primary",
                )}
              >
                {t(`${i18nPrefix}.title`)}
              </button>
            ))}
          </div>
        </div>
      </div>
      {TABS.map(({ id, i18nPrefix, hue }, index) => (
        <div key={id} role="tabpanel" id={`screen-${id}`} aria-labelledby={`screen-tab-${id}`} hidden={index !== current}>
          <p className="wrap mt-6 min-h-[3.2em] text-center text-text-secondary sm:min-h-0">{t(`${i18nPrefix}.desc`)}</p>
          <div className="stage mt-8 px-4 py-4 sm:px-10 sm:py-12 lg:py-16">
            <span aria-hidden="true" className="wallpaper" style={hue ? { filter: `hue-rotate(${hue}deg)` } : undefined} />
            <AppShot id={id} />
          </div>
        </div>
      ))}
      <p className="wrap mt-4 text-center text-sm text-text-secondary">{t("screens.sample")}</p>
    </section>
  );
}
