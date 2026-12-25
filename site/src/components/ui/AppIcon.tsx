import { Monitor, Terminal } from "lucide-react";
import antigravity from "@apps/antigravity.svg";
import claude from "@apps/claude.svg";
import deepseek from "@apps/deepseek.svg";
import gemini from "@apps/gemini.svg";
import grok from "@apps/grok.svg";
import kimi from "@apps/kimi.svg";
import minimax from "@apps/minimax.svg";
import omp from "@apps/omp.svg";
import openai from "@apps/openai.svg";
import openclaw from "@apps/openclaw.svg";
import opencode from "@apps/opencode.svg";
import pi from "@apps/pi.svg";
import hermes from "@/assets/hermes.webp";
import { cn } from "@/lib/utils";

/**
 * 客户端和厂商的图标，和程序里显示的是同一批文件（仓库根目录的 src/assets/apps，
 * 来源见 THIRD_PARTY_NOTICES.md）。Hermes 那张原图较大，这里用缩到 96px 的副本。
 */
const ICONS: Record<string, { src: string; mono?: boolean; badge?: typeof Terminal }> = {
  // 客户端，键是 data/clients.ts 里的 id
  "claude-cli": { src: claude, badge: Terminal },
  "claude-desktop": { src: claude, badge: Monitor },
  // 单色图标只有形状，颜色由这里涂
  codex: { src: openai, mono: true },
  grok: { src: grok, mono: true },
  opencode: { src: opencode },
  hermes: { src: hermes },
  pi: { src: pi },
  mcode: { src: minimax },
  openclaw: { src: openclaw },
  omp: { src: omp },
  kimi: { src: kimi },
  // 功能配图里用到的其他几个
  claude: { src: claude },
  antigravity: { src: antigravity },
  deepseek: { src: deepseek },
  gemini: { src: gemini },
};

/**
 * 带底板的图标。底板在两种主题里都是白的，和手机、电脑上的应用图标一样；高对比度主题里也保留原色，
 * 有几个标志带黑色部分，换成黑底会缺一块。旁边总有名字，所以对读屏软件隐藏。
 */
export function AppIcon({ id, size = 44, className }: { id: string; size?: number; className?: string }) {
  const { src, mono, badge: Badge } = ICONS[id];
  const glyph = Math.round(size * 0.58);
  const mask = `url("${src}") center / contain no-repeat`;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-[23.5%] bg-white shadow-icon forced-color-adjust-none",
        className,
      )}
      style={{ width: size, height: size }}
    >
      {mono ? (
        <span className="bg-black" style={{ width: glyph, height: glyph, WebkitMask: mask, mask }} />
      ) : (
        <img
          src={src}
          alt=""
          width={glyph}
          height={glyph}
          className="object-contain"
          style={{ width: glyph, height: glyph }}
        />
      )}
      {Badge && (
        <span
          className="absolute flex items-center justify-center rounded-[27%] bg-white text-black shadow-icon"
          style={{ right: -size * 0.09, bottom: -size * 0.09, width: size * 0.4, height: size * 0.4 }}
        >
          <Badge size={size * 0.24} strokeWidth={2.4} />
        </span>
      )}
    </span>
  );
}
