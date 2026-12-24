import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { useT } from "@/lib/useT";
import type { ToolConfigPreview as Preview } from "@/types";
import { Button, IconButton } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader, dialogTitle } from "@/components/ui/DialogFrame";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Copy, RefreshCw, X } from "lucide-react";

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

  return createPortal(
    <DialogFrame size="xl" ariaLabelledBy="tool-config-preview-title" onClose={onClose}>
      <DialogHeader>
        <h2 id="tool-config-preview-title" className={`${dialogTitle} min-w-0 flex-1`}>{t("toolConfig.title")}</h2>
        <IconButton variant="ghost" label={t("common.refresh")} onClick={() => void load()} disabled={loading} icon={<RefreshCw size={14} className={loading ? "animate-spin motion-reduce:animate-none" : ""} />} />
        <IconButton variant="ghost" label={t("common.close")} onClick={onClose} icon={<X size={16} />} />
      </DialogHeader>

      <DialogBody className="space-y-4 text-xs">
        {err && <p role="alert" className="text-danger">{err}</p>}
        {loading && !data && <p role="status" className="text-text-secondary">{t("common.loading")}</p>}
        {data && (
          <>
            <p className="max-w-[46rem] leading-relaxed text-text-secondary">{data.summary}</p>
            {data.takeoverWarning && (
              <InlineAlert tone="warning">{data.takeoverWarning}</InlineAlert>
            )}
            {data.files.map((f) => (
              <section key={f.path} aria-label={f.path}>
                <div className="flex min-h-8 items-center gap-4">
                  <h3 className="min-w-0 flex-1 truncate font-mono" title={f.path}>{f.path}</h3>
                  <span className="shrink-0 text-text-secondary">{f.format}</span>
                  <Badge variant={f.exists ? "neutral" : "warning"} className="shrink-0">{f.exists ? t("toolConfig.exists") : t("toolConfig.missing")}</Badge>
                  {f.exists && f.content && (
                    <IconButton
                      variant="ghost"
                      label={t("toolConfig.copy")}
                      onClick={() => void navigator.clipboard?.writeText(f.content ?? "")}
                      icon={<Copy size={13} />}
                    />
                  )}
                </div>
                {f.exists
                  ? <pre className="sr-code max-h-64 overflow-auto font-mono leading-relaxed">{f.content || t("toolConfig.empty")}</pre>
                  : <p className="text-text-secondary">{t("toolConfig.fileMissingHint")}</p>}
              </section>
            ))}
          </>
        )}
      </DialogBody>

      <DialogFooter>
        <Button size="sm" variant="outline" onClick={onClose}>
          {t("common.close")}
        </Button>
      </DialogFooter>
    </DialogFrame>,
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
        {t("toolConfig.button")}
      </Button>
      {open && <ToolConfigPreviewPanel onClose={() => setOpen(false)} />}
    </>
  );
}
