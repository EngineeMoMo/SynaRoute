import { useEffect } from "react";
import { useStore } from "@/store";
import { useT } from "@/lib/useT";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";

/**
 * 全局轻提示：渲染 store.toast。
 * 落盘失败等错误必须可见（禁止静默吞掉），错误提示不自动消失需手动关闭；
 * 成功提示 3s 后自动消失。
 */
export function Toast() {
  const toast = useStore((s) => s.toast);
  const clearToast = useStore((s) => s.clearToast);
  const t = useT();

  useEffect(() => {
    if (toast?.kind === "success") {
      const id = setTimeout(clearToast, 3000);
      return () => clearTimeout(id);
    }
  }, [toast, clearToast]);

  if (!toast) return null;

  const isError = toast.kind === "error";
  const Icon = isError ? AlertTriangle : CheckCircle2;

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[100] w-[min(460px,calc(100vw-2rem))] -translate-x-1/2">
      <div
        className="animate-in fade-in-0 slide-in-from-bottom-4 pointer-events-auto flex items-start gap-3 rounded-[16px] bg-surface-overlay py-2.5 pl-3 pr-2.5 text-sm shadow-elevated ring-1 ring-text-primary/[0.07]"
        role={isError ? "alert" : "status"}
      >
        <span className={`sr-dot-icon mt-0.5 ${isError ? "bg-danger" : "bg-success"}`}>
          <Icon size={14} strokeWidth={2.4} aria-hidden />
        </span>
        <span className="min-w-0 flex-1 break-words py-1 leading-snug">{toast.msg}</span>
        <button
          type="button"
          onClick={clearToast}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-text-secondary hover:bg-surface-hover hover:text-text-primary"
          aria-label={t("common.close")}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}
