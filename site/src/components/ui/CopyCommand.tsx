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
    <div className="flex items-center rounded-card bg-fill">
      <code ref={code} className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap px-4 py-3.5 font-mono text-[0.875rem] text-text-primary">
        {command}
      </code>
      <button
        type="button"
        onClick={copy}
        className="mr-1.5 h-9 min-w-[4.5rem] shrink-0 rounded-[9px] bg-surface px-3 text-sm font-semibold text-text-primary shadow-control transition-colors hover:text-primary"
      >
        <span aria-live="polite">{copied ? t("common.copied") : t("common.copy")}</span>
      </button>
    </div>
  );
}
