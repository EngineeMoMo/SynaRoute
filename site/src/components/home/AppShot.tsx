import { SHOT, shotUrl, type ShotTheme } from "@/data/screenshots";
import { useLang, useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/** 图片在页面上的宽度，浏览器据此决定下载大图还是小图。手机上放大显示其中一块，所以比屏幕宽。 */
const SIZES = "(min-width: 1240px) 1120px, (min-width: 640px) 88vw, 200vw";

/**
 * 壁纸上的一个程序窗口，点开是原图。
 *
 * 深浅两张都写在页面里，由 CSS 决定显示哪一张；loading="lazy" 让浏览器只下载显示的那张。
 * 手机上整张缩进去字会小得看不清，所以放大到两倍多，裁掉侧栏，窗口从右边伸出屏幕。
 */
export function AppShot({ id, className }: { id: string; className?: string }) {
  const t = useT();
  const lang = useLang();
  const shot = (theme: ShotTheme, visible: string) => (
    <a
      href={shotUrl(lang, id, theme)}
      aria-label={t("screens.open", { name: t(`screens.${id}.title`) })}
      className={cn("app-window -mr-12 aspect-[9/10] sm:mr-0 sm:aspect-auto", visible)}
    >
      <img
        src={shotUrl(lang, id, theme)}
        srcSet={`${shotUrl(lang, id, theme, true)} ${SHOT.small}w, ${shotUrl(lang, id, theme)} ${SHOT.width}w`}
        sizes={SIZES}
        width={SHOT.width}
        height={SHOT.height}
        alt={`${t(`screens.${id}.title`)}${t("common.colon")}${t(`screens.${id}.desc`)}`}
        loading="lazy"
        decoding="async"
        className="-ml-[37.5%] block h-auto w-[182%] max-w-none sm:ml-0 sm:w-full"
      />
    </a>
  );
  return (
    <div className={cn("relative mx-auto max-w-[1120px]", className)}>
      {shot("light", "block dark:hidden")}
      {shot("dark", "hidden dark:block")}
    </div>
  );
}
