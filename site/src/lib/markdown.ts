import { Marked, type Token, type Tokens } from "marked";

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface RenderedMarkdown {
  /** 开头那行 `# 标题`。页面自己渲染 h1，正文里不再重复一份 */
  title: string;
  html: string;
  toc: TocItem[];
}

export interface MarkdownOptions {
  /**
   * 标题整体降几级。更新日志页的版本号是 h2，发布说明里的 `##` 要落到 h3，
   * 否则「修复」「新增」会和版本号平级。
   */
  headingOffset?: number;
}

/**
 * 允许出现在链接和图片里的地址：http(s)、mailto，或者不带协议的站内地址。
 * 冒号前面如果有别的协议名（`javascript:` 之类），整个链接退回成普通文字。
 */
const SAFE_URL = /^(?:https?:\/\/|mailto:|[^:/?#]*(?:[/?#]|$))/i;

/** 引用块以这些词开头时用警示色，其余引用块是中性的补充说明。 */
const WARN_LEAD = /注意|警告|警示|风险|前置|必须|切勿|不要|⚠|Note|Warning|Caution|Prerequisite|Risk/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 标题文本转锚点 id。中文直接保留，浏览器和网址都支持。 */
function slugify(text: string, used: Set<string>): string {
  const base =
    text
      .trim()
      .toLowerCase()
      .replace(/[`*_~]/g, "")
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .replace(/\s+/g, "-")
      .replace(/^-+|-+$/g, "") || "section";

  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  return id;
}

function rawText(tokens: Token[]): string {
  return tokens.map((token) => token.raw).join("");
}

/**
 * 变量名和路径很长又没有空格，在表格里整串不换行，后面的列就被挤到屏幕外。这里在 `_`、`/`、
 * `\` 后面标出可以换行的位置；`<wbr>` 看不见，也不会跟着复制走。
 */
function breakableCode(html: string): string {
  return html.replace(
    /<code>([^<]*)<\/code>/g,
    (_, code: string) => `<code>${code.replace(/([\w%][_/\\])(?=[^\W_]|[.~%])/g, "$1<wbr>")}</code>`,
  );
}

/** 找引用块里第一段加粗文字，判断这是不是一条警示。 */
function leadOf(tokens: Token[]): string {
  for (const token of tokens) {
    if (token.type === "strong") return rawText((token as Tokens.Strong).tokens);
    const nested = "tokens" in token && token.tokens ? leadOf(token.tokens) : "";
    if (nested) return nested;
  }
  return "";
}

/**
 * 把 Markdown 渲染成可以直接放进页面的 HTML，并抽出标题和目录。
 *
 * 不依赖浏览器，所以仓库里的文档和发布说明在构建时就渲染好了；只有构建之后才发布的
 * 新版本说明在浏览器里渲染（见 useReleaseNotes，那条路会再过一遍 DOMPurify）。
 *
 * 安全边界在这里：原文里的 HTML 标签一律转成文字，不会变成页面元素；
 * 链接和图片的地址必须通过 SAFE_URL。`scripts/check-markdown.mjs` 每次构建都会核对。
 */
export function renderMarkdown(source: string, { headingOffset = 0 }: MarkdownOptions = {}): RenderedMarkdown {
  const used = new Set<string>();
  const toc: TocItem[] = [];
  let title = "";
  let isFirstBlock = true;

  const marked = new Marked({
    gfm: true,
    breaks: false,
    renderer: {
      html({ text }) {
        return text.startsWith("<!--") ? "" : escapeHtml(text);
      },
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const level = Math.min(6, depth + headingOffset);
        if (depth !== 2 && depth !== 3) return `<h${level}>${inner}</h${level}>\n`;
        const text = rawText(tokens).replace(/[`*_~]/g, "");
        const id = slugify(text, used);
        toc.push({ id, text, level: depth });
        return `<h${level} id="${escapeHtml(id)}">${inner}</h${level}>\n`;
      },
      blockquote({ tokens }) {
        const warn = WARN_LEAD.test(leadOf(tokens)) ? ' class="is-warn"' : "";
        return `<blockquote${warn}>\n${this.parser.parse(tokens)}</blockquote>\n`;
      },
      link({ href, title: hint, tokens }) {
        const label = this.parser.parseInline(tokens);
        if (!SAFE_URL.test(href.trim())) return label;
        const hintAttr = hint ? ` title="${escapeHtml(hint)}"` : "";
        const external = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : "";
        return `<a href="${escapeHtml(href)}"${hintAttr}${external}>${label}</a>`;
      },
      image({ href, title: hint, text }) {
        if (!SAFE_URL.test(href.trim())) return escapeHtml(text);
        const hintAttr = hint ? ` title="${escapeHtml(hint)}"` : "";
        return `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}"${hintAttr} loading="lazy">`;
      },
      // 放不下的表格在这一层里横向滚动，否则在手机上会把整页撑宽
      table({ header, rows }) {
        const row = (cells: Tokens.TableCell[], tag: "th" | "td") =>
          `<tr>${cells
            .map(
              (cell) =>
                `<${tag}${cell.align ? ` style="text-align:${cell.align}"` : ""}>${breakableCode(this.parser.parseInline(cell.tokens))}</${tag}>`,
            )
            .join("")}</tr>`;
        return `<div class="table-wrap"><table><thead>${row(header, "th")}</thead><tbody>${rows
          .map((cells) => row(cells, "td"))
          .join("")}</tbody></table></div>\n`;
      },
    },
  });

  const tokens = marked.lexer(source).filter((token) => {
    if (token.type === "space") return true;
    const isTitle = isFirstBlock && token.type === "heading" && (token as Tokens.Heading).depth === 1;
    isFirstBlock = false;
    if (isTitle) title = rawText((token as Tokens.Heading).tokens).replace(/[`*_~]/g, "").trim();
    return !isTitle;
  });

  return { title, html: marked.parser(tokens).trim(), toc };
}
