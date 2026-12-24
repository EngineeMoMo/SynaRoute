// 设置页的「一行一个开关」行。从 SettingsPage 抽出（那边冻结在棘轮上），
// 同时**断掉一个循环依赖**：LanSection 需要它，而 SettingsPage 又要导入 LanSection ——
// React 组件在模块循环里可能在求值时还是 undefined，属于会偶发、难查的那类故障。

import { useId } from "react";
import { Switch } from "@/components/ui/Switch";

export function ToggleRow({
  title,
  desc,
  cost,
  checked,
  onChange,
  disabled,
  badge,
}: {
  title: string;
  desc: string;
  /**
   * 开启这个开关要付出的代价（UX#15）。
   *
   * 与 `desc` 分开是因为两者用途不同：`desc` 讲「它是什么」，`cost` 讲「开了会怎样」。
   * **常驻显示**（不是只在开着时才显示）——关着的时候用户正是要靠这句判断该不该开；
   * 但**开着时转成 warning 色**，因为那时这句话的作用变成了「排障完记得关掉」。
   */
  cost?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  badge?: string;
}) {
  const id = useId();
  return (
    <div className={`flex items-start justify-between gap-4 ${disabled ? "opacity-60" : ""}`}>
      <div className="min-w-0">
        <div className="flex items-baseline gap-2.5">
          <span id={`${id}-title`}>{title}</span>
          {badge && <span className="text-xs text-text-secondary">{badge}</span>}
        </div>
        <div id={`${id}-desc`} className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{desc}</div>
        {cost && (
          <div
            id={`${id}-cost`}
            className={`mt-1 text-xs leading-relaxed ${checked ? "text-warning" : "text-text-secondary"}`}
          >
            {cost}
          </div>
        )}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc${cost ? ` ${id}-cost` : ""}`}
      />
    </div>
  );
}
