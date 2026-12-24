import { cn } from "@/lib/utils";

/**
 * 键位提示（`Ctrl K`、`Esc`），全应用只用这一个。
 *
 * aria-hidden：它是给看得见的人的记忆提示，读屏器已从按钮的文字或 `aria-label` 得到信息。
 */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      aria-hidden
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-[6px] border border-border bg-surface px-1.5 font-sans text-[12px] leading-none text-text-muted",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
