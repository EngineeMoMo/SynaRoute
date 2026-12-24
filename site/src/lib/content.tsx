import { lazy, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";
import type { Lang } from "@/i18n";
import type { RenderedMarkdown } from "@/lib/markdown";

type ContentProps = { children: (document: RenderedMarkdown) => ReactNode };
type ContentComponent = LazyExoticComponent<ComponentType<ContentProps>>;

/** 每篇文档一个脚本块：读一篇只下载一篇。正文在构建时已经渲染成 HTML。 */
const files = import.meta.glob<{ default: RenderedMarkdown }>("../content/*/*.md");

const components = new Map<string, ContentComponent>();
for (const [file, load] of Object.entries(files)) {
  components.set(
    file,
    lazy(async () => {
      const { default: document } = await load();
      return { default: ({ children }: ContentProps) => <>{children(document)}</> };
    }),
  );
}

/** 取一篇文档的组件，用法：`<Content>{(document) => …}</Content>`。没有这篇时返回 undefined。 */
export function contentOf(lang: Lang, name: string): ContentComponent | undefined {
  return components.get(`../content/${lang}/${name}.md`);
}
