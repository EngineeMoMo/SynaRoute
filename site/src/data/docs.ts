/**
 * 文档目录。标题和简介在词条 docs.<slug>.title / .desc，正文在 src/content/<语言>/<slug>.md。
 * 加一篇文档要同时改 scripts/routes.mjs，否则不会进站点地图，也不会预渲染。
 */
export const docs = [
  { slug: "cli", i18nPrefix: "docs.cli" },
  { slug: "clients", i18nPrefix: "docs.clients" },
  { slug: "routing", i18nPrefix: "docs.routing" },
  { slug: "brain", i18nPrefix: "docs.brain" },
  { slug: "mcp", i18nPrefix: "docs.mcp" },
  { slug: "skills", i18nPrefix: "docs.skills" },
];
