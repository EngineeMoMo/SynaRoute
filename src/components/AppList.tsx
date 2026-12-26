import { Loader2, ArrowUpCircle, Download, SquareTerminal } from "lucide-react";
import { AppIcon } from "@/components/AppIcon";
import { AppInstallationPicker } from "@/components/AppInstallationPicker";
import { AppRowMenu } from "@/components/AppRowMenu";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Section } from "@/components/ui/Section";
import { Switch } from "@/components/ui/Switch";
import { installationVersion, isBroken, isDesktopCopy, isDesktopManaged, lacksCommandLine, resolveSelectedInstallation, updateForInstallation, type AppUpdateInfo, type ManagedApp } from "@/lib/apps";
import { useT } from "@/lib/useT";
import type { CategoryType } from "@/types";

function AppRow({
  app,
  selectedPath,
  opening,
  updating,
  checkingUpdates,
  update,
  sidebarVisible,
  sidebarLocked,
  onInstall,
  onOpenCategory,
  onOpenWindow,
  onShowWindowCommand,
  onUpdate,
  onUninstall,
  onSelectInstallation,
  onToggleSidebar,
}: {
  app: ManagedApp;
  selectedPath: string | null;
  opening: boolean;
  updating: boolean;
  checkingUpdates: boolean;
  update: AppUpdateInfo | undefined;
  sidebarVisible: boolean;
  sidebarLocked: boolean;
  onInstall: (app: ManagedApp) => void;
  onOpenCategory: (category: CategoryType) => void;
  onOpenWindow: (app: ManagedApp, path: string | null) => void;
  onShowWindowCommand: (app: ManagedApp, path: string | null) => void;
  onUpdate: (app: ManagedApp, path: string | null) => void;
  onUninstall: (app: ManagedApp, path: string | null) => void;
  onSelectInstallation: (app: ManagedApp, path: string) => void;
  onToggleSidebar: (app: ManagedApp, visible: boolean) => void;
}) {
  const t = useT();
  const category = app.category;
  const desktopManaged = isDesktopManaged(app, selectedPath);
  const desktopCopy = isDesktopCopy(app, selectedPath);
  const version = update?.localVersion ?? installationVersion(app, selectedPath);
  const canUpdate = update?.updateAvailable === true;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3.5">
        <span className="sr-app-tile h-12 w-12"><AppIcon app={app.id} size={30} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <h3 className="truncate text-[15px] font-semibold leading-6" title={app.name}>{app.name}</h3>
            {category && <Badge>{t("apps.routable")}</Badge>}
          </div>
          <p className="flex min-w-0 gap-x-3 text-xs text-text-secondary">
            <span className="shrink-0 tabular-nums">{app.installed ? (version ?? t("apps.versionUnknown")) : t("apps.notInstalled")}</span>
            {canUpdate && <span className="shrink-0 font-medium text-primary">{t("apps.newVersion", { version: update?.latestVersion ?? "" })}</span>}
            {app.installed && selectedPath && <span className="truncate" title={selectedPath}>{selectedPath}</span>}
          </p>
          {app.installed && app.installations.length > 1 && (
            <div className="mt-1 space-y-1">
              <p className="text-xs leading-4 text-warning">
                {t("apps.multipleInstalls", { count: app.installations.length })}
              </p>
              <AppInstallationPicker
                app={app}
                value={selectedPath}
                disabled={opening || updating || checkingUpdates}
                onChange={(path) => onSelectInstallation(app, path)}
              />
            </div>
          )}
          {desktopManaged && (
            <p className="mt-1 text-xs leading-4 text-text-secondary">
              {t("apps.desktopManaged", { name: app.name })}
            </p>
          )}
          {app.kind === "cli" && desktopCopy && (
            <p className="mt-1 text-xs leading-4 text-text-secondary">{t("apps.desktopCopy")}</p>
          )}
          {isBroken(app, selectedPath, update) && (
            <p className="mt-1 text-xs leading-4 text-warning">{t("apps.brokenCopy")}</p>
          )}
          {update?.error && (
            <p className="mt-1 truncate text-xs text-danger" title={update.error}>
              {update.error}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center justify-end gap-1.5">
        {canUpdate && (
          <Button size="sm" onClick={() => onUpdate(app, selectedPath)} disabled={updating}>
            {updating ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowUpCircle size={14} aria-hidden />}
            {updating ? t("apps.updating") : t("apps.update")}
          </Button>
        )}
        {app.installed && app.windowCommand && (
          <Button size="sm" variant="outline" onClick={() => onOpenWindow(app, selectedPath)} disabled={opening}>
            {opening ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <SquareTerminal size={14} aria-hidden />}
            {desktopCopy ? t("apps.openApp") : t("apps.openTerminal")}
          </Button>
        )}
        {app.installed ? (
          <AppRowMenu
            appName={app.name}
            hasWindowCommand={app.windowCommand != null}
            hasManage={category != null}
            canUninstall={!desktopCopy && !desktopManaged}
            uninstallDisabled={updating}
            onInstallCommandLine={lacksCommandLine(app) ? () => onInstall(app) : undefined}
            onShowWindowCommand={() => onShowWindowCommand(app, selectedPath)}
            onManage={() => {
              if (category) onOpenCategory(category);
            }}
            onUninstall={() => onUninstall(app, selectedPath)}
          />
        ) : (
          <Button size="sm" variant="outline" onClick={() => onInstall(app)}>
            <Download size={14} aria-hidden />{t("apps.install")}
          </Button>
        )}
        {/* 这一列是什么写在列表上面一次，不在每一行重复。没有开关的行也留出这一列，按钮才对得齐。 */}
        <span className="flex w-16 justify-end" title={category ? t(sidebarLocked ? "apps.keepOneSidebar" : "apps.showInSidebar", { name: app.name }) : undefined}>
          {category && (
            <Switch
              checked={sidebarVisible}
              disabled={sidebarLocked}
              onCheckedChange={(checked) => onToggleSidebar(app, checked)}
              aria-label={t("apps.showInSidebar", { name: app.name })}
            />
          )}
        </span>
      </div>
    </div>
  );
}

export function AppSection({
  title,
  apps,
  selectedInstallations,
  openingId,
  updatingId,
  checkingUpdates,
  updates,
  hiddenSidebarApps,
  sidebarCount,
  onInstall,
  onOpenCategory,
  onOpenWindow,
  onShowWindowCommand,
  onUpdate,
  onUninstall,
  onSelectInstallation,
  onToggleSidebar,
}: {
  title: string;
  apps: ManagedApp[];
  selectedInstallations: Partial<Record<string, string>>;
  openingId: string | null;
  updatingId: string | null;
  checkingUpdates: boolean;
  updates: Record<string, AppUpdateInfo>;
  hiddenSidebarApps: string[];
  sidebarCount: number;
  onInstall: (app: ManagedApp) => void;
  onOpenCategory: (category: CategoryType) => void;
  onOpenWindow: (app: ManagedApp, path: string | null) => void;
  onShowWindowCommand: (app: ManagedApp, path: string | null) => void;
  onUpdate: (app: ManagedApp, path: string | null) => void;
  onUninstall: (app: ManagedApp, path: string | null) => void;
  onSelectInstallation: (app: ManagedApp, path: string) => void;
  onToggleSidebar: (app: ManagedApp, visible: boolean) => void;
}) {
  const t = useT();
  if (apps.length === 0) return null;
  return (
    <Section
      title={title}
      className="py-1"
      actions={apps.some((app) => app.category) && <span className="pr-4 text-xs text-text-secondary">{t("apps.sidebar")}</span>}
    >
      <div className="sr-rows">
        {apps.map((app) => {
          const selectedPath = resolveSelectedInstallation(app, selectedInstallations[app.id]);
          return (
            <AppRow
              key={app.id}
              app={app}
              selectedPath={selectedPath}
              opening={openingId === app.id}
              updating={updatingId === app.id}
              checkingUpdates={checkingUpdates}
              update={updateForInstallation(app, selectedPath, updates[app.id])}
              sidebarVisible={!hiddenSidebarApps.includes(app.id)}
              sidebarLocked={sidebarCount <= 1 && !hiddenSidebarApps.includes(app.id)}
              onInstall={onInstall}
              onOpenCategory={onOpenCategory}
              onOpenWindow={onOpenWindow}
              onShowWindowCommand={onShowWindowCommand}
              onUpdate={onUpdate}
              onUninstall={onUninstall}
              onSelectInstallation={onSelectInstallation}
              onToggleSidebar={onToggleSidebar}
            />
          );
        })}
      </div>
    </Section>
  );
}
