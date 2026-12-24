import type { ReactNode } from "react";
import type { CategoryIcon } from "@/lib/categoryIcons";

/** 页头：标题和一句说明排在同一条基线上，操作在右侧。只有客户端页给图标，用来认是哪个客户端。 */
export function PageHeader({
  icon: Icon,
  title,
  titleId,
  description,
  actions,
  tabs,
}: {
  icon?: CategoryIcon;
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
        <h1 id={titleId} className="sr-title">
          {Icon && <Icon size={24} className="mr-2.5 inline-block align-[-3px]" aria-hidden="true" />}
          {title}
        </h1>
        {description && <div className="text-xs leading-5 text-text-secondary">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      {tabs && <div className="sr-page-header__tabs">{tabs}</div>}
    </header>
  );
}
