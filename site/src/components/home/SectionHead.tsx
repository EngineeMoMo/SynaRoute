import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** 首页每一段的开头：左边是大标题和一句话，右边可以放一个链接。 */
export function SectionHead({ id, title, lead, link, className }: { id: string; title: string; lead?: string; link?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-x-12 gap-y-5", className)}>
      <div className="max-w-[46rem]">
        <h2 id={id} className="title-section">
          {title}
        </h2>
        {lead && <p className="lead mt-4 sm:mt-5">{lead}</p>}
      </div>
      {link && <p className="pb-1.5">{link}</p>}
    </div>
  );
}
