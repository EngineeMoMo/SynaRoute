import { api, isTauri } from "@/lib/bridge";

export type Channels = [red: number, green: number, blue: number];

/** CSS 变量里的颜色，形如 `239 239 244`。认不出来返回空。 */
export function parseChannels(value: string): Channels | null {
  const parts = value.trim().split(/\s+/).map(Number);
  const valid = parts.length === 3 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255);
  return valid ? (parts as Channels) : null;
}

/**
 * 标题栏由系统画，CSS 管不到：先告诉窗口现在是深色还是浅色（窗口按钮的颜色跟着它变），
 * 再把标题栏染成窗口的底色，两块连成一片。系统开着高对比度时交还给系统。
 * 只影响外观，失败了只留一条警告；浏览器预览里没有窗口，直接跳过。
 */
export async function syncTitleBar(isDark: boolean) {
  if (!isTauri()) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setTheme(isDark ? "dark" : "light");
    const highContrast = window.matchMedia("(forced-colors: active)").matches;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--window");
    await api.tintTitleBar(highContrast ? null : parseChannels(color));
  } catch (error) {
    console.warn("title bar", error);
  }
}
