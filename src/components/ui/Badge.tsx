import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** 名称后面的短标注：只用文字颜色区分，不加底色和边框。要处理的（警告、出错）加粗。 */
const badgeVariants = cva("inline-flex items-center gap-1.5 text-xs", {
  variants: {
    variant: {
      neutral: "text-text-secondary",
      success: "text-success",
      warning: "font-bold text-warning",
      danger: "font-bold text-danger",
      info: "text-info",
      primary: "text-primary",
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
