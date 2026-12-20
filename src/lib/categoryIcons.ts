import { createElement, type ComponentType } from "react";
import type { CategoryType } from "@/types";
import { AppIcon } from "@/components/AppIcon";
import type { AppId } from "@/lib/apps";

/**
 * 分类图标的唯一来源 —— Sidebar / CommandPalette / Onboarding / 分类页头共用。
 *
 * 图标不再是 lucide 的通用轮廓，而是与 CC Switch 同一个品牌 logo：
 * Claude CLI 与 Claude Desktop 共用 Claude 标志，用右下角终端 / 显示器角标区分；
 * 其余客户端使用各自官方标志。图形资产见 `src/assets/apps`。
 */
export interface CategoryIconProps {
  size?: number | string;
  className?: string;
  strokeWidth?: number | string;
  "aria-hidden"?: boolean | "true" | "false";
}

export type CategoryIcon = ComponentType<CategoryIconProps>;

function icon(app: AppId, badge?: "terminal" | "desktop"): CategoryIcon {
  const Component = (props: CategoryIconProps) =>
    createElement(AppIcon, { app, badge, size: typeof props.size === "number" ? props.size : undefined, className: props.className });
  Component.displayName = `CategoryIcon(${app}${badge ? `-${badge}` : ""})`;
  return Component;
}

export const CATEGORY_ICONS: Record<CategoryType, CategoryIcon> = {
  "claude-cli": icon("claude", "terminal"),
  "claude-desktop": icon("claude-desktop", "desktop"),
  codex: icon("codex"),
  opencode: icon("opencode"),
  grok: icon("grok"),
  hermes: icon("hermes"),
  pi: icon("pi"),
  mcode: icon("mcode"),
  openclaw: icon("openclaw"),
  omp: icon("omp"),
  kimi: icon("kimi"),
};
