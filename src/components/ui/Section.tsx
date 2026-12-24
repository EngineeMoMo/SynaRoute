import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionProps {
  title: ReactNode;
  /** 传了 id，跳转菜单就能把焦点放到这一块上。 */
  id?: string;
  /** 标题同一行右边的操作。 */
  actions?: ReactNode;
  /** 内容自己就分得清（表格、一行行的列表）时不要灰底，直接写在页面上。 */
  plain?: boolean;
  className?: string;
  children: ReactNode;
}

/** 页面里的一节：标题写在页面上，内容放在下面的灰底分组里。 */
export function Section({ title, id, actions, plain, className, children }: SectionProps) {
  const titleId = useId();
  return (
    <section id={id} tabIndex={id ? -1 : undefined} aria-labelledby={titleId} className="sr-section">
      <div className="sr-section__head">
        <h2 id={titleId} className="sr-section__title">{title}</h2>
        {actions}
      </div>
      <div className={cn("min-w-0 space-y-4", !plain && "sr-group px-4 py-3.5", className)}>{children}</div>
    </section>
  );
}
