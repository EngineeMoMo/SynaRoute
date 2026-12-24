import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** 名称下面的一行附加信息（来源、路径、时间）。各项之间用间距隔开，空的不显示。 */
export function Meta({ items, className, title }: { items: ReactNode[]; className?: string; title?: string }) {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  return (
    <p title={title} className={cn("flex min-w-0 flex-wrap gap-x-4 text-xs leading-relaxed text-text-secondary", className)}>
      {shown.map((item, index) => <span key={index} className="min-w-0 break-words [overflow-wrap:anywhere]">{item}</span>)}
    </p>
  );
}
