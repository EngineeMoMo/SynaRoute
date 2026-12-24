import { Loader2 } from "lucide-react";
import { AppIcon } from "@/components/AppIcon";
import { AppInstallationPicker } from "@/components/AppInstallationPicker";
import { AppRowMenu } from "@/components/AppRowMenu";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Section } from "@/components/ui/Section";
import { Switch } from "@/components/ui/Switch";
import { isDesktopManaged, resolveSelectedInstallation, updateForInstallation, type AppUpdateInfo, type ManagedApp } from "@/lib/apps";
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
  const version = update?.localVersion ?? (selectedPath === app.path ? app.version : null);
  const canUpdate = update?.updateAvailable === true;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
      <div className="flex min-w-0 items-center gap-3">
        <AppIcon app={app.id} size={24} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-3">
            <h3 className="truncate font-bold" title={app.name}>{app.name}</h3>
            {category && (
              <Badge className="hidden shrink-0 sm:inline-flex">
                {t("apps.routable")}
              </Badge>
            )}
          </div>
          {app.installed && selectedPath && (
            <p className="truncate font-mono text-xs text-text-secondary" title={selectedPath}>
              {selectedPath}
            </p>
          )}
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
          {update?.error && (
            <p className="mt-1 truncate text-xs text-danger" title={update.error}>
              {update.error}
            </p>
          )}
        </div>
      </div>
      <div className="hidden text-right text-xs tabular-nums text-text-secondary sm:block">
        {app.installed ? (version ?? t("apps.versionUnknown")) : t("apps.notInstalled")}
        {canUpdate && (
          <div className="text-xs text-primary">
            {t("apps.newVersion", { version: update?.latestVersion ?? "" })}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {canUpdate && (
          <Button size="sm" onClick={() => onUpdate(app, selectedPath)} disabled={updating}>
            {updating && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {updating ? t("apps.updating") : t("apps.update")}
          </Button>
        )}
        {app.installed && app.windowCommand && (
          <Button size="sm" variant="outline" onClick={() => onOpenWindow(app, selectedPath)} disabled={opening}>
            {opening && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {app.kind === "desktop" ? t("apps.openApp") : t("apps.openTerminal")}
          </Button>
        )}
        {app.installed ? (
          <AppRowMenu
            appName={app.name}
            hasWindowCommand={app.windowCommand != null}
            hasManage={category != null}
            canUninstall={app.kind === "cli" && !desktopManaged}
            uninstallDisabled={updating}
            onShowWindowCommand={() => onShowWindowCommand(app, selectedPath)}
            onManage={() => {
              if (category) onOpenCategory(category);
            }}
            onUninstall={() => onUninstall(app, selectedPath)}
          />
        ) : (
          <Button size="sm" variant="outline" onClick={() => onInstall(app)}>
            {t("apps.install")}
          </Button>
        )}
        {category && (
          <label
            className="flex items-center gap-2 pl-2 text-xs text-text-secondary"
            title={sidebarLocked ? t("apps.keepOneSidebar") : t("apps.showInSidebar", { name: app.name })}
          >
            {t("apps.sidebar")}
            <Switch
              checked={sidebarVisible}
              disabled={sidebarLocked}
              onCheckedChange={(checked) => onToggleSidebar(app, checked)}
              aria-label={t("apps.showInSidebar", { name: app.name })}
            />
          </label>
        )}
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
  if (apps.length === 0) return null;
  return (
    <Section wide title={title}>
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
