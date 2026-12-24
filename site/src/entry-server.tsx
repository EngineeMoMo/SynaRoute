import { StrictMode } from "react";
import { renderToReadableStream } from "react-dom/server.browser";
import { StaticRouter } from "react-router-dom";
import App from "./App";
import { HeadCollector } from "@/hooks/useSeo";
import { headToHtml, type PageHead } from "@/lib/head";

/** 给 scripts/check-markdown.mjs 核对安全边界用 */
export { renderMarkdown } from "@/lib/markdown";

export interface RenderedPage {
  body: string;
  head: string;
  htmlLang: string;
}

/**
 * 把一个路径渲染成完整的 HTML，给 scripts/prerender.mjs 用。
 *
 * 等按需加载的页面模块全部就绪再输出（allReady）；`progressiveChunkSize` 设为无穷大，
 * 否则 React 会把较大的页面拆成隐藏片段加内联脚本，不执行脚本的读者就看不到正文。
 */
export async function render(pathname: string): Promise<RenderedPage> {
  const collector: { head: PageHead | null } = { head: null };
  let failure: unknown = null;
  const stream = await renderToReadableStream(
    <StrictMode>
      <HeadCollector.Provider value={collector}>
        <StaticRouter location={pathname}>
          <App />
        </StaticRouter>
      </HeadCollector.Provider>
    </StrictMode>,
    {
      progressiveChunkSize: Number.POSITIVE_INFINITY,
      onError: (error) => {
        failure = error;
      },
    },
  );
  await stream.allReady;
  const body = await new Response(stream).text();
  if (failure) throw failure;
  if (!collector.head) throw new Error(`${pathname} 没有设置页面标题`);
  return { body, head: headToHtml(collector.head), htmlLang: collector.head.htmlLang };
}
