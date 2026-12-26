import type { AppUninstallPlan, AppUpdateInfo, ManagedApp } from "./apps";
import { appsMock } from "./mockData.apps";

export function createAppsApi(
  call: <Result>(
    command: string,
    args: Record<string, unknown> | undefined,
    mock: () => Promise<Result> | Result,
  ) => Promise<Result>,
) {
  return {
    listManagedApps: () => call<ManagedApp[]>("list_managed_apps", undefined, () => appsMock.list()),
    installManagedApp: (appId: string, methodId: string) =>
      call<ManagedApp>("install_managed_app", { appId, methodId }, () => appsMock.install(appId, methodId)),
    openManagedAppWindow: (appId: string, path: string | null) =>
      call<void>("open_managed_app_window", { appId, path }, () => appsMock.openWindow(appId, path)),
    getManagedAppWindowCommand: (appId: string, path: string | null) =>
      call<string | null>("get_managed_app_window_command", { appId, path }, () => appsMock.windowCommand(appId, path)),
    checkManagedAppUpdates: (paths?: Record<string, string>) =>
      call<AppUpdateInfo[]>("check_managed_app_updates", { paths: paths ?? null }, () => appsMock.checkUpdates()),
    updateManagedApp: (appId: string, path: string | null = null) =>
      call<AppUpdateInfo>("update_managed_app", { appId, path }, () => appsMock.update(appId, path)),
    uninstallManagedApp: (appId: string, path: string | null) =>
      call<ManagedApp>("uninstall_managed_app", { appId, path }, () => appsMock.uninstall(appId, path)),
    getAppUninstallPlan: (appId: string, path: string | null) =>
      call<AppUninstallPlan>("get_app_uninstall_plan", { appId, path }, () => appsMock.uninstallPlan(appId, path)),
  };
}
