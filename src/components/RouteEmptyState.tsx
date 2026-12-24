import type { ReactNode } from "react";

/** 还没有内容时的占位：一条还没通车的线路，旁边写清楚下一步做什么。 */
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
    <div className="py-6">
      <svg className="route-empty-visual block w-full max-w-[420px]" viewBox="0 0 420 84" aria-hidden="true">
        <g fill="none" strokeWidth="8" strokeDasharray="18 10" className="stroke-rail">
          <path d="M0 68 H420" />
          <path d="M120 68 L172 16 H420" />
        </g>
        <circle cx="120" cy="68" r="10" strokeWidth="5" className="fill-background stroke-border-strong" />
      </svg>
      <h2 className="mt-5 text-lg font-bold">{title}</h2>
      <p className="mt-1.5 max-w-md text-text-secondary">{description}</p>
      <div className="mt-5">{action}</div>
    </div>
  );
}
