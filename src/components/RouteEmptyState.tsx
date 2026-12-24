import type { ReactNode } from "react";
import { Waypoints } from "lucide-react";

/** 还没有内容时的占位：一个还没接上线的路由，下面写清楚下一步做什么。 */
export function RouteEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action: ReactNode;
}) {
  return (
    <div className="sr-group flex flex-col items-center px-6 pb-9 pt-7 text-center">
      <svg className="route-empty-visual h-[104px] w-[232px]" viewBox="0 0 232 104" aria-hidden="true">
        <g fill="none" strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" className="stroke-border-strong/70">
          <path d="M116 46 V74 M44 74 V68 a8 8 0 0 1 8 -8 H180 a8 8 0 0 1 8 8 V74" />
        </g>
        <rect x="94" y="2" width="44" height="44" rx="12" className="fill-primary/12" />
        <Waypoints x={105} y={13} width={22} height={22} strokeWidth={1.75} className="text-primary" />
        {[16, 88, 160].map((x) => (
          <g key={x}>
            <rect x={x} y="75" width="56" height="26" rx="8" strokeWidth="1" className="fill-surface-hover stroke-border" />
            <circle cx={x + 14} cy="88" r="4" className="fill-border-strong/50" />
            <path d={`M${x + 24} 88 H${x + 44}`} strokeWidth="4" strokeLinecap="round" className="stroke-border-strong/30" />
          </g>
        ))}
      </svg>
      <h2 className="mt-4 text-[15px] font-semibold">{title}</h2>
      <p className="mt-1 max-w-md text-xs text-text-secondary">{description}</p>
      <div className="mt-5">{action}</div>
    </div>
  );
}
