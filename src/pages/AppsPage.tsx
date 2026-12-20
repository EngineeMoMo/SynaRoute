import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpCircle, Download, ExternalLink, LayoutGrid, Loader2, RefreshCw, SquareTerminal, X } from "lucide-react";
import { AppIcon } from "@/components/AppIcon";
import { AppRowMenu } from "@/components/AppRowMenu";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader } from "@/components/ui/DialogFrame";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PageHeader } from "@/components/ui/PageHeader";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { Switch } from "@/components/ui/Switch";
import { api } from "@/lib/bridge";
import { APP_CATEGORY, groupManagedApps, type AppInstallMethod, type AppUninstallPlan, type AppUpdateInfo, type ManagedApp } from "@/lib/apps";
import { openExternalUrl } from "@/lib/openExternal";
import { persistPreferences } from "@/lib/prefsWriter";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import type { CategoryType } from "@/types";

function AppRow({
  app,
  opening,
  updating,
  update,
  sidebarVisible,
  sidebarLocked,
  onInstall,
  onOpenCategory,
  onOpenWindow,
  onShowWindowCommand,
  onUpdate,
  onUninstall,
  onToggleSidebar,
}: {
  app: ManagedApp;
  opening: boolean;
  updating: boolean;
  update: AppUpdateInfo | undefined;
  sidebarVisible: boolean;
  sidebarLocked: boolean;
  onInstall: (app: ManagedApp) => void;
  onOpenCategory: (category: CategoryType) => void;
  onOpenWindow: (app: ManagedApp) => void;
  onShowWindowCommand: (app: ManagedApp) => void;
  onUpdate: (app: ManagedApp) => void;
  onUninstall: (app: ManagedApp) => void;
  onToggleSidebar: (app: ManagedApp, visible: boolean) => void;
}) {
  const t = useT();
  const category = app.category;
  const canUpdate = app.installed && update?.updateAvailable === true;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
      <div className="flex min-w-0 items-center gap-3">
        <AppIcon app={app.id} size={24} />
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-text-primary">{app.name}</h3>
            {category && (
              <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">
                {t("apps.routable")}
              </Badge>
            )}
          </div>
          {app.installed && app.path && (
            <p className="mt-0.5 truncate font-mono text-[11px] text-text-secondary" title={app.path}>
              {app.path}
            </p>
          )}
          {app.installed && app.installations.length > 1 && (
            <p className="mt-0.5 truncate text-[11px] text-warning" title={app.installations.join("\n")}>
              {t("apps.multipleInstalls", { count: app.installations.length })} · {t("apps.multipleInstallsHint")}
            </p>
          )}
        </div>
      </div>
      <div className="hidden text-right text-xs tabular-nums text-text-secondary sm:block">
        {app.installed ? (app.version ?? t("apps.versionUnknown")) : t("apps.notInstalled")}
        {canUpdate && (
          <div className="text-[11px] text-primary">
            {t("apps.newVersion", { version: update?.latestVersion ?? "" })}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {canUpdate && (
          <Button size="sm" onClick={() => onUpdate(app)} disabled={updating}>
            {updating ? (
              <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <ArrowUpCircle size={14} aria-hidden="true" />
            )}
            {updating ? t("apps.updating") : t("apps.update")}
          </Button>
        )}
        {app.installed && app.windowCommand && (
          <Button size="sm" variant="outline" onClick={() => onOpenWindow(app)} disabled={opening}>
            {opening ? (
              <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <SquareTerminal size={14} aria-hidden="true" />
            )}
            {app.kind === "desktop" ? t("apps.openApp") : t("apps.openTerminal")}
          </Button>
        )}
        {app.installed ? (
          <AppRowMenu
            appName={app.name}
            hasWindowCommand={app.windowCommand != null}
            hasManage={category != null}
            canUninstall={app.kind === "cli"}
            uninstallDisabled={updating}
            onShowWindowCommand={() => onShowWindowCommand(app)}
            onManage={() => {
              if (category) onOpenCategory(category);
            }}
            onUninstall={() => onUninstall(app)}
          />
        ) : (
          <Button size="sm" variant="outline" onClick={() => onInstall(app)}>
            <Download size={14} aria-hidden="true" />
            {t("apps.install")}
          </Button>
        )}
        {category && (
          <Switch
            checked={sidebarVisible}
            disabled={sidebarLocked}
            onCheckedChange={(checked) => onToggleSidebar(app, checked)}
            aria-label={t("apps.showInSidebar", { name: app.name })}
            title={sidebarLocked ? t("apps.keepOneSidebar") : t("apps.showInSidebar", { name: app.name })}
          />
        )}
      </div>
    </div>
  );
}

function AppSection({
  title,
  apps,
  openingId,
  updatingId,
  updates,
  hiddenSidebarApps,
  sidebarCount,
  onInstall,
  onOpenCategory,
  onOpenWindow,
  onShowWindowCommand,
  onUpdate,
  onUninstall,
  onToggleSidebar,
}: {
  title: string;
  apps: ManagedApp[];
  openingId: string | null;
  updatingId: string | null;
  updates: Record<string, AppUpdateInfo>;
  hiddenSidebarApps: string[];
  sidebarCount: number;
  onInstall: (app: ManagedApp) => void;
  onOpenCategory: (category: CategoryType) => void;
  onOpenWindow: (app: ManagedApp) => void;
  onShowWindowCommand: (app: ManagedApp) => void;
  onUpdate: (app: ManagedApp) => void;
  onUninstall: (app: ManagedApp) => void;
  onToggleSidebar: (app: ManagedApp, visible: boolean) => void;
}) {
  if (apps.length === 0) return null;
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-center gap-2 px-1">
        <h2 className="text-xs font-medium text-text-secondary">{title}</h2>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>
      <div className="sr-panel divide-y divide-border">
        {apps.map((app) => (
          <AppRow
            key={app.id}
            app={app}
            opening={openingId === app.id}
            updating={updatingId === app.id}
            update={updates[app.id]}
            sidebarVisible={!hiddenSidebarApps.includes(app.id)}
            sidebarLocked={sidebarCount <= 1 && !hiddenSidebarApps.includes(app.id)}
            onInstall={onInstall}
            onOpenCategory={onOpenCategory}
            onOpenWindow={onOpenWindow}
            onShowWindowCommand={onShowWindowCommand}
            onUpdate={onUpdate}
            onUninstall={onUninstall}
            onToggleSidebar={onToggleSidebar}
          />
        ))}
      </div>
    </section>
  );
}

function InstallDialog({
  app,
  onClose,
  onInstalled,
}: {
  app: ManagedApp;
  onClose: () => void;
  onInstalled: (app: ManagedApp) => void;
}) {
  const t = useT();
  const [busyMethod, setBusyMethod] = useState<string | null>(null);
  const [copiedMethod, setCopiedMethod] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyMethod) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busyMethod, onClose]);

  async function install(method: AppInstallMethod) {
    if (busyMethod) return;
    setBusyMethod(method.id);
    setError(null);
    try {
      const updated = await api.installManagedApp(app.id, method.id);
      setBusyMethod(null);
      onInstalled(updated);
      onClose();
    } catch (cause) {
      setBusyMethod(null);
      setError(t("apps.installFailed", { message: String(cause) }));
    }
  }

  async function copy(method: AppInstallMethod) {
    try {
      await navigator.clipboard.writeText(method.command);
      setCopiedMethod(method.id);
    } catch (cause) {
      setError(t("apps.installFailed", { message: String(cause) }));
    }
  }

  async function openGuide() {
    try {
      await openExternalUrl(app.guideUrl);
    } catch (cause) {
      setError(t("apps.openGuideFailed", { message: String(cause) }));
    }
  }

  return (
    <DialogFrame
      size="lg"
      ariaLabelledBy="install-app-title"
      onBackdropMouseDown={(event) => {
        if (event.target === event.currentTarget && !busyMethod) onClose();
      }}
    >
      <DialogHeader>
        <div className="flex min-w-0 items-center gap-3">
          <AppIcon app={app.id} size={24} />
          <div className="min-w-0">
            <h2 id="install-app-title" className="text-base font-semibold text-text-primary">
              {t("apps.installDialogTitle", { name: app.name })}
            </h2>
            <p className="mt-0.5 text-xs leading-5 text-text-secondary">{t("apps.installDialogDesc")}</p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={t("common.close")} onClick={onClose} disabled={!!busyMethod}>
          <X size={16} aria-hidden="true" />
        </Button>
      </DialogHeader>
      <DialogBody className="space-y-3">
        {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
        {app.methods.length === 0 ? (
          <p className="text-sm leading-6 text-text-secondary">{t("apps.noCommand")}</p>
        ) : (
          <div className="space-y-2.5">
            {app.methods.map((method) => (
              <div key={method.id} className="rounded-control border border-border bg-surface p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
                      {method.label}
                      {method.recommended && <Badge variant="primary">{t("apps.recommended")}</Badge>}
                    </div>
                    <code className="mt-2 block whitespace-pre-wrap break-all rounded-control bg-background px-2.5 py-2 text-[11px] leading-5 text-text-secondary">
                      {method.command}
                    </code>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1.5">
                    <Button size="sm" onClick={() => void install(method)} disabled={busyMethod !== null}>
                      {busyMethod === method.id ? (
                        <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      ) : (
                        <Download size={14} aria-hidden="true" />
                      )}
                      {busyMethod === method.id ? t("apps.installing") : t("apps.install")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void copy(method)} disabled={busyMethod !== null}>
                      {copiedMethod === method.id ? t("apps.copied") : t("apps.copyCommand")}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {app.guideUrl && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface-hover px-3 py-2.5">
            <p className="text-xs leading-5 text-text-secondary">{t("apps.recheckAfterInstall")}</p>
            <Button size="sm" variant="outline" onClick={() => void openGuide()}>
              <ExternalLink size={14} aria-hidden="true" />
              {t("apps.openDownload")}
            </Button>
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" size="sm" onClick={onClose} disabled={!!busyMethod}>
          {t("common.close")}
        </Button>
      </DialogFooter>
    </DialogFrame>
  );
}

function WindowCommandDialog({
  app,
  onClose,
  onOpenWindow,
}: {
  app: ManagedApp;
  onClose: () => void;
  onOpenWindow: (app: ManagedApp) => void;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function copy() {
    if (!app.windowCommand) return;
    try {
      await navigator.clipboard.writeText(app.windowCommand);
      setCopied(true);
    } catch (cause) {
      setError(t("apps.copyFailed", { message: String(cause) }));
    }
  }

  return (
    <DialogFrame
      size="md"
      ariaLabelledBy="window-command-title"
      onBackdropMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <DialogHeader>
        <div className="flex min-w-0 items-center gap-3">
          <AppIcon app={app.id} size={24} />
          <div className="min-w-0">
            <h2 id="window-command-title" className="text-base font-semibold text-text-primary">
              {t("apps.windowCommandTitle")}
            </h2>
            <p className="mt-0.5 text-xs leading-5 text-text-secondary">
              {t("apps.windowCommandDesc", { name: app.name })}
            </p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={t("common.close")} onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </Button>
      </DialogHeader>
      <DialogBody className="space-y-3">
        {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
        <code className="block whitespace-pre-wrap break-all rounded-control bg-background px-3 py-2.5 text-xs leading-6 text-text-primary">
          {app.windowCommand}
        </code>
      </DialogBody>
      <DialogFooter>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t("common.close")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void copy()}>
          {copied ? t("apps.copied") : t("apps.copyCommand")}
        </Button>
        <Button size="sm" onClick={() => onOpenWindow(app)}>
          <SquareTerminal size={14} aria-hidden="true" />
          {t("apps.openWindow")}
        </Button>
      </DialogFooter>
    </DialogFrame>
  );
}

function UninstallDialog({
  app,
  onClose,
  onUninstalled,
}: {
  app: ManagedApp;
  onClose: () => void;
  onUninstalled: (app: ManagedApp) => void;
}) {
  const t = useT();
  const [plan, setPlan] = useState<AppUninstallPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.getAppUninstallPlan(app.id, app.path).then(
      (next) => {
        if (!cancelled) setPlan(next);
      },
      (cause) => {
        if (!cancelled) setError(t("apps.uninstallLoadFailed", { message: String(cause) }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [app.id, app.path, t]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function copy(command: string) {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(command);
    } catch (cause) {
      setError(t("apps.copyFailed", { message: String(cause) }));
    }
  }

  async function uninstall() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.uninstallManagedApp(app.id, app.path);
      onUninstalled(updated);
      onClose();
    } catch (cause) {
      setBusy(false);
      setError(t("apps.uninstallFailed", { message: String(cause) }));
    }
  }

  return (
    <DialogFrame
      size="lg"
      ariaLabelledBy="uninstall-app-title"
      onBackdropMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <DialogHeader>
        <div className="flex min-w-0 items-center gap-3">
          <AppIcon app={app.id} size={24} />
          <div className="min-w-0">
            <h2 id="uninstall-app-title" className="text-base font-semibold text-text-primary">
              {t("apps.uninstallTitle", { name: app.name })}
            </h2>
            <p className="mt-0.5 text-xs leading-5 text-text-secondary">
              {t("apps.uninstallDesc", { name: app.name })}
            </p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={t("common.close")} onClick={onClose} disabled={busy}>
          <X size={16} aria-hidden="true" />
        </Button>
      </DialogHeader>
      <DialogBody className="space-y-3">
        {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
        {plan === null && !error ? (
          <p role="status" className="text-sm text-text-secondary">{t("common.loading")}</p>
        ) : plan ? (
          <>
            {plan.command ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-text-secondary">{t("apps.uninstallWillRun")}</p>
                <code className="block whitespace-pre-wrap break-all rounded-control bg-background px-3 py-2.5 text-xs leading-6 text-text-primary">
                  {plan.command}
                </code>
              </div>
            ) : (
              <p className="text-sm leading-6 text-text-secondary">{t("apps.uninstallNoAuto")}</p>
            )}
            {plan.manual.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-text-secondary">{t("apps.uninstallManualTitle")}</h3>
                {plan.manual.map((item) => (
                  <div key={item.command} className="rounded-control border border-border bg-surface p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 basis-56">
                        <div className="text-sm font-medium text-text-primary">{item.label}</div>
                        <code className="mt-1 block whitespace-pre-wrap break-all text-[11px] leading-5 text-text-secondary">
                          {item.command}
                        </code>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => void copy(item.command)}>
                        {copied === item.command ? t("apps.copied") : t("apps.copyCommand")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          {t("common.close")}
        </Button>
        {plan?.command && (
          <Button size="sm" variant="danger" onClick={() => void uninstall()} disabled={busy}>
            {busy && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {busy ? t("apps.uninstalling") : t("apps.uninstall")}
          </Button>
        )}
      </DialogFooter>
    </DialogFrame>
  );
}

export function AppsPage({ onOpenCategory }: { onOpenCategory: (category: CategoryType) => void }) {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const [apps, setApps] = useState<ManagedApp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [installTarget, setInstallTarget] = useState<ManagedApp | null>(null);
  const [windowCommandTarget, setWindowCommandTarget] = useState<ManagedApp | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [updates, setUpdates] = useState<Record<string, AppUpdateInfo>>({});
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<ManagedApp | null>(null);
  const request = useRef(0);
  const openingRef = useRef<string | null>(null);
  const updatingRef = useRef(false);
  const checkUpdatesRef = useRef(false);

  const load = useCallback(async () => {
    const seq = ++request.current;
    setError(null);
    try {
      const next = await api.listManagedApps();
      if (seq !== request.current) return;
      setApps(next);
      setCheckedAt(Date.now());
    } catch (cause) {
      if (seq !== request.current) return;
      setError(t("apps.loadError", { message: String(cause) }));
    }
  }, [t]);

  useEffect(() => {
    void load();
    return () => {
      request.current += 1;
    };
  }, [load]);

  const groups = useMemo(() => groupManagedApps(apps ?? []), [apps]);

  const handleInstalled = useCallback(
    (updated: ManagedApp) => {
      setApps((previous) =>
        previous ? previous.map((app) => (app.id === updated.id ? updated : app)) : previous,
      );
      setNotice(
        updated.installed
          ? t("apps.installSuccess", { name: updated.name })
          : t("apps.installPending", { name: updated.name }),
      );
      void load();
    },
    [load, t],
  );

  const handleOpenWindow = useCallback(
    async (target: ManagedApp) => {
      if (openingRef.current) return;
      openingRef.current = target.id;
      setOpeningId(target.id);
      setError(null);
      try {
        await api.openManagedAppWindow(target.id, target.path);
      } catch (cause) {
        setError(t("apps.openWindowFailed", { message: String(cause) }));
      } finally {
        openingRef.current = null;
        setOpeningId(null);
      }
    },
    [t],
  );

  const handleCheckUpdates = useCallback(async () => {
    if (checkUpdatesRef.current) return;
    checkUpdatesRef.current = true;
    setCheckingUpdates(true);
    setError(null);
    try {
      const result = await api.checkManagedAppUpdates();
      setUpdates(Object.fromEntries(result.map((item) => [item.appId, item])));
      const count = result.filter((item) => item.updateAvailable).length;
      setNotice(count > 0 ? t("apps.updatesFound", { count }) : t("apps.upToDate"));
    } catch (cause) {
      setError(t("apps.updateCheckFailed", { message: String(cause) }));
    } finally {
      checkUpdatesRef.current = false;
      setCheckingUpdates(false);
    }
  }, [t]);

  const handleUpdate = useCallback(
    async (target: ManagedApp) => {
      if (updatingRef.current) return;
      updatingRef.current = true;
      setUpdatingId(target.id);
      setError(null);
      try {
        const updated = await api.updateManagedApp(target.id);
        setUpdates((previous) => ({
          ...previous,
          [target.id]: {
            appId: target.id,
            latestVersion: previous[target.id]?.latestVersion ?? updated.version ?? null,
            updateAvailable: false,
          },
        }));
        setNotice(t("apps.updateSuccess", { name: updated.name }));
        void load();
      } catch (cause) {
        setError(t("apps.updateFailed", { name: target.name, message: String(cause) }));
      } finally {
        updatingRef.current = false;
        setUpdatingId(null);
      }
    },
    [load, t],
  );

  const handleUpdateAll = useCallback(async () => {
    if (updatingRef.current) return;
    const queued = Object.values(updates)
      .filter((item) => item.updateAvailable)
      .map((item) => item.appId);
    if (queued.length === 0) return;
    updatingRef.current = true;
    setError(null);
    let done = 0;
    for (const appId of queued) {
      setUpdatingId(appId);
      try {
        const updated = await api.updateManagedApp(appId);
        done += 1;
        setUpdates((previous) => ({
          ...previous,
          [appId]: {
            appId,
            latestVersion: previous[appId]?.latestVersion ?? updated.version ?? null,
            updateAvailable: false,
          },
        }));
      } catch (cause) {
        const name = apps?.find((app) => app.id === appId)?.name ?? appId;
        setError(t("apps.updateFailed", { name, message: String(cause) }));
      }
    }
    updatingRef.current = false;
    setUpdatingId(null);
    if (done > 0) {
      setNotice(t("apps.updateAllDone", { count: done }));
      void load();
    }
  }, [apps, load, t, updates]);

  const handleUninstalled = useCallback(
    (updated: ManagedApp) => {
      setApps((previous) =>
        previous ? previous.map((app) => (app.id === updated.id ? updated : app)) : previous,
      );
      setUpdates((previous) => {
        const next = { ...previous };
        delete next[updated.id];
        return next;
      });
      setNotice(
        updated.installed
          ? t("apps.uninstallStillInstalled", { name: updated.name })
          : t("apps.uninstallSuccess", { name: updated.name }),
      );
      void load();
    },
    [load, t],
  );

  const handleToggleSidebar = useCallback((target: ManagedApp, visible: boolean) => {
    if (!target.category) return;
    const current = useStore.getState().settings?.sidebarHiddenApps ?? [];
    const visibleCount = Object.keys(APP_CATEGORY).filter((id) => !current.includes(id)).length;
    if (!visible && visibleCount <= 1) return;
    const next = visible
      ? current.filter((id) => id !== target.id)
      : [...current.filter((id) => id !== target.id), target.id];
    const previousSettings = useStore.getState().settings;
    if (previousSettings) {
      useStore.setState({ settings: { ...previousSettings, sidebarHiddenApps: next } });
    }
    void persistPreferences({ sidebarHiddenApps: next })
      .then((merged) => useStore.setState({ settings: merged }))
      .catch((cause) => {
        const latest = useStore.getState().settings;
        if (latest) useStore.setState({ settings: { ...latest, sidebarHiddenApps: current } });
        useStore.getState().showToast("error", String((cause as Error)?.message ?? cause));
      });
  }, []);

  const hiddenSidebarApps = settings?.sidebarHiddenApps ?? [];
  const sidebarCount = Object.keys(APP_CATEGORY).filter((id) => !hiddenSidebarApps.includes(id)).length;
  const updatableCount = Object.values(updates).filter((item) => item.updateAvailable).length;

  const resumeTarget = installTarget ? apps?.find((app) => app.id === installTarget.id) ?? installTarget : null;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={LayoutGrid}
        title={t("apps.title")}
        description={
          <p>
            {t("apps.subtitle")}
            {checkedAt ? ` · ${t("apps.lastChecked", { time: new Date(checkedAt).toLocaleTimeString() })}` : ""}
          </p>
        }
        actions={
          <>
            {updatableCount > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleUpdateAll()}
                disabled={updatingId !== null || checkingUpdates}
              >
                <ArrowUpCircle size={14} aria-hidden="true" />
                {t("apps.updateAll", { count: updatableCount })}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleCheckUpdates()}
              disabled={checkingUpdates || updatingId !== null}
            >
              {checkingUpdates ? (
                <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <RefreshCw size={14} aria-hidden="true" />
              )}
              {checkingUpdates ? t("apps.checkingUpdates") : t("apps.checkUpdates")}
            </Button>
            <RefreshButton
              onRefresh={load}
              idleLabel={t("apps.refresh")}
              busyLabel={t("apps.refreshing")}
            />
          </>
        }
      />
      <div className="sr-page-body min-h-0 flex-1 space-y-4 overflow-y-auto">
        {error && <InlineAlert tone="danger" role="alert">{error}</InlineAlert>}
        {notice && <InlineAlert tone="success" role="status">{notice}</InlineAlert>}
        {!apps && !error ? (
          <div className="py-16 text-center text-sm text-text-muted">{t("common.loading")}</div>
        ) : apps ? (
          <>
            <AppSection
              title={t("apps.installedSection", { count: groups.installed.length })}
              apps={groups.installed}
              openingId={openingId}
              updatingId={updatingId}
              updates={updates}
              hiddenSidebarApps={hiddenSidebarApps}
              sidebarCount={sidebarCount}
              onInstall={setInstallTarget}
              onOpenCategory={onOpenCategory}
              onOpenWindow={handleOpenWindow}
              onShowWindowCommand={setWindowCommandTarget}
              onUpdate={handleUpdate}
              onUninstall={setUninstallTarget}
              onToggleSidebar={handleToggleSidebar}
            />
            <AppSection
              title={t("apps.notInstalledSection", { count: groups.notInstalled.length })}
              apps={groups.notInstalled}
              openingId={openingId}
              updatingId={updatingId}
              updates={updates}
              hiddenSidebarApps={hiddenSidebarApps}
              sidebarCount={sidebarCount}
              onInstall={setInstallTarget}
              onOpenCategory={onOpenCategory}
              onOpenWindow={handleOpenWindow}
              onShowWindowCommand={setWindowCommandTarget}
              onUpdate={handleUpdate}
              onUninstall={setUninstallTarget}
              onToggleSidebar={handleToggleSidebar}
            />
          </>
        ) : null}
      </div>
      {resumeTarget && (
        <InstallDialog
          app={resumeTarget}
          onClose={() => setInstallTarget(null)}
          onInstalled={handleInstalled}
        />
      )}
      {windowCommandTarget && (
        <WindowCommandDialog
          app={windowCommandTarget}
          onClose={() => setWindowCommandTarget(null)}
          onOpenWindow={(target) => {
            setWindowCommandTarget(null);
            void handleOpenWindow(target);
          }}
        />
      )}
      {uninstallTarget && (
        <UninstallDialog
          app={uninstallTarget}
          onClose={() => setUninstallTarget(null)}
          onUninstalled={handleUninstalled}
        />
      )}
    </div>
  );
}
