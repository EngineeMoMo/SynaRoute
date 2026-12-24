import { forwardRef, type ForwardedRef, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export type InlineAlertTone = "info" | "success" | "warning" | "danger";

const tones: Record<InlineAlertTone, { band: string; mark: string; icon: LucideIcon }> = {
  info: { band: "", mark: "text-info", icon: Info },
  success: { band: "sr-band--success", mark: "text-success", icon: CheckCircle2 },
  warning: { band: "sr-band--warning", mark: "text-warning", icon: AlertTriangle },
  danger: { band: "sr-band--danger", mark: "text-danger", icon: AlertCircle },
};

export interface InlineAlertProps {
  tone?: InlineAlertTone;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  role?: "alert" | "status";
}

/** 页面里的一条提醒：淡底的圆角条。颜色只在底色和图标上，文字一律用正文颜色。 */
function InlineAlertBase(
  {
    tone = "info",
    icon: CustomIcon,
    action,
    children,
    className,
    role,
  }: InlineAlertProps,
  ref: ForwardedRef<HTMLDivElement>,
) {
  const { band, mark, icon } = tones[tone];
  const Icon = CustomIcon ?? icon;
  return (
    <div ref={ref} className={cn("sr-band flex items-start gap-2.5 px-3.5 py-2.5 text-xs leading-relaxed", band, className)} role={role}>
      <Icon size={15} className={cn("mt-[3px] shrink-0", mark)} aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {/* 按钮比一行字高，往外让一点，才和第一行对齐，也不把整条撑高 */}
      {action && <div className="-my-1.5 shrink-0">{action}</div>}
    </div>
  );
}

export const InlineAlert = forwardRef(InlineAlertBase);
InlineAlert.displayName = "InlineAlert";
