import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpCircle, Download, ExternalLink, LayoutGrid, Loader2, RefreshCw, SquareTerminal, X } from "lucide-react";
import { AppIcon } from "@/components/AppIcon";
import { AppSection } from "@/components/AppList";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader } from "@/components/ui/DialogFrame";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PageHeader } from "@/components/ui/PageHeader";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { api } from "@/lib/bridge";
import { APP_CATEGORY, groupManagedApps, resolveSelectedInstallation, updateForInstallation, type AppId, type AppInstallMethod, type AppUninstallPlan, type AppUpdateInfo, type ManagedApp } from "@/lib/apps";
import { openExternalUrl } from "@/lib/openExternal";
import { persistPreferences } from "@/lib/prefsWriter";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import type { CategoryType } from "@/types";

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
  target,
  onClose,
  onOpenWindow,
}: {
  target: { app: ManagedApp; path: string };
  onClose: () => void;
  onOpenWindow: (app: ManagedApp, path: string) => void;
}) {
  const t = useT();
  const { app, path } = target;
  const [command, setCommand] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCommand(null);
    setLoading(true);
    setCopied(false);
    setError(null);
    void api.getManagedAppWindowCommand(app.id, path).then(
      (next) => {
        if (cancelled) return;
        setCommand(next);
        setLoading(false);
        if (!next) setError(t("apps.windowCommandUnavailable"));
      },
      (cause) => {
        if (cancelled) return;
        setLoading(false);
        setError(t("apps.windowCommandLoadFailed", { message: String(cause) }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [app.id, path, t]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function copy() {
    if (!command) return;
    try {
      await navigator.clipboard.writeText(command);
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
        {loading ? (
          <div role="status" className="flex items-center gap-2 text-sm text-text-secondary">
            <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {t("common.loading")}
          </div>
        ) : command ? (
          <code className="block whitespace-pre-wrap break-all rounded-control bg-background px-3 py-2.5 text-xs leading-6 text-text-primary">
            {command}
          </code>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t("common.close")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void copy()} disabled={loading || !command}>
          {copied ? t("apps.copied") : t("apps.copyCommand")}
        </Button>
        <Button size="sm" onClick={() => onOpenWindow(app, path)} disabled={loading || !command}>
          <SquareTerminal size={14} aria-hidden="true" />
          {t("apps.openWindow")}
        </Button>
      </DialogFooter>
    </DialogFrame>
  );
}

function UninstallDialog({
  target,
  onClose,
  onUninstalled,
}: {
  target: { app: ManagedApp; path: string };
  onClose: () => void;
  onUninstalled: (app: ManagedApp) => void;
}) {
  const t = useT();
  const { app, path } = target;
  const [plan, setPlan] = useState<AppUninstallPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPlan(null);
    setError(null);
    void api.getAppUninstallPlan(app.id, path).then(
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
  }, [app.id, path, t]);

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
      const updated = await api.uninstallManagedApp(app.id, path);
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
            {app.installations.length > 1 && (
              <p className="mt-0.5 truncate font-mono text-[11px] text-text-secondary" title={path}>
                {path}
              </p>
            )}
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
  const [selectedInstallations, setSelectedInstallations] = useState<Partial<Record<AppId, string>>>({});
  const [windowCommandTarget, setWindowCommandTarget] = useState<{ app: ManagedApp; path: string } | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [updates, setUpdates] = useState<Record<string, AppUpdateInfo>>({});
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<{ app: ManagedApp; path: string } | null>(null);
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

  const handleSelectInstallation = useCallback((target: ManagedApp, path: string) => {
    setSelectedInstallations((previous) => ({ ...previous, [target.id]: path }));
    setUpdates((previous) => {
      if (!(target.id in previous)) return previous;
      const next = { ...previous };
      delete next[target.id];
      return next;
    });
  }, []);

  const resolveTargetPath = useCallback(
    (target: ManagedApp, path?: string | null) =>
      resolveSelectedInstallation(target, path ?? selectedInstallations[target.id]),
    [selectedInstallations],
  );

  const handleOpenWindow = useCallback(
    async (target: ManagedApp, path?: string | null) => {
      if (openingRef.current) return;
      const selected = resolveTargetPath(target, path);
      if (!selected) return;
      openingRef.current = target.id;
      setOpeningId(target.id);
      setError(null);
      try {
        await api.openManagedAppWindow(target.id, selected);
      } catch (cause) {
        setError(t("apps.openWindowFailed", { message: String(cause) }));
      } finally {
        openingRef.current = null;
        setOpeningId(null);
      }
    },
    [resolveTargetPath, t],
  );

  const handleShowWindowCommand = useCallback(
    (target: ManagedApp, path?: string | null) => {
      const selected = resolveTargetPath(target, path);
      if (!selected) return;
      setWindowCommandTarget({ app: target, path: selected });
    },
    [resolveTargetPath],
  );

  const handleRequestUninstall = useCallback(
    (target: ManagedApp, path?: string | null) => {
      const selected = resolveTargetPath(target, path);
      if (!selected) return;
      setUninstallTarget({ app: target, path: selected });
    },
    [resolveTargetPath],
  );

  const handleCheckUpdates = useCallback(async () => {
    if (checkUpdatesRef.current) return;
    checkUpdatesRef.current = true;
    setCheckingUpdates(true);
    setError(null);
    setNotice(null);
    try {
      const paths: Record<string, string> = {};
      for (const app of apps ?? []) {
        const selected = resolveSelectedInstallation(app, selectedInstallations[app.id]);
        if (selected) paths[app.id] = selected;
      }
      const result = await api.checkManagedAppUpdates(paths);
      const items = result.map((item) => ({
        ...item,
        path: item.path ?? paths[item.appId],
        error: item.error ? t("apps.updateCheckItemFailed", { message: item.error }) : null,
      }));
      setUpdates(Object.fromEntries(items.map((item) => [item.appId, item])));
      const failures = items.filter((item) => item.error);
      const count = items.filter((item) => item.updateAvailable).length;
      if (failures.length > 0) {
        setError(t("apps.updateCheckSomeFailed", { count: failures.length }));
        if (count > 0) setNotice(t("apps.updatesFound", { count }));
      } else {
        setNotice(count > 0 ? t("apps.updatesFound", { count }) : t("apps.upToDate"));
      }
    } catch (cause) {
      setError(t("apps.updateCheckFailed", { message: String(cause) }));
    } finally {
      checkUpdatesRef.current = false;
      setCheckingUpdates(false);
    }
  }, [apps, selectedInstallations, t]);

  const handleUpdate = useCallback(
    async (target: ManagedApp, path?: string | null) => {
      if (updatingRef.current) return;
      const selected = resolveTargetPath(target, path);
      if (!selected) return;
      updatingRef.current = true;
      setUpdatingId(target.id);
      setError(null);
      setNotice(null);
      try {
        const updated = await api.updateManagedApp(target.id, selected);
        setUpdates((previous) => ({
          ...previous,
          [target.id]: {
            appId: target.id,
            latestVersion: previous[target.id]?.latestVersion ?? updated.version ?? null,
            updateAvailable: false,
            error: null,
          },
        }));
        setNotice(t("apps.updateSuccess", { name: updated.name }));
        void load();
      } catch (cause) {
        const message = String(cause);
        const failure = t("apps.updateFailed", { name: target.name, message });
        setError(failure);
        setUpdates((previous) =>
          previous[target.id]
            ? { ...previous, [target.id]: { ...previous[target.id], error: failure } }
            : previous,
        );
      } finally {
        updatingRef.current = false;
        setUpdatingId(null);
      }
    },
    [load, resolveTargetPath, t],
  );

  const queued = useMemo(() => (apps ?? []).filter((app) =>
    updateForInstallation(app, resolveTargetPath(app), updates[app.id])?.updateAvailable,
  ), [apps, resolveTargetPath, updates]);

  const handleUpdateAll = useCallback(async () => {
    if (updatingRef.current) return;
    if (queued.length === 0) return;
    updatingRef.current = true;
    setError(null);
    setNotice(null);
    let done = 0;
    let failed = 0;
    for (const app of queued) {
      const selected = resolveTargetPath(app);
      if (!selected) {
        failed += 1;
        setUpdates((previous) =>
          previous[app.id]
            ? { ...previous, [app.id]: { ...previous[app.id], error: t("apps.noInstallationPath") } }
            : previous,
        );
        continue;
      }
      setUpdatingId(app.id);
      try {
        const updated = await api.updateManagedApp(app.id, selected);
        done += 1;
        setUpdates((previous) => ({
          ...previous,
          [app.id]: {
            appId: app.id,
            latestVersion: previous[app.id]?.latestVersion ?? updated.version ?? null,
            updateAvailable: false,
            error: null,
          },
        }));
      } catch (cause) {
        failed += 1;
        const message = String(cause);
        const failure = t("apps.updateFailed", { name: app.name, message });
        setUpdates((previous) =>
          previous[app.id]
            ? { ...previous, [app.id]: { ...previous[app.id], error: failure } }
            : previous,
        );
      }
    }
    updatingRef.current = false;
    setUpdatingId(null);
    if (done > 0) setNotice(t("apps.updateAllDone", { count: done }));
    if (failed > 0) setError(t("apps.updateAllPartial", { done, failed }));
    if (done > 0) void load();
  }, [load, queued, resolveTargetPath, t]);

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
      setSelectedInstallations((previous) => {
        const selected = previous[updated.id];
        if (!selected || updated.installations.includes(selected)) return previous;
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
  const updatableCount = queued.length;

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
              selectedInstallations={selectedInstallations}
              openingId={openingId}
              updatingId={updatingId}
              checkingUpdates={checkingUpdates}
              updates={updates}
              hiddenSidebarApps={hiddenSidebarApps}
              sidebarCount={sidebarCount}
              onInstall={setInstallTarget}
              onOpenCategory={onOpenCategory}
              onOpenWindow={handleOpenWindow}
              onShowWindowCommand={handleShowWindowCommand}
              onUpdate={handleUpdate}
              onUninstall={handleRequestUninstall}
              onSelectInstallation={handleSelectInstallation}
              onToggleSidebar={handleToggleSidebar}
            />
            <AppSection
              title={t("apps.notInstalledSection", { count: groups.notInstalled.length })}
              apps={groups.notInstalled}
              selectedInstallations={selectedInstallations}
              openingId={openingId}
              updatingId={updatingId}
              checkingUpdates={checkingUpdates}
              updates={updates}
              hiddenSidebarApps={hiddenSidebarApps}
              sidebarCount={sidebarCount}
              onInstall={setInstallTarget}
              onOpenCategory={onOpenCategory}
              onOpenWindow={handleOpenWindow}
              onShowWindowCommand={handleShowWindowCommand}
              onUpdate={handleUpdate}
              onUninstall={handleRequestUninstall}
              onSelectInstallation={handleSelectInstallation}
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
          target={windowCommandTarget}
          onClose={() => setWindowCommandTarget(null)}
          onOpenWindow={(app, path) => {
            setWindowCommandTarget(null);
            void handleOpenWindow(app, path);
          }}
        />
      )}
      {uninstallTarget && (
        <UninstallDialog
          target={uninstallTarget}
          onClose={() => setUninstallTarget(null)}
          onUninstalled={handleUninstalled}
        />
      )}
    </div>
  );
}
