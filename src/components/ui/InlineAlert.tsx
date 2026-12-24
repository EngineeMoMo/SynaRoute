import { forwardRef, type ForwardedRef, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export type InlineAlertTone = "info" | "success" | "warning" | "danger";

const tones: Record<InlineAlertTone, { band: string; mark: string; icon: LucideIcon }> = {
  info: { band: "bg-info/12", mark: "text-info", icon: Info },
  success: { band: "bg-success/12", mark: "text-success", icon: CheckCircle2 },
  warning: { band: "bg-warning/12", mark: "text-warning", icon: AlertTriangle },
  danger: { band: "bg-danger/12", mark: "text-danger", icon: AlertCircle },
};

export interface InlineAlertProps {
  tone?: InlineAlertTone;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  role?: "alert" | "status";
}

/** 页面里的一条提醒。颜色只在底色和图标上，文字一律墨色。 */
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
    <div ref={ref} className={cn("flex items-start gap-2.5 px-3 py-2 text-xs leading-relaxed text-text-primary", band, className)} role={role}>
      <Icon size={15} className={cn("mt-[3px] shrink-0", mark)} aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export const InlineAlert = forwardRef(InlineAlertBase);
InlineAlert.displayName = "InlineAlert";
