import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/useT";
import { isBlocked, litStop, shownStops, stopNote, type StopNote } from "@/lib/routeStops";
import type { CategoryOverview } from "@/lib/routingOverview";

/** 出口线离顶边、第一个岔口离左端多远；最后一站的文字连同页边距要留多宽。 */
const TOP = 14;
const FIRST = 40;
const LAST = 150;
/** 请求每毫秒走多远。开出画面后再走 REST 这么长，才轮到下一趟。 */
const SPEED = 0.22;
const REST = 200;

/** 站名旁边那句话的样式。客户端页的 Key 列表也用它。 */
export const STOP_TONE: Record<StopNote["tone"], string> = {
  danger: "font-bold text-danger",
  warning: "text-warning",
  live: "text-text-primary",
  quiet: "text-text-secondary",
};

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** 跟着容器走的宽度：图按 1:1 画，线粗和字号在任何窗口宽度下都一样。 */
function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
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

/**
 * 一个客户端的线路。每条启用的 Key 是一个岔口，按使用顺序从左到右；亮着的线从左边进来，
 * 在能走的那个岔口拐上出口线。走不通的岔口放一根停车标。
 *
 * 图形对读屏隐藏，名字和状态都在下面的列表里。
 */
export function RouteStrip({ row, vaultLocked, moving, now }: {
  row: Pick<CategoryOverview, "running" | "stops" | "latest">;
  vaultLocked: boolean;
  /** 这个客户端有请求正在传输。 */
  moving: boolean;
  now: number;
}) {
  const t = useT();
  const [box, width] = useWidth(690);
  const lit = litStop(row, vaultLocked);
  const { shown, hidden } = shownStops(row.stops, lit, Math.max(2, Math.min(7, 1 + Math.floor((width - FIRST - LAST) / 112))));
  const columns = shown.length + (hidden > 0 ? 1 : 0);
  const depth = shown.length <= 1 ? 32 : shown.length <= 3 ? 48 : 64;
  const main = TOP + depth;
  const height = main + 16;
  const step = Math.floor(Math.min(150, (width - FIRST - LAST) / Math.max(columns - 1, 1)));
  const x = (index: number) => FIRST + index * step;
  const branch = (from: number) => `L${from + depth} ${TOP} H${width}`;

  const hit = lit === null ? null : shown.indexOf(row.stops[lit]);
  const end = shown.length === 0 ? 64 : x(shown.length - 1) + (hidden > 0 ? step - 14 : 0);
  /** 停车标：横在岔道上，浅岔道上靠岔口近一点。 */
  const stop = depth < 40 ? 20 : 27;

  return (
    <div ref={box} className="sr-strip">
      <svg viewBox={`0 0 ${width} ${height}`} height={height} aria-hidden="true">
        <g fill="none" strokeWidth="8" strokeLinejoin="round" className="stroke-rail">
          <path d={`M0 ${main} H${end}`} />
          {shown.map((item, index) => <path key={item.id} d={`M${x(index)} ${main} ${branch(x(index))}`} />)}
        </g>
        {row.running && shown.length === 0 && <path d={`M${end} ${main - 13} V${main + 13}`} strokeWidth="6" className="stroke-danger" />}
        {hit !== null && (
          <path key={shown[hit].id} d={`M0 ${main} H${x(hit)} ${branch(x(hit))}`} pathLength={1} fill="none" strokeWidth="8" strokeLinejoin="round" className="sr-lit stroke-primary" />
        )}
        {shown.map((item, index) => (
          <g key={item.id}>
            {isBlocked(item) && (
              <path d={`M${x(index) + stop - 10} ${main - stop - 10} l20 20`} strokeWidth="6" className="sr-stopbar stroke-danger" />
            )}
            <circle cx={x(index)} cy={main} r="10" strokeWidth="5" className={cn("fill-surface", isBlocked(item) ? "stroke-danger" : index === hit ? "stroke-primary" : "stroke-rail")} />
          </g>
        ))}
        {moving && hit !== null && <Train at={x(hit)} main={main} depth={depth} width={width} />}
      </svg>
      {columns > 0 && (
        <ol style={{ gridTemplateColumns: columns > 1 ? `repeat(${columns - 1}, ${step}px) minmax(0, 1fr)` : "minmax(0, 1fr)", paddingLeft: FIRST - 10 }}>
          {shown.map((item, index) => {
            const note = stopNote(row, item, index === hit, now, t);
            return (
              <li key={item.id}>
                <p className="truncate font-label text-base font-semibold leading-snug" title={item.name}>{item.name}</p>
                {note && <p className={cn("text-xs leading-snug tabular-nums", STOP_TONE[note.tone])}>{note.text}</p>}
              </li>
            );
          })}
          {hidden > 0 && <li className="pt-0.5 text-text-secondary">{t("overview.stop.more", { n: hidden })}</li>}
        </ol>
      )}
    </div>
  );
}

/** 正在走的请求。减少动态效果时停在岔道中间（见 styles.css）。 */
function Train({ at, main, depth, width }: { at: number; main: number; depth: number; width: number }) {
  const length = at + depth * Math.SQRT2 + (width + REST - at - depth);
  const shape = { x: -13, y: -7, width: 26, height: 14, rx: 3, strokeWidth: 3, stroke: "#15131f" };
  return (
    <>
      <rect
        {...shape}
        className="sr-train fill-go"
        style={{ offsetPath: `path("M0 ${main} H${at} L${at + depth} ${TOP} H${width + REST}")`, "--run": `${Math.round(length / SPEED)}ms` } as CSSProperties}
      />
      <rect {...shape} className="sr-train--resting fill-go" transform={`translate(${at + depth * 0.55} ${main - depth * 0.55}) rotate(-45)`} />
    </>
  );
}
