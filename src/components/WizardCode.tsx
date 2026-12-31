import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useT } from "@/lib/useT";

export function WizardCode({ text }: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    }, () => setCopied(false));
  };
  return (
    <div className="relative">
      <pre className="sr-code overflow-x-auto whitespace-pre-wrap break-all pr-10 font-mono text-xs leading-relaxed text-text-primary">
        {text}
      </pre>
      <button
        onClick={copy}
        className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-[7px] text-text-secondary hover:bg-surface-hover hover:text-text-primary"
        title={t("common.copy")}
        aria-label={t("common.copy")}
      >
        {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      </button>
    </div>
  );
}
