import { useId, type ReactNode } from "react";

/** 传给控件的属性：名字来自左边的标题，说明来自标题下面那段话。 */
export interface SettingControlProps {
  id: string;
  "aria-describedby"?: string;
}

/**
 * 设置里的一行：左边标题和说明，右边一个控件。
 *
 * 标题是真正的 `<label>`，所以点标题能聚焦控件，读屏也能念出名字 ——
 * 之前这类行的标题和控件只是摆在一起，数字框和下拉框都没有名字。
 */
export function SettingRow({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: ReactNode;
  children: (control: SettingControlProps) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="text-text-primary">{title}</label>
        {desc && <p id={`${id}-desc`} className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{desc}</p>}
      </div>
      {children({ id, "aria-describedby": desc ? `${id}-desc` : undefined })}
    </div>
  );
}
