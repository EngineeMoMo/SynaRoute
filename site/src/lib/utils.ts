import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** 合并 Tailwind 类名，后写的覆盖先写的 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** 安装包大小，例如 `10.6 MB`；不知道大小时返回空串 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * 发布日期，只到天。
 *
 * 一律按 UTC 算，也不用 toLocaleDateString：页面在构建机上先渲染一遍，再由访客的浏览器接管，
 * 两边的时区和语言数据不同，算出不一样的日期会让 React 重画整页。
 */
export function formatDate(iso: string, lang: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];
  return lang === "zh" ? `${year}年${month + 1}月${day}日` : `${MONTHS[month]} ${day}, ${year}`;
}

/** 站外链接统一在新标签页打开 */
export const externalLinkProps = {
  target: "_blank",
  rel: "noopener noreferrer",
} as const;
