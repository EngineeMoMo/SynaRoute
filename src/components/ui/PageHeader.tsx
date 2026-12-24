import type { ReactNode } from "react";

/** 页头：大标题、一句说明，操作在右侧。 */
export function PageHeader({
  title,
  titleId,
  description,
  actions,
  tabs,
}: {
  title: string;
  titleId?: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** 页内一级切换：`Tabs` 或 `Choices`。 */
  tabs?: ReactNode;
}) {
  return (
    <header className="sr-page-header">
      <div className="sr-page-header__text">
        <h1 id={titleId} className="sr-title">{title}</h1>
        {description && <div className="mt-1 text-pretty text-xs leading-5 text-text-secondary">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      {tabs && <div className="sr-page-header__tabs">{tabs}</div>}
    </header>
  );
}
