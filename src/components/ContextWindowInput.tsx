import { useEffect, useRef, useState } from "react";
import { type TokenUnit, amountForUnit, preferredUnit, tokensFromAmount } from "@/lib/tokenUnit";

/**
 * 上下文窗口输入：数值框 + 单位下拉，替代早期「一个框里既能填纯数字又能填 200k/1M」的设计
 * ——那种写法要求用户记住语法，改成显式选单位后，数值框永远只接受数字，心智负担更低。
 *
 * 两个草稿状态（数值、单位）分离而不合并成一个字符串再解析：单位切换不该触发数值校验，
 * 数值输入也不该受单位状态影响，各自独立才不会出现「切单位时把已输入的数值吃掉」之类耦合。
 */
export function ContextWindowInput({
  value,
  onChange,
  onValidityChange,
  title,
  unitTitle,
  placeholder,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  onValidityChange: (valid: boolean) => void;
  title: string;
  unitTitle: string;
  placeholder: string;
}) {
  const [amountDraft, setAmountDraft] = useState<string | null>(null);
  const [unit, setUnit] = useState<TokenUnit>(() => preferredUnit(value));
  const [bad, setBad] = useState(false);
  const nativeBadInput = useRef(false);

  // 卸载时上报「有效」，清掉可能残留的校验失败标记。
  //
  // 立这条时的场景是「最大输出输入框仅 Anthropic 协议渲染」——那个框已按用户要求移除，
  // 但这条清理**仍然必要且更通用**：任何条件渲染（模型行被删、列表被拉取结果替换）都会让
  // 一个处于非法态的输入框卸载，而标记留在父级 → Save 被一句指向屏幕上已不存在的控件的
  // 报错挡住，成了无法自助解除的死胡同。故保留。
  // 用 ref 持最新回调、空依赖：**不能**把 onValidityChange 放进依赖数组 —— 它每次渲染
  // 都是新闭包，会让 cleanup 每次渲染都跑一遍、把非法态标记误清，反而放行非法值。
  const onValidityChangeRef = useRef(onValidityChange);
  onValidityChangeRef.current = onValidityChange;
  useEffect(() => () => onValidityChangeRef.current(true), []);

  // 单位是用户的显式选择，父组件回写 value 时不能擅自改档：
  // 用户填 `1.5` 选 M 后，value=1_500_000；若重新按「能整除的最大单位」拆分，
  // 会跳成 `1500 k`，数值虽相同但用户刚选的 M 被吃掉。按当前 unit 反算即可保持 `1.5 M`。
  const externalAmount = amountForUnit(value, unit);
  const shownAmount = amountDraft ?? externalAmount;

  const commitAmount = (rawAmount: string, rawUnit: TokenUnit) => {
    const trimmed = rawAmount.trim();
    if (trimmed === "") {
      setBad(false);
      setAmountDraft(null);
      onValidityChange(true);
      onChange(undefined);
      return;
    }
    // 只接受正数；十进制精确换算后必须是整数 token，不做静默四舍五入。
    const tokens = tokensFromAmount(trimmed, rawUnit);
    if (tokens === null) {
      setBad(true);
      onValidityChange(false);
      return;
    }
    setBad(false);
    setAmountDraft(null);
    onValidityChange(true);
    onChange(tokens);
  };

  return (
    <div
      className="flex shrink-0 items-center gap-1"
      onBlur={(e) => {
        // 焦点仍在「数值 + 单位」组合内部时不提交：点击单位下拉会先触发 input blur，
        // 若此时按旧单位提交，再处理 select change，就会短暂写入错误值。
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        if (nativeBadInput.current) {
          setBad(true);
          onValidityChange(false);
          return;
        }
        commitAmount(amountDraft ?? externalAmount, unit);
      }}
    >
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        className="sr-control h-7 w-16 px-2 text-xs tabular-nums placeholder:text-text-muted"
        aria-invalid={bad}
        placeholder={placeholder}
        value={shownAmount}
        onChange={(e) => {
          // Chromium 对 `type=number` 的某些中间态（如单独一个 `-`）会给 value=""
          // 同时 validity.badInput=true。若只看 value，会把「输入未完成」误判成用户主动清空，
          // blur 后静默删掉原有 contextWindow。badInput 时保留上一个草稿并阻止 Save。
          if (e.currentTarget.validity.badInput) {
            nativeBadInput.current = true;
            setBad(true);
            onValidityChange(false);
            return;
          }
          nativeBadInput.current = false;
          const nextDraft = e.target.value;
          setAmountDraft(nextDraft);

          // 合法草稿立即同步父状态，Save 永远拿到最新值，不依赖 blur 与 click 的事件顺序。
          // 非法草稿保留在输入框中但不上报，且 validity=false 会阻止 Save。
          const trimmed = nextDraft.trim();
          const parsed = trimmed === "" ? undefined : tokensFromAmount(trimmed, unit);
          const valid = parsed !== null;
          onValidityChange(valid);
          if (valid) onChange(parsed);
          if (bad) setBad(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitAmount(amountDraft ?? externalAmount, unit);
          } else if (e.key === "Escape" && (amountDraft !== null || bad)) {
            // 有草稿时 Esc 只放弃草稿；没有草稿才轮到外层抽屉处理这次 Esc。
            e.preventDefault();
            nativeBadInput.current = false;
            setAmountDraft(null); // 放弃本次编辑，回到外部值
            setBad(false);
            onValidityChange(true);
          }
        }}
        title={title}
      />
      <select
        className="sr-control h-7 px-1 text-xs"
        value={unit}
        onChange={(e) => {
          if (nativeBadInput.current) {
            setBad(true);
            onValidityChange(false);
            return;
          }
          const nextUnit = e.target.value as TokenUnit;
          // 数值 + 单位共同构成真实 token 数：输入 1 后选 M，就是 1,000,000；
          // 输入 200 后选 K，就是 200,000。单位选择不是纯显示格式切换。
          const amountNow = amountDraft ?? externalAmount;
          setUnit(nextUnit);
          if (amountNow.trim() !== "") {
            commitAmount(amountNow, nextUnit);
          }
        }}
        title={unitTitle}
      >
        <option value="token">tok</option>
        <option value="K">K</option>
        <option value="M">M</option>
      </select>
    </div>
  );
}
