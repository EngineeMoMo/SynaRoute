import type { ReactNode } from "react";
import type { CategoryIcon } from "@/lib/categoryIcons";

/**
 * 页头：图标 + 标题 + 说明 + 右侧操作区。
 *
 * # 图标与标题是「共享元素」
 *
 * 两者各带一个 `view-transition-name`，于是切页时浏览器把它们当成**同一个元素的
 * 前后两态**，做位置与尺寸的连续补间 —— 标题从「Claude CLI」变成「运行日志」时
 * 是平滑移动 + 交叉淡化，而不是闪一下重绘。动画曲线在 styles.css 里统一定义。
 *
 * 🔴 **名字必须全局唯一**：重复的 `view-transition-name` 会让浏览器**中止整场过渡**
 * （不只是这一个元素不动，是切页的所有动画一起没了，且控制台不一定报错）。
 * 这里安全的前提是 App.tsx 的 if 链同一时刻只渲染一个页面、也就只有一个 PageHeader。
 * 将来若出现「一屏两个页头」（比如分栏布局），必须改成按页面传入不同的名字。
 */
export function PageHeader({
  icon: Icon,
  title,
  description,
  actions,
}: {
  icon?: CategoryIcon;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="sr-page-header flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex items-center gap-2.5">
          {Icon && (
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-primary/15 bg-primary/8 text-primary shadow-sm"
              style={{ viewTransitionName: "page-icon" }}
            >
              <Icon size={17} aria-hidden="true" />
            </span>
          )}
          <h1
            className="break-words text-xl font-semibold tracking-[-0.035em] text-text-primary"
            style={{ viewTransitionName: "page-title" }}
          >
            {title}
          </h1>
        </div>
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
      {description && <div className="w-full text-xs leading-5 text-text-secondary">{description}</div>}
    </header>
  );
}
