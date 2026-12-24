import { cn } from "@/lib/utils";

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "title"?: string;
}

/** 开关：一小段轨道加一个岔口。开 = 轨道亮起，岔口在右端。 */
export function Switch({
  checked,
  onCheckedChange,
  disabled,
  ...rest
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onCheckedChange(!checked)}
      className="group relative inline-flex h-6 w-9 shrink-0 cursor-pointer items-center disabled:cursor-not-allowed disabled:opacity-50"
      {...rest}
    >
      <span
        aria-hidden
        className={cn("absolute inset-x-0 h-1.5 transition-colors duration-150", checked ? "bg-primary" : "bg-border-strong/60")}
      />
      <span
        aria-hidden
        className={cn(
          "relative h-[18px] w-[18px] rounded-full border-4 bg-surface transition duration-150",
          checked ? "translate-x-[18px] border-primary" : "border-border-strong group-hover:border-text-secondary",
        )}
      />
    </button>
  );
}
