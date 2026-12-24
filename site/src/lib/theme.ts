/**
 * 深浅色主题。
 *
 * 首屏的主题由 index.html 里的内联脚本先定好，这里负责之后的切换。页面内容不读取主题：
 * 图标和截图的深浅两版都在 HTML 里，由 CSS 按 `<html class="dark">` 决定显示哪一个，
 * 所以静态页面和脚本接管后的页面永远一致，不会先亮后暗。
 */

/** 与 index.html 的内联脚本用同一个键，改名要两处一起改。 */
const STORAGE_KEY = "synaroute-site-theme";
/** 手机浏览器地址栏的颜色，取各主题的页面底色。 */
const THEME_COLOR = { light: "#eef0f4", dark: "#19163d" };

type Theme = keyof typeof THEME_COLOR;

function saved(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function apply(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

export function toggleTheme() {
  const next: Theme = document.documentElement.classList.contains("dark") ? "light" : "dark";
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* 隐私模式下存不了，这次切换仍然生效 */
  }
  apply(next);
}

/** 没有主动选过主题的人跟随系统；在另一个标签页里切换时这里也跟着变。 */
export function watchTheme() {
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const follow = () => apply(saved() ?? (system.matches ? "dark" : "light"));
  system.addEventListener("change", follow);
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) follow();
  });
}
