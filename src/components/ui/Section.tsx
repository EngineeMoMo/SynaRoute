import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionProps {
  title: ReactNode;
  /** 传了 id，跳转菜单就能把焦点放到这一块上。 */
  id?: string;
  /** 跟在区块名后面的操作。 */
  actions?: ReactNode;
  /** 区块名放在内容上方，内容占满整行：表格和长列表用。 */
  wide?: boolean;
  className?: string;
  children: ReactNode;
}

/** 页面里的一块内容。没有边框和底色，和前一块之间隔一条线。 */
export function Section({ title, id, actions, wide = false, className, children }: SectionProps) {
  const titleId = useId();
  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      aria-labelledby={titleId}
      className={cn("sr-section", wide && "sr-section--wide")}
    >
      <div className={cn("min-w-0", actions && (wide ? "flex flex-wrap items-center justify-between gap-x-4 gap-y-2" : "space-y-2"))}>
        <h2 id={titleId} className="sr-section__title">{title}</h2>
        {actions}
      </div>
      <div className={cn("min-w-0 space-y-4", className)}>{children}</div>
    </section>
  );
}
