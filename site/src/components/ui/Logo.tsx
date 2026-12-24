/**
 * 品牌标记，图形与应用图标（src-tauri/icons）、标签页图标（scripts/gen-favicon.mjs）相同。
 * 颜色写死而不跟随主题：它是应用图标，深色页面上也该是同一个样子。
 * 坐标取自 lucide 的 Waypoints，按 20/24 缩小后居中；改图形要同时改 gen-favicon.mjs。
 */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="7.5" fill="#6D5EF7" />
      <g transform="translate(6 6) scale(0.8333)" stroke="#fff" strokeWidth="2" strokeLinecap="round" fill="#fff">
        <path d="m10.2 6.3-3.9 3.9" />
        <path d="M7 12h10" />
        <path d="m13.8 17.7 3.9-3.9" />
        <circle cx="12" cy="4.5" r="2.5" stroke="none" />
        <circle cx="4.5" cy="12" r="2.5" stroke="none" />
        <circle cx="19.5" cy="12" r="2.5" stroke="none" />
        <circle cx="12" cy="19.5" r="2.5" stroke="none" />
      </g>
    </svg>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="text-[1.0625rem] font-semibold leading-none tracking-[-0.018em]">SynaRoute</span>
    </span>
  );
}
