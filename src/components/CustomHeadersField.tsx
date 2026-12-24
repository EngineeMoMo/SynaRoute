// 「自定义请求头」输入框（B1，docs/14 §21.1）。
//
// 判据复用 `checkCustomHeaders`（与 Rust `custom_headers` 由
// `tests/reservedHeadersParity.test.ts` 跨语言对账）—— 界面即时提示的与保存时真正拦下的
// 必须是同一批头名字，两边各自 filter 是这类功能最典型的漂移源。

import { Field } from "@/components/ui/Field";
import { checkCustomHeaders } from "@/lib/reservedHeaders";

export function CustomHeadersField({
  value,
  onChange,
  t,
}: {
  value: string;
  onChange: (v: string) => void;
  t: (k: string, p?: Record<string, string>) => string;
}) {
  const check = checkCustomHeaders(value);
  // 必须**说出原因**：后端保存时会拒，若这里只把边框变红，用户不知道该改什么，
  // 只能反复试。保留字段那条要指名是哪几个。
  const problem =
    check.kind === "invalid"
      ? t("customHeaders.invalid", { err: check.reason })
      : check.kind === "reserved"
        ? t("customHeaders.reserved", { names: check.names.join(t("common.listSep")) })
        : null;

  return (
    <Field
      label={t("customHeaders.label")}
      hint={problem ? <span className="text-danger">{problem}</span> : t("customHeaders.desc")}
    >
      <textarea
        rows={3}
        spellCheck={false}
        className="sr-control w-full px-3 py-2 font-mono text-xs leading-relaxed placeholder:text-text-muted"
        aria-invalid={problem !== null}
        value={value}
        placeholder={t("customHeaders.placeholder")}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
