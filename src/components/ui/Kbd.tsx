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
        "inline-flex shrink-0 items-center border border-border-strong/60 px-1 py-0.5 font-label text-xs leading-none text-text-muted",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
