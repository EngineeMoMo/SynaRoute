import { useCallback } from "react";
import { useLocation, useParams } from "react-router-dom";
import { DEFAULT_LANG, isLang, translate, type Lang, type TFunc } from "@/i18n";
import { normalizeSitePath } from "@/lib/seoPath";

/** 当前语言取自网址的第一段（/zh/… 或 /en/…），分享出去的链接因此自带语言。 */
export function useLang(): Lang {
  const { lang } = useParams();
  return isLang(lang) ? lang : DEFAULT_LANG;
}

/** 数字和后面的汉字单位之间用不换行的空格，「30 分钟」「11 个客户端」不会被拆到两行 */
const joinUnits = (text: string) => text.replace(/(\d) (?=[\u4e00-\u9fff])/g, "$1\u00a0");

export function useT(): TFunc {
  const lang = useLang();
  return useCallback<TFunc>((key, vars) => joinUnits(translate(lang, key, vars)), [lang]);
}

/** 站内路径加上语言前缀：`download` → `/zh/download`，空串 → `/zh` */
export function useLocalizedPath() {
  const lang = useLang();
  return useCallback((to: string) => (to ? `/${lang}/${to}` : `/${lang}`), [lang]);
}

/** 同一页的另一种语言：语言和要跳去的规范路径。根网址显示英文页，对应 /zh。 */
export function useOtherLanguage(): { lang: Lang; to: string } {
  const current = useLang();
  const { pathname } = useLocation();
  const lang: Lang = current === "zh" ? "en" : "zh";
  const segments = normalizeSitePath(pathname).split("/").filter(Boolean);
  if (isLang(segments[0])) segments[0] = lang;
  else segments.unshift(lang);
  return { lang, to: `/${segments.join("/")}` };
}
