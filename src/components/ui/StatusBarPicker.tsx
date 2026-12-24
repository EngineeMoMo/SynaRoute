import { ChevronDown } from "lucide-react";
import { PopoverPanel, usePopover } from "@/components/ui/Popover";
import { Tooltip } from "@/components/ui/Tooltip";

export interface StatusBarPickerOption {
  /** 提交给回调的值 */
  value: string;
  /** 显示文本 */
  label: string;
  /** 可选的第二行说明（如 Key 的健康状态） */
  hint?: string;
}

/**
 * 页头那排事实里能改的一项（UX#6 / UX#8）：上面小字写是什么，下面是现在的值，点开就能换。
 *
 * **为什么不复用 `ui/Combobox`**：那个组件是「文本输入 + 子串过滤 + allowCustom」，值即文本。
 * 主 Key 需要 `id → 显示名` 的映射，而 Key 名**允许重名**（KeyEditor 不校验唯一性），
 * 用字符串匹配会选中另一条 Key。且状态条空间很窄，不需要输入过滤。
 * 三个下拉共用本组件是为了视觉统一 —— 它们并排出现，样式一旦不一致会很显眼。
 *
 * 展开后的键盘与点外部关闭规则在 `PopoverPanel`。
 */
export function StatusBarPicker({
  label,
  value,
  options,
  onChange,
  emptyHint,
  title,
  disabled,
  placeholder,
}: {
  /** 下拉左侧的固定标签（如「主 Key」） */
  label: string;
  value: string;
  options: StatusBarPickerOption[];
  onChange: (v: string) => void;
  /** 选项为空时显示的话 */
  emptyHint: string;
  /**
   * 悬停提示，用来承载「切换即时生效」这类说明——状态条上没空间常驻显示。
   *
   * 走自研 `Tooltip` 而非原生 `title`：这里承载的是**长说明**（如推理强度那段两行文字），
   * 原生 title 有约 1s 延迟、无换行控制、字号由系统定，长文本会渲染成一坨看不下去，
   * 且 WebView2 里表现不一致。Tooltip 组件当初就是为替掉这些位置才建的。
   */
  title?: string;
  disabled?: boolean;
  /** value 为空时显示的文字，可以比菜单里那一项短 */
  placeholder?: string;
}) {
  const menu = usePopover();

  const current = options.find((o) => o.value === value);
  // 找不到当前值时**照常显示原始字符串**而不是回退成占位符：
  // 那种情况多半是「配置里存着一个已失效的名字」，显示出来用户才知道要重选，
  // 静默显示成「自动」会让他以为自己没配过。
  const display = value ? current?.label ?? value : placeholder ?? current?.label ?? "—";

  const pick = (v: string) => {
    menu.close();
    if (v !== value) onChange(v);
  };

  return (
    <div className="sr-fact relative">
      {/* 菜单展开时禁掉提示：否则提示框会浮在自己刚打开的选项列表上方挡住第一项。
          `content` 为空时 Tooltip 自身也不显示（见其 show()），故无 title 的调用方无副作用。 */}
      <Tooltip content={title} side="bottom" disabled={menu.open}>
        <button
          ref={menu.trigger}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={menu.open}
          onClick={menu.toggle}
          className="group/pick -mx-2 min-w-0 max-w-[240px] rounded-control px-2 text-left transition-colors duration-150 hover:bg-text-primary/[0.06] aria-expanded:bg-text-primary/[0.06] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="sr-fact__label block">{label}</span>
          <span className="sr-fact__value">
            <span className="truncate">{display}</span>
            <ChevronDown size={14} className="shrink-0 text-text-secondary" aria-hidden />
          </span>
        </button>
      </Tooltip>

      {menu.open && (
        <PopoverPanel popover={menu} role="listbox" label={label} className="left-0 max-h-72 min-w-[220px] overflow-auto">
          {options.length === 0 && (
            <div className="px-3 py-1.5 text-xs text-text-secondary">{emptyHint}</div>
          )}
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              onClick={() => pick(o.value)}
              title={o.hint ? `${o.label}\n${o.hint}` : o.label}
              className={`block w-full px-2.5 py-1.5 text-left text-xs hover:bg-surface-hover focus:bg-surface-hover focus:outline-none ${
                o.value === value ? "font-medium text-primary" : "text-text-primary"
              }`}
            >
              <div className="truncate">{o.label}</div>
              {o.hint && <div className="truncate font-normal text-text-secondary">{o.hint}</div>}
            </button>
          ))}
        </PopoverPanel>
      )}
    </div>
  );
}
