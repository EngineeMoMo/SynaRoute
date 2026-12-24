import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/useT";
import { isBlocked, litStop, shownStops, stopNote, type StopNote } from "@/lib/routeStops";
import type { CategoryOverview } from "@/lib/routingOverview";

/** 「现在会不会选它」那句话的颜色。客户端页的 Key 列表也用它。 */
export const STOP_TONE: Record<StopNote["tone"], string> = {
  danger: "font-medium text-danger",
  warning: "text-warning",
  live: "text-primary",
  quiet: "text-text-secondary",
};

/** 一格至少这么宽，名字和状态才放得下；再多就收成「还有 N 条」。 */
const STEP_WIDTH = 172;

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useWidth(fallback: number) {
  const ref = useRef<HTMLOListElement>(null);
  const [width, setWidth] = useState(fallback);
  useIsomorphicLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const read = () => node.clientWidth && setWidth(Math.round(node.clientWidth));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** 一个客户端启用的 Key，按使用顺序从左到右。请求现在走的那条是紫色，走不通的写红字。 */
export function KeySteps({ row, vaultLocked, moving, now }: {
  row: Pick<CategoryOverview, "running" | "stops" | "latest">;
  vaultLocked: boolean;
  /** 这个客户端有请求正在传输。 */
  moving: boolean;
  now: number;
}) {
  const t = useT();
  const [list, width] = useWidth(700);
  const lit = litStop(row, vaultLocked);
  const { shown, hidden } = shownStops(row.stops, lit, Math.max(2, Math.min(6, Math.floor((width + 20) / STEP_WIDTH))));
  if (shown.length === 0) return null;
  return (
    <ol ref={list} className="sr-steps">
      {shown.map((stop) => {
        const index = row.stops.indexOf(stop);
        const here = index === lit;
        const note = stopNote(row, stop, here, now, t);
        return (
          <li key={stop.id} className="sr-step" data-lit={here || undefined} data-blocked={isBlocked(stop) || undefined}>
            <span className={cn("sr-step__order", here && moving && "status-pulse text-primary")} aria-hidden="true">
              <span className={cn(here && "text-primary-foreground")}>{index + 1}</span>
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium leading-snug" title={stop.name}>{stop.name}</p>
              {note && <p className={cn("text-[12px] leading-snug tabular-nums", STOP_TONE[note.tone])}>{note.text}</p>}
            </div>
          </li>
        );
      })}
      {hidden > 0 && <li className="self-center text-xs text-text-secondary">{t("overview.stop.more", { n: hidden })}</li>}
    </ol>
  );
}
