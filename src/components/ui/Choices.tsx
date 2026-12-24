import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface ChoicesProps<T extends string> {
  label: string;
  value: T;
  items: readonly { value: T; label: string; icon?: LucideIcon; /** 名称后面的数量。 */ count?: number }[];
  /** 项目多、会换行时用一排胶囊；三四项用分段控件（默认）。 */
  chips?: boolean;
  disabled?: boolean;
  onChange: (value: T) => void;
  className?: string;
}

/** 几选一：客户端、外观、筛选条件。切换整块内容、要用方向键走的，用 `Tabs`。 */
export function Choices<T extends string>({ label, value, items, chips = false, disabled, onChange, className }: ChoicesProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn(chips ? "sr-chips" : "sr-tabs", className)}>
      {items.map((item) => {
        const text = item.count === undefined ? item.label : `${item.label} ${item.count}`;
        const Icon = item.icon;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={item.value === value}
            disabled={disabled}
            onClick={() => onChange(item.value)}
            data-label={text}
            data-icon={Icon && ""}
            className="sr-tab tabular-nums"
          >
            {Icon ? <span className="flex items-center gap-1.5"><Icon size={14} aria-hidden />{text}</span> : text}
          </button>
        );
      })}
    </div>
  );
}
