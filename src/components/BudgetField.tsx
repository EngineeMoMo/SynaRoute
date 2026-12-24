// 花费预算。和 CostMultiplierField 同一个形状：一个输入框，下面一行说明或错误。

import { Field } from "@/components/ui/Field";
import { isValidBudget } from "@/lib/budget";

export function BudgetField({
  value,
  onChange,
  t,
}: {
  value: string;
  onChange: (v: string) => void;
  t: (k: string, p?: Record<string, string>) => string;
}) {
  const ok = isValidBudget(value);
  return (
    <Field
      label={t("budget.label")}
      // 后端对无效预算静默视同「未设」，所以这里必须说出来：否则用户填了 0/负数/文字
      // 以为设了上限，用量页却从不标红，而那正是他配这个字段要的东西。
      hint={ok ? t("budget.hint") : <span className="text-danger">{t("budget.invalid")}</span>}
    >
      <input
        className="sr-control h-9 w-full px-3 text-sm tabular-nums placeholder:text-text-muted"
        aria-invalid={!ok}
        value={value}
        placeholder="50"
        inputMode="decimal"
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
