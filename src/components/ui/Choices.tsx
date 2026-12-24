import { cn } from "@/lib/utils";

interface ChoicesProps<T extends string> {
  label: string;
  value: T;
  items: readonly { value: T; label: string; /** 名称后面的数量。 */ count?: number }[];
  disabled?: boolean;
  onChange: (value: T) => void;
  className?: string;
}

/** 几选一：客户端、外观、筛选条件。切换整块内容、要用方向键走的，用 `Tabs`。 */
export function Choices<T extends string>({ label, value, items, disabled, onChange, className }: ChoicesProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-x-5", className)}>
      {items.map((item) => {
        const text = item.count === undefined ? item.label : `${item.label} ${item.count}`;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={item.value === value}
            disabled={disabled}
            onClick={() => onChange(item.value)}
            data-label={text}
            className="sr-tab tabular-nums"
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}
