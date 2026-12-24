/**
 * 页面里所有用脚本触发的滚动都走这里，它会查系统的「减少动态效果」设置。
 *
 * styles.css 里那条 `scroll-behavior: auto` 管不到脚本：`scrollIntoView({ behavior })` 的参数
 * 优先于 CSS。scripts/check-forbidden.mjs 会拦住直接写 `behavior: "smooth"` 的地方。
 * 每次都重新查，是因为这个设置可以随时改，不该要求刷新页面。
 */
function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 滚到某个锚点。 */
export function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}
