import { useStore } from "@/store";
import { useT } from "@/lib/useT";
import type { Lang } from "@/lib/i18n";
import type { ThemePref } from "@/types";
import { Sun, Moon, MonitorCog, Languages } from "lucide-react";

/** 主题循环顺序：浅色 → 深色 → 跟随系统 */
const THEME_ORDER: ThemePref[] = ["light", "dark", "system"];
const THEME_ICON: Record<ThemePref, typeof Sun> = {
  light: Sun,
  dark: Moon,
  system: MonitorCog,
};

/**
 * 顶栏右端的快捷切换：语言和主题，不用进设置。
 * - 语言：中 ⇄ EN 直接切换
 * - 主题：浅色 → 深色 → 跟随系统 循环
 */
export function QuickToggles() {
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  const t = useT();

  const cycleTheme = () => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
    setTheme(next);
  };

  const toggleLang = () => {
    const next: Lang = lang === "zh" ? "en" : "zh";
    setLang(next);
  };

  const ThemeIcon = THEME_ICON[theme];
  const themeLabel = t(`settings.theme.${theme}`);

  return (
    <div className="flex shrink-0 items-center">
      <button
        type="button"
        onClick={toggleLang}
        className="sr-chrome__button"
        title={`${t("settings.language")}: ${lang === "zh" ? "中文" : "English"}`}
        aria-label={t("settings.language")}
      >
        <Languages size={17} aria-hidden />
      </button>
      <button
        type="button"
        onClick={cycleTheme}
        className="sr-chrome__button"
        title={`${t("settings.appearance")}: ${themeLabel}`}
        aria-label={t("settings.appearance")}
      >
        <ThemeIcon size={17} aria-hidden />
      </button>
    </div>
  );
}
