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
    checkManagedAppUpdates: () =>
      call<AppUpdateInfo[]>("check_managed_app_updates", undefined, () => appsMock.checkUpdates()),
    updateManagedApp: (appId: string) =>
      call<ManagedApp>("update_managed_app", { appId }, () => appsMock.update(appId)),
    uninstallManagedApp: (appId: string, path: string | null) =>
      call<ManagedApp>("uninstall_managed_app", { appId, path }, () => appsMock.uninstall(appId)),
    getAppUninstallPlan: (appId: string, path: string | null) =>
      call<AppUninstallPlan>("get_app_uninstall_plan", { appId, path }, () => appsMock.uninstallPlan(appId)),
  };
}
