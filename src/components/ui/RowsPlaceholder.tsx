/** 要读一两秒的列表：先按真实的行高画出几行，文字的位置留空，不闪动，读到以后也不跳。 */
export function RowsPlaceholder({ label, rows = 6 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label} className="sr-rows">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden className="flex items-center gap-3.5 py-3">
          <div className="sr-placeholder h-12 w-12 shrink-0 rounded-[23%]" />
          <div className="flex-1 space-y-3">
            <div className="sr-placeholder" style={{ width: `${[20, 15, 24][index % 3]}%` }} />
            <div className="sr-placeholder" style={{ width: `${[52, 38, 46][index % 3]}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
