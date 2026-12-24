import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";

interface PopoverState {
  open: boolean;
  /** 挂在打开菜单的按钮上。 */
  trigger: RefObject<HTMLButtonElement>;
  toggle: () => void;
  /**
   * 关闭并把焦点还给按钮。选中某项后**先调它再执行动作**：
   * 动作里打开的弹窗会记下当时的焦点，关掉后才能回到这个按钮。
   */
  close: () => void;
}

/** 小菜单、下拉列表的开关状态，配合 `PopoverPanel` 使用。 */
export function usePopover(): PopoverState {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return {
    open,
    trigger,
    toggle: () => setOpen((value) => !value),
    close: () => {
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    },
  };
}

interface PopoverPanelProps {
  popover: PopoverState;
  role: "menu" | "listbox";
  label: string;
  className?: string;
  children: ReactNode;
}

/**
 * 小菜单、下拉列表的弹层：打开后焦点进到当前项，↑↓ / Home / End 移动，
 * Esc 关闭（`preventDefault` 后外层弹窗不会跟着关），Tab 关闭并从按钮继续往后走。
 *
 * 可选的项要带 `role="option"` 或 `role="menuitem"`，选中项另带 `aria-selected`。
 */
export function PopoverPanel({ popover, role, label, className, children }: PopoverPanelProps) {
  const panel = useRef<HTMLDivElement>(null);
  const entered = useRef(false);

  // 刻意每次渲染都跑：选项可能是打开之后才加载出来的，那时焦点还停在面板上，要交给第一项。
  useEffect(() => {
    const root = panel.current;
    if (!root || (entered.current && document.activeElement !== root)) return;
    entered.current = true;
    const items = choices(root);
    (items.find((item) => item.getAttribute("aria-selected") === "true") ?? items[0] ?? root).focus();
  });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      popover.close();
      return;
    }
    if (event.key === "Tab") {
      popover.close();
      return;
    }
    const items = choices(event.currentTarget);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const target =
      event.key === "ArrowDown" ? index + 1
      : event.key === "ArrowUp" ? Math.max(index, 0) - 1
      : event.key === "Home" ? 0
      : event.key === "End" ? -1
      : null;
    if (target === null || items.length === 0) return;
    event.preventDefault();
    items[(target + items.length) % items.length].focus();
  };

  return (
    <>
      {/* 用按下而不是点击来关：在菜单里按下、拖到外面松手时不该误关。
          `preventDefault` 防止浏览器随后把刚还给按钮的焦点清掉。 */}
      <div
        className="fixed inset-0 z-40"
        aria-hidden="true"
        onMouseDown={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          popover.close();
        }}
      />
      <div
        ref={panel}
        role={role}
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={cn(
          "absolute top-full z-50 mt-1.5 rounded-[12px] border border-border bg-surface-overlay p-1.5 shadow-elevated focus:outline-none [&>:is([role=option],[role=menuitem])]:rounded-[7px]",
          className,
        )}
      >
        {children}
      </div>
    </>
  );
}

function choices(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[role="option"], [role="menuitem"]')].filter(
    (item) => !item.matches(":disabled"),
  );
}
