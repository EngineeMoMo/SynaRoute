import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { Combobox } from "@/components/ui/Combobox";

/**
 * 表单里的一行：标签 + 控件。
 *
 * 子元素里只有一个输入框 / 下拉框时（旁边可以有说明文字），自动用 `<label htmlFor>` 关联上 ——
 * 点标签能聚焦，读屏也能念出名字。是一组控件时改成带名字的分组，各控件自己再给名字。
 */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  /** 常驻在控件下方的一行说明。 */
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const control = soleControl(children);
  const controlId = control?.props.id ?? id;
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div
      className={className}
      role={control ? undefined : "group"}
      aria-labelledby={control ? undefined : `${id}-label`}
    >
      <label
        id={`${id}-label`}
        htmlFor={control ? controlId : undefined}
        className="mb-1 block text-xs text-text-secondary"
      >
        {label}
      </label>
      {control ? Children.map(children, (child) => (child === control ? cloneElement(control, { id: controlId, "aria-describedby": hintId }) : child)) : children}
      {hint && <p id={hintId} className="mt-1 text-xs leading-relaxed text-text-secondary">{hint}</p>}
    </div>
  );
}

type Control = ReactElement<{ id?: string; "aria-describedby"?: string }>;

/** 直接子元素里唯一的输入控件；没有或不止一个时返回 null。 */
function soleControl(children: ReactNode): Control | null {
  const controls: Control[] = [];
  Children.forEach(children, (child) => {
    if (isControl(child)) controls.push(child);
  });
  return controls.length === 1 ? controls[0] : null;
}

function isControl(node: ReactNode): node is Control {
  if (!isValidElement(node)) return false;
  return node.type === Combobox || node.type === "input" || node.type === "select" || node.type === "textarea";
}
