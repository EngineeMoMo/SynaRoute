import { useEffect, useRef, useState } from "react";
import { Copy, Ellipsis, Settings2, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";

interface AppRowMenuProps {
  appName: string;
  hasWindowCommand: boolean;
  hasManage: boolean;
  canUninstall: boolean;
  uninstallDisabled?: boolean;
  onShowWindowCommand: () => void;
  onManage: () => void;
  onUninstall: () => void;
}

const ITEM =
  "flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary focus-visible:bg-surface-hover focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50";

/** 已安装行的次要操作收进「更多」菜单 —— 升级 / 打开终端留在行内，窗口命令、管理、卸载不再把一行撑爆。 */
export function AppRowMenu({
  appName,
  hasWindowCommand,
  hasManage,
  canUninstall,
  uninstallDisabled = false,
  onShowWindowCommand,
  onManage,
  onUninstall,
}: AppRowMenuProps) {
  const t = useT();
  const menuLabel = t("apps.moreActionsFor", { name: appName });
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    menuRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!hasWindowCommand && !hasManage && !canUninstall) return null;

  const pick = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <div className="relative">
      <IconButton
        variant="ghost"
        className="h-8 w-8"
        label={menuLabel}
        title={menuLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        icon={<Ellipsis size={16} aria-hidden="true" />}
      />
      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            aria-hidden="true"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setOpen(false);
            }}
          />
          <div
            ref={menuRef}
            role="menu"
            aria-label={t("apps.moreActions")}
            tabIndex={-1}
            className="absolute right-0 top-full z-50 mt-1 min-w-36 rounded-control border border-border bg-surface-overlay py-1 shadow-elevated focus:outline-none"
          >
            {hasWindowCommand && (
              <button type="button" role="menuitem" className={ITEM} onClick={() => pick(onShowWindowCommand)}>
                <Copy size={14} aria-hidden="true" />
                {t("apps.windowCommand")}
              </button>
            )}
            {hasManage && (
              <button type="button" role="menuitem" className={ITEM} onClick={() => pick(onManage)}>
                <Settings2 size={14} aria-hidden="true" />
                {t("apps.manage")}
              </button>
            )}
            {(hasWindowCommand || hasManage) && canUninstall && (
              <div className="my-1 h-px bg-border" aria-hidden="true" />
            )}
            {canUninstall && (
              <button
                type="button"
                role="menuitem"
                className={cn(ITEM, "text-danger hover:text-danger")}
                disabled={uninstallDisabled}
                onClick={() => pick(onUninstall)}
              >
                <Trash2 size={14} aria-hidden="true" />
                {t("apps.uninstall")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
