/**
 * 首页的程序截图。每张有中英两种界面、深浅两种主题，由 scripts/capture-shots.mjs
 * 从程序的浏览器预览里截取，数据是示例数据。标题和说明在词条 screens.<id>.*。
 * hue 是把紫色的壁纸转多少度，转到程序里这个页面的图标那种颜色。
 */
import type { Lang } from "@/i18n";

export const screenshots: { id: string; i18nPrefix: string; hue?: number }[] = [
  { id: "overview", i18nPrefix: "screens.overview" },
  { id: "client", i18nPrefix: "screens.client" },
  { id: "usage", i18nPrefix: "screens.usage", hue: -100 },
  { id: "brain", i18nPrefix: "screens.brain", hue: 68 },
  { id: "sessions", i18nPrefix: "screens.sessions", hue: -62 },
];

/** 图片的像素尺寸，写进 <img width height>，加载时不会跳动 */
export const SHOT = { width: 2160, height: 1440, small: 1080 };

export type ShotTheme = "light" | "dark";

export function shotUrl(lang: Lang, id: string, theme: ShotTheme, small = false): string {
  return `/screenshots/${lang}/${id}-${theme}${small ? `-${SHOT.small}` : ""}.webp`;
}
