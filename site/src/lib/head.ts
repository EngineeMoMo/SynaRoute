import { siteConfig } from "@/config/site";
import { DEFAULT_LANG, LANGS, type Lang } from "@/i18n";

export interface HeadInput {
  title: string;
  description: string;
  lang: Lang;
  /** 规范化后的路径（无结尾斜杠、无 .html） */
  pathname: string;
  /** 文章类页面标 article，其余标 website */
  type?: "website" | "article";
  /** 错误页传 false：不许收录，也不给规范网址和语言替代链接 */
  indexable?: boolean;
}

export interface HeadTag {
  name: "meta" | "link";
  /** 在 <head> 里找到同一个标签用的选择器，避免每次导航都新增一份 */
  selector: string;
  attributes: Record<string, string>;
}

export interface PageHead {
  title: string;
  htmlLang: string;
  tags: HeadTag[];
}

function meta(key: "name" | "property", id: string, content: string): HeadTag {
  return { name: "meta", selector: `meta[${key}="${id}"]`, attributes: { [key]: id, content } };
}

function link(rel: string, href: string, hreflang?: string): HeadTag {
  return {
    name: "link",
    selector: hreflang ? `link[rel="${rel}"][hreflang="${hreflang}"]` : `link[rel="${rel}"]`,
    attributes: { rel, ...(hreflang ? { hreflang } : {}), href },
  };
}

/** useT 给页面文字用了不换行的空格，标题和描述里换回普通空格 */
const plainSpaces = (text: string) => text.replace(/\u00a0/g, " ");

/** 一个页面的标题和 <head> 标签。预渲染和浏览器内导航都用它，两边不会各写一份。 */
export function describePage({ title: pageTitle, description: summary, lang, pathname, type = "website", indexable = true }: HeadInput): PageHead {
  const title = plainSpaces(pageTitle);
  const description = plainSpaces(summary);
  const fullTitle = title.includes(siteConfig.name) ? title : `${title} | ${siteConfig.name}`;
  const path = pathname === "/" ? `/${DEFAULT_LANG}` : pathname;
  const canonical = `${siteConfig.url}${path}`;
  const image = `${siteConfig.url}${siteConfig.ogImage[lang]}`;
  const rest = path.split("/").filter(Boolean).slice(1).join("/");
  const localized = (value: Lang) => `${siteConfig.url}/${value}${rest ? `/${rest}` : ""}`;

  return {
    title: fullTitle,
    htmlLang: lang === "zh" ? "zh-CN" : "en",
    tags: [
      meta("name", "description", description),
      meta("name", "robots", indexable ? "index,follow" : "noindex,follow"),
      meta("property", "og:title", fullTitle),
      meta("property", "og:description", description),
      meta("property", "og:type", type),
      meta("property", "og:url", canonical),
      meta("property", "og:image", image),
      meta("property", "og:site_name", siteConfig.name),
      meta("property", "og:locale", lang === "zh" ? "zh_CN" : "en_US"),
      meta("name", "twitter:card", "summary_large_image"),
      meta("name", "twitter:title", fullTitle),
      meta("name", "twitter:description", description),
      meta("name", "twitter:image", image),
      ...(indexable
        ? [
            link("canonical", canonical),
            // 告诉搜索引擎同一页面的另一语言版本，避免被判为重复内容
            ...LANGS.map(({ value }) => link("alternate", localized(value), value)),
            link("alternate", localized(DEFAULT_LANG), "x-default"),
          ]
        : []),
    ],
  };
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** 预渲染用：输出写进 <head> 的 HTML。 */
export function headToHtml({ title, tags }: PageHead): string {
  return [
    `<title>${escapeAttribute(title)}</title>`,
    ...tags.map(({ name, attributes }) => {
      const pairs = Object.entries(attributes).map(([key, value]) => `${key}="${escapeAttribute(value)}"`);
      return `<${name} ${pairs.join(" ")}>`;
    }),
  ].join("\n    ");
}

/** 浏览器内换页用：更新已有标签，缺的补上，不该有的去掉。 */
export function applyHead({ title, htmlLang, tags }: PageHead): void {
  document.title = title;
  document.documentElement.lang = htmlLang;
  const keep = new Set(tags.map(({ selector }) => selector));
  document.head
    .querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang]')
    .forEach((element) => {
      if (![...keep].some((selector) => element.matches(selector))) element.remove();
    });
  for (const { name, selector, attributes } of tags) {
    let element = document.head.querySelector(selector);
    if (!element) {
      element = document.createElement(name);
      document.head.appendChild(element);
    }
    for (const [key, value] of Object.entries(attributes)) {
      if (element.getAttribute(key) !== value) element.setAttribute(key, value);
    }
  }
}
