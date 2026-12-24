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
        className={`pointer-events-auto flex items-start gap-3 px-4 py-3 text-sm shadow-elevated ${
          isError ? "bg-danger text-danger-foreground" : "bg-text-primary text-background"
        }`}
        role={isError ? "alert" : "status"}
      >
        <Icon size={18} className="mt-0.5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 break-words leading-relaxed">{toast.msg}</span>
        <button
          type="button"
          onClick={clearToast}
          className="-mr-1 grid h-6 w-6 shrink-0 place-items-center opacity-80 hover:opacity-100 focus-visible:outline-current"
          aria-label={t("common.close")}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}
