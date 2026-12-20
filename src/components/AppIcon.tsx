import { Monitor, Terminal } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AppId } from "@/lib/apps";

import antigravity from "@/assets/apps/antigravity.svg";
import claude from "@/assets/apps/claude.svg";
import codebuddy from "@/assets/apps/codebuddy.svg";
import deepseek from "@/assets/apps/deepseek.svg";
import gemini from "@/assets/apps/gemini.svg";
import githubcopilot from "@/assets/apps/githubcopilot.svg";
import grok from "@/assets/apps/grok.svg";
import hermes from "@/assets/apps/hermes.png";
import kimi from "@/assets/apps/kimi.svg";
import minimax from "@/assets/apps/minimax.svg";
import omp from "@/assets/apps/omp.svg";
import openai from "@/assets/apps/openai.svg";
import openclaw from "@/assets/apps/openclaw.svg";
import opencode from "@/assets/apps/opencode.svg";
import pi from "@/assets/apps/pi.svg";
import qoder from "@/assets/apps/qoder.svg";
import workbuddy from "@/assets/apps/workbuddy.svg";
import zcode from "@/assets/apps/zcode.png";

type IconAsset = {
  src: string;
  /** 单色、原本依赖 currentColor 的 SVGs 用 CSS mask 着色，才能随深色主题翻转。 */
  mask?: boolean;
  /** 自带深色块的标志需要一块浅色底，否则深色模式下像缺了半边。 */
  tile?: boolean;
};

const ICON_ASSETS: Record<AppId, IconAsset> = {
  claude: { src: claude },
  "claude-desktop": { src: claude },
  codex: { src: openai, mask: true },
  gemini: { src: gemini },
  grok: { src: grok, mask: true },
  opencode: { src: opencode, tile: true },
  openclaw: { src: openclaw },
  hermes: { src: hermes },
  pi: { src: pi },
  mcode: { src: minimax },
  kimi: { src: kimi },
  dsh: { src: deepseek },
  agy: { src: antigravity },
  omp: { src: omp },
  copilot: { src: githubcopilot, mask: true },
  workbuddy: { src: workbuddy },
  codebuddy: { src: codebuddy, mask: true },
  zcode: { src: zcode },
  qoder: { src: qoder, mask: true },
};

export type AppGlyphBadge = "terminal" | "desktop";

const BADGES: Record<AppGlyphBadge, typeof Terminal> = {
  terminal: Terminal,
  desktop: Monitor,
};

const DEFAULT_BADGE: Partial<Record<AppId, AppGlyphBadge>> = {
  claude: "terminal",
  "claude-desktop": "desktop",
};

export interface AppIconProps {
  app: AppId;
  size?: number;
  badge?: AppGlyphBadge;
  className?: string;
  title?: string;
}

/**
 * 品牌图标与 Claude CLI / Desktop 的终端 / 桌面角标。
 *
 * 图形来自 CC Switch 的 `src/icons/extracted`（MIT，见 THIRD_PARTY_NOTICES.md）。
 * 单色 logo 走 CSS mask，避免在深色主题下变成黑底黑图；其余保留厂商原色。
 */
export function AppIcon({ app, size = 18, badge, className, title }: AppIconProps) {
  const asset = ICON_ASSETS[app];
  const resolvedBadge = badge ?? DEFAULT_BADGE[app];
  const BadgeIcon = resolvedBadge ? BADGES[resolvedBadge] : null;
  const glyph = asset.mask ? (
    <span
      aria-hidden="true"
      className="block"
      style={{
        width: size,
        height: size,
        backgroundColor: "rgb(var(--text-primary))",
        WebkitMaskImage: `url("${asset.src}")`,
        maskImage: `url("${asset.src}")`,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  ) : (
    <span
      className={cn("block shrink-0 overflow-hidden", asset.tile && "rounded-[5px] p-[2px]")}
      style={asset.tile ? { backgroundColor: "#fff", width: size, height: size } : { width: size, height: size }}
    >
      <img
        src={asset.src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="h-full w-full object-contain"
      />
    </span>
  );

  return (
    <span
      aria-hidden="true"
      data-app-icon={app}
      title={title}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size + 2, height: size + 2 }}
    >
      {glyph}
      {BadgeIcon && (
        <span className="absolute -bottom-1 -right-1 flex h-[11px] w-[11px] items-center justify-center rounded-[3px] bg-surface text-text-secondary ring-1 ring-border">
          <BadgeIcon size={9} strokeWidth={3} aria-hidden="true" />
        </span>
      )}
    </span>
  );
}
