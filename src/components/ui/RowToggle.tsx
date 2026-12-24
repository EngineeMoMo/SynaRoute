import type { ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** 分组里能点开的一行：圆图标、标题、补充文字、箭头。整行都能点；圆图标有颜色，表示要人看一眼。 */
export function RowToggle({ icon: Icon, color = "bg-border-strong", title, open, onToggle, controls, children }: {
  icon: LucideIcon;
  /** 圆图标的底色，如 `bg-warning`。 */
  color?: string;
  title: ReactNode;
  open: boolean;
  onToggle: () => void;
  /** 展开后显示的那一块的 id。 */
  controls?: string;
  /** 标题和箭头之间的内容。要自己占满剩下的宽度，箭头才会靠右。 */
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="flex min-h-11 w-full items-center gap-3 rounded-card px-3.5 py-2 text-left text-[13px] focus-visible:outline-offset-[-2px]"
    >
      <span aria-hidden className={cn("sr-dot-icon", color)}><Icon size={13} strokeWidth={2.4} /></span>
      <span className="shrink-0 font-semibold">{title}</span>
      {children}
      <ChevronDown size={16} aria-hidden className={cn("shrink-0 text-text-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} />
    </button>
  );
}
