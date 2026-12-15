import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { useT } from "@/lib/useT";
import type { ToolConfigPreview as Preview } from "@/types";
import { Button, IconButton } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { FileCode2, RefreshCw, X, Copy, FolderOpen } from "lucide-react";

/**
 * 目标工具配置只读预览。
 * 三端严格分离：Claude CLI = settings.json；Codex = config.toml+auth.json；桌面 = claude_desktop_config。
 * 不做自由编辑（阶段 4 未做）；token 已在后端脱敏。
 */
function ToolConfigPreviewPanel({ onClose }: { onClose: () => void }) {
  const activeCategory = useStore((s) => s.activeCategory);
  const t = useT();
  const [data, setData] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    setErr(null);
    try {
      const p = await api.getToolConfigPreview(activeCategory);
      if (request === sequence.current) setData(p);
    } catch (e) {
      if (request !== sequence.current) return;
      setErr(e instanceof Error ? e.message : String(e));
      setData(null);
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [activeCategory]);

  useEffect(() => {
    void load();
    return () => { sequence.current++; };
  }, [load]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      className="sr-overlay fixed inset-0 z-50 overflow-y-auto p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex min-h-full items-center justify-center">
        <div
          className="sr-dialog flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tool-config-preview-title"
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-border/80 px-4 py-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-control bg-route/12 text-route"><FileCode2 size={15} /></span>
            <h2 id="tool-config-preview-title" className="flex-1 text-sm font-semibold text-text-primary">{t("toolConfig.title")}</h2>
            <Button size="sm" variant="ghost" onClick={() => void load()} disabled={loading} title={t("common.refresh")}>
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </Button>
            <IconButton variant="ghost" label={t("common.close")} onClick={onClose} className="h-8 w-8" icon={<X size={16} />} />
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {err && <p className="text-xs text-danger">{err}</p>}
            {loading && !data && <p className="text-xs text-text-muted">{t("common.loading")}</p>}
            {data && (
              <>
                <p className="text-xs leading-relaxed text-text-secondary">{data.summary}</p>
                {data.takeoverWarning && (
                  <InlineAlert tone="warning">{data.takeoverWarning}</InlineAlert>
                )}
                {data.files.map((f) => (
                  <div key={f.path} className="rounded-control border border-border bg-surface-elevated">
                    <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                      <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-text-secondary" title={f.path}>
                        {f.path}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                          f.exists ? "bg-success/12 text-success" : "bg-warning/12 text-warning"
                        }`}
                      >
                        {f.exists ? t("toolConfig.exists") : t("toolConfig.missing")}
                      </span>
                      <span className="shrink-0 rounded bg-surface-hover px-1.5 py-0.5 text-[10px] text-text-muted">
                        {f.format}
                      </span>
                      {f.exists && f.content && (
                        <IconButton
                          variant="ghost"
                          label={t("toolConfig.copy")}
                          className="h-7 w-7"
                          onClick={() => void navigator.clipboard?.writeText(f.content ?? "")}
                          icon={<Copy size={12} />}
                        />
                      )}
                    </div>
                    <pre className="max-h-64 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-text-primary">
                      {f.exists ? f.content || t("toolConfig.empty") : t("toolConfig.fileMissingHint")}
                    </pre>
                  </div>
                ))}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/80 px-4 py-3">
            <Button size="sm" variant="outline" onClick={onClose}>
              {t("common.close")}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** 代理条上的「查看工具配置」入口 */
export function ToolConfigPreviewButton() {
  const [open, setOpen] = useState(false);
  const t = useT();
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} title={t("toolConfig.title")}>
        <FolderOpen size={14} /> {t("toolConfig.button")}
      </Button>
      {open && <ToolConfigPreviewPanel onClose={() => setOpen(false)} />}
    </>
  );
}
