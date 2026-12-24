import { useEffect, useRef, useState } from "react";
import { useT } from "@/hooks/useLang";

/** 一条可复制的命令。浏览器不给剪贴板权限时，选中文字让人自己按复制键。 */
export function CopyCommand({ command }: { command: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const code = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
    } catch {
      if (code.current) window.getSelection()?.selectAllChildren(code.current);
    }
  };

  return (
    <div className="flex items-stretch border-l-[6px] border-rail bg-surface">
      <code ref={code} className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap px-4 py-3 text-sm">
        {command}
      </code>
      <button type="button" onClick={copy} className="min-w-20 shrink-0 px-4 font-bold text-primary hover:underline">
        <span aria-live="polite">{copied ? t("common.copied") : t("common.copy")}</span>
      </button>
    </div>
  );
}
