import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Check } from "lucide-react";

interface ComboboxProps {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  placeholder?: string;
  /** 允许输入不在候选里的自定义值（默认允许） */
  allowCustom?: boolean;
  className?: string;
  id?: string;
  maxLength?: number;
  disabled?: boolean;
  /** 空态文案。**必填**：本组件在 ui/ 下、拿不到 useT()，若给默认值就只能写死一种语言
   *  （原先默认 "无匹配项"，英文界面下会露出中文）。设为必填让编译器强制调用方传已翻译的串。 */
  emptyHint: string;
  /** 没有用 `<label htmlFor>` 关联时，读屏靠它知道这个框是填什么的。 */
  ariaLabel?: string;
}

/**
 * 可搜索下拉：点输入框、点箭头或按 ↓ 展开全部候选；输入时按子串过滤但始终保留已输入文本；
 * 允许自定义值。用于「默认兜底模型」「映射真实名」等——datalist 选中后无法再列全部候选，故自建。
 *
 * 键盘：↑↓ 移动、Enter 选中、Esc 只收起列表（不关外层弹窗）、Tab 离开时收起。
 * 用键盘 Tab 进来**不自动展开**：表单里连着几个这样的框，每经过一个就弹一层列表，会盖住下面的字段。
 */
export function Combobox({
  value,
  options,
  onChange,
  placeholder,
  allowCustom = true,
  className = "sr-control h-9 w-full px-3 text-sm placeholder:text-text-muted",
  id,
  maxLength,
  disabled = false,
  emptyHint,
  ariaLabel,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  // 展开时以当前值为初始查询；过滤只在用户实际输入后生效
  const [typing, setTyping] = useState(false);
  const filtered = useMemo(() => {
    if (!typing || !query.trim()) return options;
    const q = query.trim().toLowerCase();
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, query, typing]);

  const expand = () => {
    if (disabled) return;
    setOpen(true);
    setTyping(false);
    setCursor(options.indexOf(value));
  };
  const collapse = () => {
    setOpen(false);
    setTyping(false);
    setCursor(-1);
  };

  // 点击外部关闭
  useEffect(() => {
    if (!open) return;
    if (disabled) {
      collapse();
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) collapse();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, disabled]);

  useEffect(() => {
    if (open && cursor >= 0) listRef.current?.children[cursor]?.scrollIntoView({ block: "nearest" });
  }, [open, cursor]);

  const commit = (v: string) => {
    if (disabled) return;
    onChange(v);
    collapse();
    setQuery("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return expand();
      if (filtered.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setCursor((i) => (i < 0 ? (step > 0 ? 0 : filtered.length - 1) : (i + step + filtered.length) % filtered.length));
    } else if (e.key === "Enter" && open && filtered[cursor] !== undefined) {
      e.preventDefault();
      commit(filtered[cursor]);
    } else if (e.key === "Escape" && open) {
      // 只收起列表。不拦住的话，外层弹窗会把这次 Esc 当成「关闭」，刚填的内容跟着没了。
      e.preventDefault();
      collapse();
    } else if (e.key === "Tab") {
      collapse();
    }
  };

  const shownValue = open && typing ? query : value;

  return (
    <div ref={rootRef} className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && cursor >= 0 ? `${listId}-${cursor}` : undefined}
          autoComplete="off"
          maxLength={maxLength}
          disabled={disabled}
          className={`${className} pr-8`}
          value={shownValue}
          placeholder={placeholder}
          onChange={(e) => {
            setTyping(true);
            setQuery(e.target.value);
            setOpen(true);
            setCursor(-1);
            if (allowCustom) onChange(e.target.value);
          }}
          onClick={() => {
            if (!open) expand();
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
          // 按下时不抢焦点：焦点留在输入框里，展开后才能直接用方向键。
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) collapse();
            else expand();
            inputRef.current?.focus();
          }}
          className="absolute inset-y-0 right-1 my-auto grid h-6 w-6 place-items-center text-text-secondary hover:text-text-primary disabled:pointer-events-none disabled:opacity-50"
        >
          <ChevronDown size={14} className={open ? "rotate-180" : undefined} />
        </button>
      </div>

      {open && !disabled && (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel ?? placeholder ?? emptyHint}
          className="absolute z-20 mt-1.5 max-h-52 w-full overflow-y-auto rounded-[12px] border border-border bg-surface-overlay p-1.5 shadow-elevated"
        >
          {filtered.length === 0 ? (
            <div className="px-3 py-2 text-xs text-text-secondary">{emptyHint}</div>
          ) : (
            filtered.map((o, i) => (
              <div
                key={o}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o === value}
                title={o}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setCursor(i)}
                onClick={() => commit(o)}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2 py-1.5 text-left font-mono text-xs text-text-primary ${
                  i === cursor ? "bg-surface-hover" : ""
                }`}
              >
                <Check size={12} className={o === value ? "shrink-0 text-primary" : "invisible shrink-0"} />
                <span className="truncate">{o}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
