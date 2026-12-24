/**
 * 给老浏览器补上缺的内置方法。必须最先执行，所以是 main.tsx 的第一个 import。
 *
 * 构建目标（vite.config.ts 的 build.target）只把新语法改写成老语法，不会补方法。
 * 更新日志页在浏览器里渲染刚发布的版本说明时要用 marked，它调用了 `Array.prototype.at`，
 * 而 Safari 和 iOS 15.4 才有这个方法。文档页曾经也在浏览器里渲染，iOS 15.0~15.3
 * 一打开就整站变白。
 *
 * scripts/postbuild.mjs 会检查构建产物：用到了更新的方法而这里没补，构建就失败。
 */
function at<T>(this: ArrayLike<T>, index: number): T | undefined {
  const position = Math.trunc(index) || 0;
  return this[position < 0 ? this.length + position : position];
}

for (const prototype of [Array.prototype, String.prototype] as object[]) {
  if ("at" in prototype) continue;
  // 用 defineProperty 定义成不可枚举，免得 for...in 遍历数组时多出一项
  Object.defineProperty(prototype, "at", { configurable: true, writable: true, value: at });
}
