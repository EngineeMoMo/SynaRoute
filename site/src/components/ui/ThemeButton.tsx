import { Moon, Sun } from "lucide-react";
import { useT } from "@/hooks/useLang";
import { toggleTheme } from "@/lib/theme";

/** 顶栏里图标按钮的样子 */
export const iconButton =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-tile hover:text-text-primary";

/** 两个图标都在页面里，由 CSS 决定显示哪个，所以首屏不会先闪一下错的图标。 */
export function ThemeButton() {
  const t = useT();
  return (
    <button type="button" onClick={toggleTheme} aria-label={t("common.toggleTheme")} title={t("common.toggleTheme")} className={iconButton}>
      <Moon size={18} strokeWidth={1.8} className="dark:hidden" aria-hidden="true" />
      <Sun size={18} strokeWidth={1.8} className="hidden dark:block" aria-hidden="true" />
    </button>
  );
}
