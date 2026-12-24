import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** 名称后面的短标注：一个淡底的胶囊。颜色只表示状态，文字用同色系里能看清的深色。 */
const badgeVariants = cva("inline-flex h-5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[12px] font-medium leading-none forced-colors:border", {
  variants: {
    variant: {
      neutral: "bg-fill text-text-secondary",
      success: "bg-success/12 text-success",
      warning: "bg-warning-soft text-warning",
      danger: "bg-danger/12 text-danger",
      info: "bg-info/12 text-info",
      primary: "bg-primary/12 text-primary",
    },
  },
  defaultVariants: { variant: "neutral" },
});

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

const statusTone = {
  neutral: { dot: "bg-border-strong", text: "" },
  success: { dot: "bg-success", text: "" },
  warning: { dot: "bg-warning", text: "font-medium text-warning" },
  danger: { dot: "bg-danger", text: "font-medium text-danger" },
  info: { dot: "bg-info", text: "" },
};

interface StatusProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: keyof typeof statusTone;
  /** 正在进行中。 */
  pulse?: boolean;
}

/**
 * 一个状态：小圆点加文字。正常的只有圆点有颜色，要留意的连文字一起变色。
 *
 * 要转发 ref：它会直接放进 `Tooltip`，拿不到元素时提示框会画在窗口左上角。
 */
export const Status = React.forwardRef<HTMLSpanElement, StatusProps>(({ tone = "neutral", pulse, className, children, ...props }, ref) => {
  const { dot, text } = statusTone[tone];
  return (
    <span ref={ref} className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap tabular-nums", text, className)} {...props}>
      <span aria-hidden className={cn("h-[7px] w-[7px] shrink-0 rounded-full", dot, pulse && "status-pulse text-info")} />
      {children}
    </span>
  );
});
Status.displayName = "Status";
