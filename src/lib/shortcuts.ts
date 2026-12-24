/** 当前系统的主修饰键。mac 用 ⌘，其余用 Ctrl。 */
export const MODIFIER = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) ? "⌘" : "Ctrl";

/** 悬停提示里带上快捷键：`添加 Key (Ctrl N)`。 */
export function withShortcut(label: string, key: string): string {
  return `${label} (${MODIFIER} ${key})`;
}
