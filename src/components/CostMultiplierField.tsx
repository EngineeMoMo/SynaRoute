// 计费倍率。和 BudgetField 同一个形状：一个输入框，下面一行说明或错误。

import { Field } from "@/components/ui/Field";
import { MAX_COST_MULTIPLIER, isValidCostMultiplier } from "@/lib/costMultiplier";

export function CostMultiplierField({
  value,
  onChange,
  t,
}: {
  value: string;
  onChange: (v: string) => void;
  t: (k: string, p?: Record<string, string>) => string;
}) {
  const ok = isValidCostMultiplier(value);
  return (
    <Field
      label={t("balance.multiplier")}
      // 后端对非法值静默退回 1.0（不让笔误把金额算成 0），所以这里必须说出来：
      // 否则用户填了「三折」「30%」以为生效了，用量页却按原价算，金额差 3 倍而无人告知。
      hint={
        ok ? (
          t("balance.multiplierHint")
        ) : (
          <span className="text-danger">{t("balance.multiplierInvalid", { max: String(MAX_COST_MULTIPLIER) })}</span>
        )
      }
    >
      <input
        className="sr-control h-9 w-full px-3 text-sm tabular-nums placeholder:text-text-muted"
        aria-invalid={!ok}
        value={value}
        placeholder="1.0"
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
