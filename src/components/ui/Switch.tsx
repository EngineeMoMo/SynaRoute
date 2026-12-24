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

/** 开关：开着是紫色，圆钮在右。 */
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
      className="group relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full disabled:cursor-not-allowed disabled:opacity-50"
      {...rest}
    >
      <span
        aria-hidden
        className={cn("absolute inset-x-0 h-[22px] rounded-full transition-colors duration-200", checked ? "bg-primary-solid" : "bg-border-strong/70 group-hover:bg-border-strong")}
      />
      <span
        aria-hidden
        className={cn(
          "relative h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.28)] transition-transform duration-200 ease-out motion-reduce:transition-none",
          checked ? "translate-x-5" : "translate-x-0.5",
        )}
      />
    </button>
  );
}
