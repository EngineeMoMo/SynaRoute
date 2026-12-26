import { Copy, Download, Ellipsis, Settings2, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { PopoverPanel, usePopover } from "@/components/ui/Popover";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";

interface AppRowMenuProps {
  appName: string;
  hasWindowCommand: boolean;
  hasManage: boolean;
  canUninstall: boolean;
  uninstallDisabled?: boolean;
  /** 只装了桌面版时才传：这一行已经没有「安装」按钮了。 */
  onInstallCommandLine?: () => void;
  onShowWindowCommand: () => void;
  onManage: () => void;
  onUninstall: () => void;
}

const ITEM =
  "flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-surface-hover focus:bg-surface-hover focus:outline-none disabled:pointer-events-none disabled:opacity-50";

/** 已安装行的次要操作收进「更多」菜单 —— 升级 / 打开终端留在行内，窗口命令、管理、卸载不再把一行撑爆。 */
export function AppRowMenu({
  appName,
  hasWindowCommand,
  hasManage,
  canUninstall,
  uninstallDisabled = false,
  onInstallCommandLine,
  onShowWindowCommand,
  onManage,
  onUninstall,
}: AppRowMenuProps) {
  const t = useT();
  const menuLabel = t("apps.moreActionsFor", { name: appName });
  const menu = usePopover();

  if (!hasWindowCommand && !hasManage && !canUninstall && !onInstallCommandLine) return null;

  const pick = (action: () => void) => {
    menu.close();
    action();
  };

  return (
    <div className="relative">
      <IconButton
        ref={menu.trigger}
        variant="ghost"
        label={menuLabel}
        title={menuLabel}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        onClick={menu.toggle}
        icon={<Ellipsis size={16} aria-hidden="true" />}
      />
      {menu.open && (
        <PopoverPanel popover={menu} role="menu" label={menuLabel} className="right-0 min-w-40">
          {hasWindowCommand && (
            <button type="button" role="menuitem" className={ITEM} onClick={() => pick(onShowWindowCommand)}>
              <Copy size={14} aria-hidden />{t("apps.windowCommand")}
            </button>
          )}
          {hasManage && (
            <button type="button" role="menuitem" className={ITEM} onClick={() => pick(onManage)}>
              <Settings2 size={14} aria-hidden />{t("apps.manage")}
            </button>
          )}
          {onInstallCommandLine && (
            <button type="button" role="menuitem" className={ITEM} onClick={() => pick(onInstallCommandLine)}>
              <Download size={14} aria-hidden />{t("apps.installCommandLine")}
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
              <Trash2 size={14} aria-hidden />{t("apps.uninstall")}
            </button>
          )}
        </PopoverPanel>
      )}
    </div>
  );
}
