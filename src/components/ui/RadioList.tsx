import { useId } from "react";
import { cn } from "@/lib/utils";

/** 几选一，每一项底下带一句说明。名字本身就够懂的，用 `Choices`。 */
export function RadioList<T extends string>({ label, value, items, disabled, onChange, className }: {
  label: string;
  value: T;
  items: readonly { value: T; label: string; desc: string }[];
  disabled?: boolean;
  onChange: (value: T) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cn("space-y-3", className)}>
      {items.map((item) => (
        <label key={item.value} className="flex items-start gap-2.5">
          <input
            type="radio"
            name={name}
            checked={item.value === value}
            disabled={disabled}
            onChange={() => onChange(item.value)}
            className="mt-1 shrink-0"
          />
          <span className="min-w-0">
            <span className={item.value === value ? "font-bold" : undefined}>{item.label}</span>
            <span className="block max-w-[46rem] text-xs leading-relaxed text-text-secondary">{item.desc}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
