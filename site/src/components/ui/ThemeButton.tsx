import { Moon, Sun } from "lucide-react";
import { useT } from "@/hooks/useLang";
import { toggleTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** 两个图标都在页面里，由 CSS 决定显示哪个，所以首屏不会先闪一下错的图标。 */
export function ThemeButton({ className }: { className?: string }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={t("common.toggleTheme")}
      title={t("common.toggleTheme")}
      className={cn("inline-flex h-10 w-10 items-center justify-center hover:text-primary", className)}
    >
      <Moon className="h-5 w-5 dark:hidden" aria-hidden="true" />
      <Sun className="hidden h-5 w-5 dark:block" aria-hidden="true" />
    </button>
  );
}
