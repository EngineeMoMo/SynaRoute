/// <reference types="vite/client" />

/** 构建年份，由 vite.config.ts 注入。 */
declare const __BUILD_YEAR__: number;

/** 构建时已经渲染好的文档，见 vite.config.ts 的 markdown 插件。 */
declare module "*.md" {
  const document: import("./lib/markdown").RenderedMarkdown;
  export default document;
}

/** 构建时取到的最新版本；没取到时 assets 为空数组。 */
declare module "virtual:latest-release" {
  const release: import("./lib/releases").ReleaseInfo;
  export default release;
}

/** 构建时取到的最近二十个版本说明，HTML 已渲染好。 */
declare module "virtual:release-notes" {
  const notes: import("./lib/releases").ReleaseNote[];
  export default notes;
}

/** 预渲染用的服务端入口。类型包只给 `react-dom/server` 写了声明，两者是同一个函数。 */
declare module "react-dom/server.browser" {
  export { renderToReadableStream } from "react-dom/server";
}
