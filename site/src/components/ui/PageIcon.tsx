import type { CSSProperties } from "react";
import {
  Brain,
  Gauge,
  LayoutGrid,
  LockKeyhole,
  Plug,
  ScrollText,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Terminal,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 彩色方块上一个白色图形。程序侧栏里有的页面，图形和颜色与 src/components/Sidebar.tsx 相同，
 * 在程序里一眼认得出来；其余几个是网页上另外要用的。
 */
const ICONS = {
  policies: { icon: Workflow, tint: "101 85 242" },
  brain: { icon: Brain, tint: "217 70 143" },
  skills: { icon: Sparkles, tint: "232 113 10" },
  logs: { icon: ScrollText, tint: "113 113 122" },
  usage: { icon: Gauge, tint: "22 160 90" },
  reliability: { icon: ShieldCheck, tint: "14 143 203" },
  apps: { icon: LayoutGrid, tint: "47 125 246" },
  models: { icon: Shuffle, tint: "13 148 136" },
  mcp: { icon: Plug, tint: "13 148 136" },
  security: { icon: LockKeyhole, tint: "82 82 91" },
  terminal: { icon: Terminal, tint: "63 63 70" },
} satisfies Record<string, { icon: LucideIcon; tint: string }>;

export type PageIconId = keyof typeof ICONS;

export function PageIcon({ id, size = 44, className }: { id: PageIconId; size?: number; className?: string }) {
  const { icon: Icon, tint } = ICONS[id];
  return (
    <span
      aria-hidden="true"
      className={cn("page-icon", className)}
      style={{ "--tint": tint, width: size, height: size } as CSSProperties}
    >
      <Icon size={Math.round(size * 0.56)} strokeWidth={2} />
    </span>
  );
}
