import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ICON_TONE = {
  primary: "bg-primary-solid",
  neutral: "bg-border-strong",
  success: "bg-success",
  info: "bg-info",
  danger: "bg-danger",
};

/** 一个数字一格：左上是彩色圆图标，右上是数字，下面写它是什么。几格并排时外面套 `sr-metrics`。 */
export function Metric({ icon: Icon, label, value, note, tone = "primary" }: {
  icon?: LucideIcon;
  label: ReactNode;
  value: ReactNode;
  /** 数字下面再补一句，比如它没有算进去什么。 */
  note?: ReactNode;
  tone?: keyof typeof ICON_TONE;
}) {
  return (
    <div className="sr-metric">
      {Icon && <span aria-hidden className={cn("sr-metric__icon", ICON_TONE[tone])}><Icon size={16} strokeWidth={2.2} /></span>}
      <p className="sr-metric__label">{label}</p>
      <p className="sr-metric__value">{value}</p>
      {note && <div className="col-span-full text-xs text-text-secondary">{note}</div>}
    </div>
  );
}
