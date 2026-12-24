import { useRef, type ReactNode, type RefObject } from "react";
import { useModalLayer } from "@/lib/useModalLayer";
import { cn } from "@/lib/utils";

export type DialogSize = "sm" | "md" | "lg" | "xl";

const sizeClasses: Record<DialogSize, string> = {
  sm: "w-[min(420px,100%)]",
  md: "w-[min(520px,100%)]",
  lg: "w-[min(640px,100%)]",
  xl: "w-[min(760px,100%)]",
};

/**
 * 统一弹窗外壳：外观、Tab 循环、Esc 关闭、点遮罩关闭、关闭后交还焦点都在这里。
 *
 * 打开时默认聚焦第一个控件；要指定别的控件，给它加 `autoFocus` 或 `data-autofocus`。
 */
export function DialogFrame({
  children,
  onClose,
  size = "md",
  role = "dialog",
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  className,
  overlayClassName,
  panelRef,
}: {
  children: ReactNode;
  /** Esc 与点遮罩都走它；正在提交、不允许关闭时传 `undefined`。 */
  onClose: (() => void) | undefined;
  size?: DialogSize;
  role?: "dialog" | "alertdialog";
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  className?: string;
  overlayClassName?: string;
  panelRef?: RefObject<HTMLDivElement>;
}) {
  const ownPanel = useRef<HTMLDivElement>(null);
  const panel = panelRef ?? ownPanel;
  useModalLayer(panel, onClose);
  return (
    <div
      className={cn("fixed inset-0 z-50 flex items-center justify-center p-4 sr-overlay", overlayClassName)}
      onMouseDown={(event) => {
        // 只认「在遮罩上按下」：在框内拖选文字、松手落到遮罩上不能误关。
        if (event.target !== event.currentTarget || !onClose) return;
        // 不拦住的话，浏览器随后会按这次点击清掉刚交还给打开者的焦点。
        event.preventDefault();
        onClose();
      }}
    >
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        className={cn("sr-dialog flex max-h-[90vh] flex-col overflow-hidden focus:outline-none", sizeClasses[size], className)}
      >
        {children}
      </div>
    </div>
  );
}

/** 弹窗标题的字号；带关闭按钮、说明的标题区也用它。 */
export const dialogTitle = "text-lg font-bold leading-snug text-text-primary";

export function DialogHeader({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex shrink-0 items-start justify-between gap-3 px-6 pb-2 pt-5 [&>button]:-mt-1", className)}>{children}</div>;
}

export function DialogBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-3", className)}>{children}</div>;
}

export function DialogFooter({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex shrink-0 items-center justify-end gap-2 px-6 pb-5 pt-3", className)}>{children}</div>;
}
