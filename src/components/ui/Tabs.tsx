import { useRef, type KeyboardEvent } from "react";

interface TabsProps<T extends string> {
  /** 同一页有多组标签时用来区分；对应的内容区用 `tabPanelProps(id, value)`。 */
  id: string;
  label: string;
  value: T;
  items: readonly { value: T; label: string }[];
  /** 忙碌时不切换。用 `aria-disabled` 而不是 `disabled`：后者会让刚按下的标签丢掉焦点。 */
  disabled?: boolean;
  onChange: (value: T) => void;
}

/** 页内标签。整组对 Tab 键只算一站，←→ / Home / End 在标签之间切换。 */
export function Tabs<T extends string>({ id, label, value, items, disabled = false, onChange }: TabsProps<T>) {
  const list = useRef<HTMLDivElement>(null);

  const select = (next: T) => {
    if (!disabled && next !== value) onChange(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const index = items.findIndex((item) => item.value === value);
    const target =
      event.key === "ArrowRight" ? index + 1
      : event.key === "ArrowLeft" ? index - 1
      : event.key === "Home" ? 0
      : event.key === "End" ? -1
      : null;
    if (target === null || disabled) return;
    event.preventDefault();
    const next = (target + items.length) % items.length;
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
    select(items[next].value);
  };

  return (
    <div ref={list} role="tablist" aria-label={label} className="sr-tabs" onKeyDown={onKeyDown}>
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            id={`${id}-tab-${item.value}`}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={selected ? `${id}-panel` : undefined}
            aria-disabled={disabled || undefined}
            tabIndex={selected ? 0 : -1}
            className="sr-tab"
            data-label={item.label}
            onClick={() => select(item.value)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/** 当前标签对应的内容区属性。没显示的内容区不要带。 */
export function tabPanelProps(id: string, value: string) {
  return { id: `${id}-panel`, role: "tabpanel", "aria-labelledby": `${id}-tab-${value}` } as const;
}
