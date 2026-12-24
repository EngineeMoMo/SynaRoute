import { usePolling } from "@/lib/usePolling";
import { SharedConfigSection } from "@/components/SharedConfigSection";
import { useEffect, useId, useState, useRef } from "react";
import { useStore } from "@/store";
import { api } from "@/lib/bridge";
import { Section } from "@/components/ui/Section";
import { Button, IconButton } from "@/components/ui/Button";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader, dialogTitle } from "@/components/ui/DialogFrame";
import { Status } from "@/components/ui/Badge";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LanSection } from "@/components/LanSection";
import { useLanSettings } from "@/lib/useLanSettings";
import { ToggleRow } from "@/components/ToggleRow";
import { SettingRow } from "@/components/ui/SettingRow";
import { HealthSettings } from "@/components/HealthSettings";
import { LogSettings } from "@/components/LogSettings";
import { PortSettings } from "@/components/PortSettings";
import { UpdateSettings } from "@/components/UpdateSettings";
import { MasterPasswordToggle } from "@/components/MasterPasswordToggle";
import { BackupImportPreview } from "@/components/BackupImportPreview";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppearanceSettings } from "@/components/AppearanceSettings";
import { SettingsJumpMenu } from "@/components/SettingsJumpMenu";
import { useT } from "@/lib/useT";
import type { UserPrefs } from "@/lib/prefs";
import { persistPreferences } from "@/lib/prefsWriter";
import { McpAddressList, mcpCategoryUrl } from "@/components/McpAddressList";
import type {
  AppSettings,
  AccountDiscoveryResult,
  McpStatus,
  ExportOutcome,
  ImportMode,
  ImportPreview,
  ImportReport,
  MasterPasswordState,
} from "@/types";
import { RefreshCw, BookOpen, Copy, Check, X, Upload, Download } from "lucide-react";

/** 设置页。区块顺序与 SettingsJumpMenu 一致；能独立的都拆成了自己的组件。 */
export function SettingsPage() {
  // 细粒度订阅（勿改回整店解构）：见 ProxyStatusBar 同处注释。
  const showToast = useStore((s) => s.showToast);
  const activeCategory = useStore((s) => s.activeCategory);
  const refreshCategory = useStore((s) => s.refreshCategory);
  const loadCategory = useStore((s) => s.loadCategory);
  const loadSettings = useStore((s) => s.loadSettings);
  const t = useT();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  // 有新版本时「关于」排在最前，平时放最后。只在进入页面时决定一次：
  // 用户在页面底部点「检查更新」查到新版本时，卡片不能突然跳到顶上去。
  const [updateFirst] = useState(() => useStore.getState().updateCheck?.status === "available");
  const [mcp, setMcp] = useState<McpStatus | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  // 配置导入导出（FR-021）
  const [exportOpen, setExportOpen] = useState(false);
  const [importState, setImportState] = useState<{ path: string; preview: ImportPreview } | null>(null);
  // 主口令增强模式（FR-018 可选增强）。master 是后端真实状态（判据是密钥库里有无 master
  // 头部），不是 settings.masterPasswordEnabled 那个镜像字段。
  const [master, setMaster] = useState<MasterPasswordState | null>(null);
  const [masterDialog, setMasterDialog] = useState<"enable" | "disable" | "unlock" | "change" | null>(null);
  // 孤儿密钥（UX#19 / P2-3）：密钥库里有、配置里已无对应 Key 的残留。
  // `null` = 还没查过（不显示这一行）；`0` = 查过且干净（也不显示，没必要占位置）。
  const [orphanCount, setOrphanCount] = useState<number | null>(null);
  const [pruning, setPruning] = useState(false);
  const [pruneConfirm, setPruneConfirm] = useState(false);
  const [accountDiscovery, setAccountDiscovery] = useState<AccountDiscoveryResult | null>(null);
  const [discoveringAccounts, setDiscoveringAccounts] = useState(false);

  /** 重新拉主口令状态。任何切换/解锁后都要调，UI 才不会显示陈旧态。 */
  const reloadMaster = async () => {
    try {
      setMaster(await api.getMasterPasswordState());
    } catch (e) {
      console.error("getMasterPasswordState failed", e);
    }
  };

  /**
   * 重查孤儿密钥条数。
   *
   * 锁定态下后端一律返回 0（`Store::count_orphan_secrets` 主动跳过）——那不是「确实没有」，
   * 而是「读不到所以不敢下结论」。故 UI 这一行只在**已解锁**时才有意义，
   * 否则会给出「已清理干净」的错误暗示。
   */
  const reloadOrphans = async () => {
    try {
      setOrphanCount(await api.countOrphanSecrets());
    } catch (e) {
      console.error("countOrphanSecrets failed", e);
    }
  };

  /**
   * 执行清理。**破坏性且不可逆**，故先要二次确认。
   *
   * 后端在删之前会整库备份（备份失败即放弃，见 `service::prune_orphan_secrets`），
   * 这里把「已备份」写进成功提示——用户需要知道还有退路，否则不敢点这个按钮。
   */
  const handlePrune = async () => {
    setPruning(true);
    try {
      const n = await api.pruneOrphanSecrets();
      showToast("success", t("settings.orphanPruned", { n }));
      setPruneConfirm(false);
      await reloadOrphans();
    } catch (e) {
      showToast("error", String((e as Error)?.message ?? e));
    } finally {
      setPruning(false);
    }
  };

  const handleAccountDiscoveryToggle = (enabled: boolean) => {
    if (!settings) return;
    const previous = settings.accountDiscoveryEnabled;
    setSettings({ ...settings, accountDiscoveryEnabled: enabled });
    useStore.setState({ settings: { ...settings, accountDiscoveryEnabled: enabled } });
    if (!enabled) setAccountDiscovery(null);
    void api.setAccountDiscoveryEnabled(enabled).catch((error) => {
      setSettings((current) => current ? { ...current, accountDiscoveryEnabled: previous } : current);
      useStore.setState((state) => state.settings ? { settings: { ...state.settings, accountDiscoveryEnabled: previous } } : state);
      showToast("error", String((error as Error)?.message ?? error));
    });
  };

  const handleDiscoverAccounts = async () => {
    setDiscoveringAccounts(true);
    try {
      setAccountDiscovery(await api.discoverLocalAccounts());
    } catch (error) {
      showToast("error", String((error as Error)?.message ?? error));
    } finally {
      setDiscoveringAccounts(false);
    }
  };

  /** 立即锁定：不需要口令，故不走对话框。 */
  const lockNow = async () => {
    try {
      await api.lockMasterPassword();
      showToast("success", t("master.locked"));
      await reloadMaster();
    } catch (e) {
      showToast("error", String((e as Error)?.message ?? e));
    }
  };

  /** 选文件 + 校验 + 预检（不改任何配置）。校验不过时直接弹错，不进确认弹窗。 */
  const startImport = async () => {
    try {
      const picked = await api.pickAndPreviewImport();
      if (!picked) return; // 用户取消
      const [path, preview] = picked;
      setImportState({ path, preview });
    } catch (e) {
      // 版本不符 / 校验和不匹配 / 不是导出文件，都在这里——后端消息已含行动指引。
      showToast("error", String((e as Error)?.message ?? e));
    }
  };

  /** 导入成功后刷新全局状态：Key 列表、设置、当前分类都变了。 */
  const reloadAfterImport = async () => {
    try {
      // 走 store 的 loadSettings 而不是只 setSettings 局部：它会一并同步 store.settings /
      // theme / lang 并 applyTheme。只刷局部的话，导入进来的主题不生效，且 store 里那份
      // 陈旧快照会在下次切主题时把刚导入的设置顶回去（见 store.ts persistOneSetting 注释）。
      await loadSettings();
      setSettings(useStore.getState().settings);
      await loadCategory(activeCategory);
      await refreshCategory();
      await reloadMaster(); // 导入含密钥段时锁定态可能变
      // Replace 导入会移除本机独有的 Key，其密钥由后端一并清理；Merge 不会。
      // 无论哪种模式都重查一次：这是孤儿数最可能变化的时刻。
      await reloadOrphans();
    } catch (e) {
      console.error("reload after import failed", e);
      showToast("error", String((e as Error)?.message ?? e));
    }
  };

  useEffect(() => {
    void api.getSettings().then(setSettings);
    void reloadMaster();
    void reloadOrphans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 解锁后重查孤儿数：锁定态下后端返回的 0 是「读不到」而非「没有」（见 reloadOrphans）。
  // 不重查会让刚解锁的用户看不到本该提示的清理入口，直到他离开再回到本页。
  const vaultLocked = master?.locked ?? false;
  useEffect(() => {
    if (!vaultLocked) void reloadOrphans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultLocked]);

  // MCP 运行状态轮询：开启时每 3s 刷新一次，展示运行中/端口/故障原因。
  const mcpEnabled = !!settings?.mcpEnabled;
  useEffect(() => {
    if (!mcpEnabled) setMcp(null);
  }, [mcpEnabled]);
  // `enabled` 跟随 MCP 开关；窗口不可见时停表（见 usePolling）。
  //
  // **刻意保留 3s、不改成 30s 兜底**（UX#5 的例外）：MCP 是独立的服务进程，后端没有它的
  // 状态变更信号可推；而这个数字恰恰是用户刚点完开关后**盯着看**的东西
  //（「启动中」→「运行中」，或启动失败的原因）。拉长到 30s 会把一个即时反馈变成
  // 「点了没反应」。它只在 MCP 开着时才跑，代价可控。
  usePolling(
    () => {
      void api.mcpStatus().then((s) => setMcp(s)).catch(() => {
        // 状态读不到不清空已有显示：一次 IPC 抖动不该让界面闪成「未运行」
      });
    },
    3000,
    mcpEnabled,
  );

  const preferencesRevision = useRef(0);
  const update = (patch: Partial<UserPrefs>) => {
    if (!settings) return;
    const revision = ++preferencesRevision.current;
    setSettings((current) => current ? { ...current, ...patch } : current);
    void persistPreferences(patch)
      .then((merged) => {
        if (revision === preferencesRevision.current) setSettings(merged);
        useStore.setState({ settings: merged });
      })
      .catch(async (error) => {
        console.error("saveSettings failed", error);
        if (revision === preferencesRevision.current) {
          try {
            const latest = await api.getSettings();
            if (revision === preferencesRevision.current) {
              setSettings(latest);
              useStore.setState({ settings: latest });
            }
          } catch (reloadError) {
            console.error("reloadSettings failed", reloadError);
          }
        }
        showToast("error", String((error as Error)?.message ?? error));
      });
  };

  /**
   * 开机自启动走**专用命令**，不走 update()。
   *
   * 它伴随系统副作用（写注册表 Run 键），而 update() 提交的是本页局部 state 的整份快照 ——
   * 那正是出过 P0 的地方：切主题/切语言会把用户刚关掉的自启动重新装回系统。
   * 现在 `autoStart` 根本不在 `saveSettings` 的入参类型里，物理上走不到那条路。
   *
   * 失败必须回滚开关：UI 显示已开、系统实际没开是这类设置最坑的形态
   * （用户以为开成了，重启后什么也没发生）。
   */
  const handleToggleAutoStart = (v: boolean) => {
    if (!settings) return;
    const prev = settings;
    setSettings({ ...settings, autoStart: v });
    void api
      .setAutoStart(v)
      .then(() => {
        useStore.setState({ settings: { ...prev, autoStart: v } });
      })
      .catch((e) => {
        console.error("setAutoStart failed", e);
        setSettings(prev);
        showToast("error", String((e as Error)?.message ?? e));
      });
  };

  // 悬浮窗的两个开关处理函数已随该功能于 2026-08-15 删除（见 docs/14 第十八节）。

  /**
   * 「允许局域网访问代理」走**专用命令**，不走 update()。
   *
   * 同 handleToggleAutoStart 的理由：它有系统副作用 —— 绑定地址（127.0.0.1 ↔ 0.0.0.0）
   * 在 `ProxyManager::start` 里一次定死，改不了。只落盘不重建监听时：开了没生效、
   * **关了端口仍对整个局域网敞开**（界面说「已关闭」而实际没关，安全方向的静默失效）。
   * 后端会顺带重启正在运行的代理，返回受影响分类数，这里据它提示用户。
   *
   */
  const lan = useLanSettings(setSettings);

  // MCP 开关/端口走专用命令：携带当前活跃分类，后端据此自动注册 synaroute 到对应工具客户端
  // （~/.claude.json 或 ~/.codex/config.toml），并在端口漂移时重写。不走通用 saveSettings，
  // 因为那拿不到 activeCategory。
  const applyMcp = (enabled: boolean, port: number) => {
    if (!settings) return;
    setSettings({ ...settings, mcpEnabled: enabled, mcpPort: port });
    void api
      .setMcpEnabled(activeCategory, enabled, port)
      .then((s) => setMcp(s))
      .catch((e) => {
        console.error("setMcpEnabled failed", e);
        showToast("error", String((e as Error)?.message ?? e));
      });
  };

  // MCP 端口：优先用实际绑定端口（占用时会 fallback），否则用配置端口。
  // 接入地址按分类各一条（见 McpAddressList）——分类段是服务端识别调用方的唯一途径。
  const mcpPort = mcp?.port ?? settings?.mcpPort ?? 9527;

  // MCP 重启：先停后起、强制重绑端口。用于端口变更/冲突排障/强制重连。
  // 大脑聚合参数是每次调用实时读的，改了保存即生效，不需要走这里。
  const [restarting, setRestarting] = useState(false);
  const handleRestartMcp = () => {
    setRestarting(true);
    void api
      .restartMcp()
      .then((s) => {
        setMcp(s);
        showToast("success", t("settings.mcpRestarted", { port: String(s.port ?? mcpPort) }));
      })
      .catch((e) => {
        console.error("restartMcp failed", e);
        showToast("error", String((e as Error)?.message ?? e));
      })
      .finally(() => setRestarting(false));
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t("settings.title")} actions={<SettingsJumpMenu />} />

      <div className="sr-page-body sr-scroll min-h-0 flex-1">
        {updateFirst && <UpdateSettings />}
        <AppearanceSettings />

        {/* 启动 */}
        <Section id="settings-startup" title={t("settings.startup")}>
          <ToggleRow
            title={t("settings.autoStartTitle")}
            desc={t("settings.autoStartDesc")}
            checked={settings?.autoStart ?? false}
            onChange={handleToggleAutoStart}
          />
          <ToggleRow
            title={t("settings.trayModelTitle")}
            desc={t("settings.trayModelDesc")}
            checked={settings?.trayModelSwitchEnabled ?? true}
            onChange={(v) => {
              update({ trayModelSwitchEnabled: v });
              // 托盘菜单静态构建：开关改动后须主动重建，否则子菜单不随开关增减。
              void api.rebuildTrayMenu().catch((e) => console.error("rebuildTrayMenu failed", e));
            }}
          />
          {/* 这里原先还有「桌面悬浮球」与「悬浮球置顶」两个开关。该功能已于
              2026-08-15 整体删除：真机实测其子 WebView 从未初始化、用户彻底看不见，
              而后端状态机却打出「已显示」—— 能开、能存、有日志、零效果。
              见 docs/14 第十八节。**不要**只把开关加回来，那只会复现同一个静默失效。 */}
        </Section>

        {/* 安全 / 加密 */}
        <Section id="settings-security" title={t("settings.security")}>
          {/* 主口令增强（FR-018 可选增强）。开关不直接落盘——启用/关闭都要整库迁移密钥，
              必须走对话框收口令。checked 取自后端真实状态（密钥库里有无 master 头部），
              不看 settings 那个镜像字段。 */}
          <MasterPasswordToggle
            state={master}
            onChange={(enabled) => setMasterDialog(enabled ? "enable" : "disable")}
          />
          {master?.enabled && (
            <div className="flex flex-wrap items-center gap-2">
              {master.locked ? (
                <>
                  <Status tone="warning" className="mr-1 text-xs">{t("master.lockedBadge")}</Status>
                  <Button size="sm" variant="outline" onClick={() => setMasterDialog("unlock")}>
                    {t("master.unlockAction")}
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={() => void lockNow()}>
                  {t("master.lockNow")}
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setMasterDialog("change")}>
                {t("master.changeAction")}
              </Button>
            </div>
          )}
          {/* 开关与令牌面板收在一个组件里：它们是一件事（开了才有令牌可配），
              分开写就得把 `lanExposure` 传两遍、且谁都可能忘记同步显示条件。 */}
          <LanSection
            enabled={settings?.lanExposure ?? false}
            onToggle={lan.toggle} busy={lan.busy} unknown={lan.unknown} status={lan.status}
            t={t}
            onToast={showToast}
          />

          <ToggleRow
            title={t("settings.accountDiscoveryTitle")}
            desc={t("settings.accountDiscoveryDesc")}
            checked={settings?.accountDiscoveryEnabled ?? true}
            onChange={handleAccountDiscoveryToggle}
          />
          <div>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 max-w-[46rem] text-xs text-text-secondary">{t("settings.accountDiscoveryPrivacy")}</div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleDiscoverAccounts()}
                disabled={!settings?.accountDiscoveryEnabled || discoveringAccounts}
              >
                {discoveringAccounts ? t("settings.accountDiscoveryScanning") : t("settings.accountDiscoveryAction")}
              </Button>
            </div>
            {accountDiscovery && (
              <div className="sr-rows mt-2">
                {accountDiscovery.disabledByEnvironment ? (
                  <div className="text-xs text-warning">{t("settings.accountDiscoveryEnvDisabled")}</div>
                ) : accountDiscovery.accounts.length === 0 ? (
                  <div className="text-xs text-text-secondary">{t("settings.accountDiscoveryEmpty")}</div>
                ) : (
                  accountDiscovery.accounts.map((account) => (
                    <div key={account.id} className="py-2">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                        <span className="font-bold">{t(`settings.accountProvider.${account.provider}`)}</span>
                        {account.subscriptionType && <span className="text-xs text-text-secondary">{account.subscriptionType}</span>}
                      </div>
                      {account.email && <div className="mt-0.5 text-xs text-text-secondary">{account.email}</div>}
                      {account.expiresAt && <div className="mt-0.5 text-xs text-text-secondary">{t("settings.accountDiscoveryExpires", { value: account.expiresAt })}</div>}
                      <div className="mt-1 text-xs text-text-secondary">{t(`settings.accountSource.${account.source}`)}</div>
                    </div>
                  ))
                )}
                {accountDiscovery.sources.some((source) => source.status === "unreadable") && (
                  <div className="text-xs text-text-secondary">{t("settings.accountDiscoveryUnreadable")}</div>
                )}
              </div>
            )}
          </div>

          {/* 孤儿密钥清理（UX#19 / P2-3）。
              **只在有孤儿且已解锁时才出现**：没有残留就不该占位置；锁定态下后端返回的 0
              是「读不到所以不敢下结论」，此时显示这一行会给出「已清理干净」的错误暗示。

              刻意不做启动时自动清理：删密钥不可逆，而残留孤儿本身是无害的（只占空间），
              不值得用「自动删」去换那点整洁——一旦删错，用户没有任何补救机会。 */}
          {!vaultLocked && orphanCount !== null && orphanCount > 0 && (
            <InlineAlert tone="warning">
              <p className="font-bold">{t("settings.orphanTitle", { n: orphanCount })}</p>
              <p>{t("settings.orphanDesc")}</p>
              {pruneConfirm ? (
                <>
                  {/* 确认文案必须说清「不可逆」与「已备份」两件事：
                      只说不可逆用户不敢点，只说已备份用户会以为随手可撤。 */}
                  <p className="mt-2 font-bold text-danger">{t("settings.orphanConfirm", { n: orphanCount })}</p>
                  <div className="mt-1.5 flex gap-2">
                    <Button size="sm" variant="danger" disabled={pruning} onClick={() => void handlePrune()}>
                      {pruning ? t("settings.orphanPruning") : t("settings.orphanConfirmYes")}
                    </Button>
                    <Button size="sm" variant="outline" disabled={pruning} onClick={() => setPruneConfirm(false)}>
                      {t("common.cancel")}
                    </Button>
                  </div>
                </>
              ) : (
                <Button size="sm" variant="outline" className="mt-2" onClick={() => setPruneConfirm(true)}>
                  {t("settings.orphanPrune")}
                </Button>
              )}
            </InlineAlert>
          )}
        </Section>

        <HealthSettings settings={settings} update={update} />

        <PortSettings
          ports={settings?.proxyPorts}
          onSaved={(category, port) =>
            setSettings((s) => (s ? { ...s, proxyPorts: { ...(s.proxyPorts ?? {}), [category]: port } } : s))}
        />

        {/* MCP 服务器 */}
        <Section id="settings-mcp" title={t("settings.mcpTitle")}>
          <ToggleRow
            title={t("settings.mcpEnable")}
            desc={t("settings.mcpEnableDesc")}
            checked={settings?.mcpEnabled ?? false}
            onChange={(v) => applyMcp(v, settings?.mcpPort ?? 9527)}
          />
          {settings?.mcpEnabled && (
            <>
              {/* 端口 */}
              <SettingRow title={t("settings.mcpPort")} desc={t("settings.mcpPortDesc")}>
                {(control) => (
                  <input
                    {...control}
                    type="number"
                    min={1024}
                    max={65535}
                    className="sr-control w-24 shrink-0 px-2.5 py-1.5 text-xs tabular-nums"
                    defaultValue={settings?.mcpPort ?? 9527}
                    onBlur={(e) => applyMcp(true, Number(e.target.value) || 9527)}
                  />
                )}
              </SettingRow>

              {/* 服务地址 + 复制：**按分类三条**。分类段是服务端识别调用方的唯一途径，
                  只给裸基址会让手工配置的用户永久走兜底分类（见 McpAddressList 注释）。 */}
              <div>
                <p className="flex items-baseline gap-2.5">
                  {t("settings.mcpAddress")}
                  <Status tone={mcp?.running ? "success" : "neutral"} className="text-xs text-text-secondary">{t(mcp?.running ? "settings.mcpRunning" : "settings.mcpStopped")}</Status>
                </p>
                <McpAddressList port={mcpPort} t={t} />
                {mcp?.running && mcp.port != null && mcp.port !== (settings?.mcpPort ?? 9527) && (
                  <p className="mt-1 text-xs text-warning">{t("settings.mcpPortFallback", { port: mcp.port })}</p>
                )}
                {mcp?.lastError && <p className="mt-1 text-xs text-danger">{mcp.lastError}</p>}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setShowWizard(true)}>
                  <BookOpen size={14} /> {t("settings.mcpWizard")}
                </Button>
                <Button size="sm" variant="outline" onClick={handleRestartMcp} disabled={restarting}>
                  <RefreshCw size={14} className={restarting ? "animate-spin" : ""} /> {t("settings.mcpRestart")}
                </Button>
              </div>
              <p className="text-xs text-text-secondary">{t("settings.mcpRestartHint")}</p>
            </>
          )}
        </Section>

        <LogSettings settings={settings} update={update} />

        <SharedConfigSection onChanged={() => void reloadAfterImport()} />
        {/* 配置导入导出（FR-021）。密钥段走用户口令加密而非 DPAPI 密文——后者绑当前
            Windows 账户、换机解不出，照搬等于导出一份用不了的文件。 */}
        <Section id="settings-backup" title={t("settings.backup")} className="space-y-2">
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setExportOpen(true)}>
              <Download size={14} aria-hidden />{t("settings.export")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => void startImport()}>
              <Upload size={14} aria-hidden />{t("settings.import")}
            </Button>
          </div>
          <div className="text-xs text-text-secondary">{t("settings.backupHint")}</div>
        </Section>
        {!updateFirst && <UpdateSettings />}
      </div>

      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} t={t} />}
      {importState && (
        <ImportDialog
          path={importState.path}
          preview={importState.preview}
          onClose={() => setImportState(null)}
          onDone={() => {
            setImportState(null);
            // 导入会整体改动 Key/厂商/大脑配置，必须让整个应用重新拉一遍，
            // 否则用户看到的还是导入前的列表（且下次保存会用旧快照顶回）。
            void reloadAfterImport();
          }}
          t={t}
        />
      )}

      {showWizard && (
        <McpWizard mcpPort={mcpPort} onClose={() => setShowWizard(false)} t={t} />
      )}

      {masterDialog && (
        <MasterPasswordDialog
          kind={masterDialog}
          onClose={() => setMasterDialog(null)}
          onDone={async () => {
            setMasterDialog(null);
            await reloadMaster();
            // 迁移会改 settings 里的镜像字段（后端在库切换成功后写），重拉一遍免得显示陈旧。
            try {
              setSettings(await api.getSettings());
            } catch (e) {
              console.error("reload settings after master switch failed", e);
            }
          }}
          t={t}
        />
      )}
    </div>
  );
}

/** MCP 接入向导弹窗：分步展示 Codex / Claude Code 的接入方法与可选的提示词。 */
function McpWizard({
  mcpPort,
  onClose,
  t,
}: {
  mcpPort: number;
  onClose: () => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}) {
  // 地址**必须带分类段**：用裸基址时服务端认不出调用方、一律退回兜底分类
  // （用错 Key 池、日志落错页，且无任何提示）。
  // Codex 给配置而不是命令：`codex mcp add` 设不了 tool_timeout_sec，而默认 60 秒不够一轮会诊。
  const codexConfig = `[mcp_servers.synaroute]\nurl = "${mcpCategoryUrl(mcpPort, "codex")}"\ntool_timeout_sec = 600`;
  const claudeCmd = `claude mcp add --transport http --scope user synaroute ${mcpCategoryUrl(mcpPort, "claude-cli")}`;
  // 两个客户端用同一句提示词，跟随界面语言，写进 AGENTS.md 或 CLAUDE.md。
  // 不要换回 UserPromptSubmit 的 prompt 钩子：那是让模型审查每条消息能否放行，不是加提示。
  const callHint = t("settings.mcpWizardCodexHookText");
  const verifyCmd = "claude mcp list";

  return (
    <DialogFrame size="lg" ariaLabelledBy="mcp-wizard-title" onClose={onClose}>
      <DialogHeader>
        <h2 id="mcp-wizard-title" className={dialogTitle}>{t("settings.mcpWizardTitle")}</h2>
        <IconButton variant="ghost" label={t("common.close")} onClick={onClose} icon={<X size={16} />} />
      </DialogHeader>
      <DialogBody>
        <p className="mb-4 text-xs text-text-secondary">{t("settings.mcpWizardIntro")}</p>

        <WizardStep n={1} title={t("settings.mcpWizardCodex")}>
          <div className="mb-1 text-xs text-text-secondary">{t("settings.mcpWizardCodexStep")}</div>
          <WizardCode text={codexConfig} />
          <div className="mb-1 mt-2 text-xs text-text-secondary">{t("settings.mcpWizardCodexHook")}</div>
          <WizardCode text={callHint} />
        </WizardStep>

        <WizardStep n={2} title={t("settings.mcpWizardClaude")}>
          <div className="mb-1 text-xs text-text-secondary">{t("settings.mcpWizardClaudeStep")}</div>
          <WizardCode text={claudeCmd} />
          <div className="mb-1 mt-2 text-xs text-text-secondary">{t("settings.mcpWizardClaudeHook")}</div>
          <WizardCode text={callHint} />
        </WizardStep>

        <WizardStep n={3} title={t("settings.mcpWizardVerify")}>
          <div className="mb-1 text-xs text-text-secondary">{t("settings.mcpWizardVerifyStep")}</div>
          <WizardCode text={verifyCmd} />
        </WizardStep>

        <WizardStep n={4} title={t("settings.mcpWizardUse")}>
          <div className="text-xs text-text-secondary">{t("settings.mcpWizardUseStep")}</div>
        </WizardStep>
      </DialogBody>
      <DialogFooter>
        <Button size="sm" variant="outline" onClick={onClose}>{t("settings.mcpWizardClose")}</Button>
      </DialogFooter>
    </DialogFrame>
  );
}

function WizardStep({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="mb-5 grid grid-cols-[2rem_minmax(0,1fr)]">
      <span className="sr-step__order">{n}</span>
      <div>
        <h3 className="mb-1.5 font-semibold">{title}</h3>
        {children}
      </div>
    </div>
  );
}

function WizardCode({ text }: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };
  return (
    <div className="relative">
      <pre className="sr-code overflow-x-auto whitespace-pre-wrap break-all pr-10 font-mono text-xs leading-relaxed text-text-primary">
        {text}
      </pre>
      <button
        onClick={copy}
        className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-[7px] text-text-secondary hover:bg-surface-hover hover:text-text-primary"
        title={t("common.copy")}
        aria-label={t("common.copy")}
      >
        {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      </button>
    </div>
  );
}

/** 导出配置弹窗：先选「是否含密钥」，含则要求设口令并二次确认。 */
function ExportDialog({
  onClose,
  t,
}: {
  onClose: () => void;
  t: (k: string, vars?: Record<string, string | number>) => string;
}) {
  const showToast = useStore((s) => s.showToast);
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // 只在「有 Key 的密钥解不出被跳过」时置位。这种情况**不能只弹 toast**——toast 会自己消失，
  // 用户很可能带着一份缺条目的文件离开源机器，到新机器才发现。故留在弹窗里等用户确认。
  const [skipped, setSkipped] = useState<ExportOutcome | null>(null);

  // 口令校验只在勾了「含密钥」时生效。8 位下限是个务实底线：这层的真实保护来自
  // Argon2id 的派生成本，但太短的口令依然挡不住字典攻击。
  const pwProblem = !includeSecrets
    ? null
    : pw.length < 8
      ? t("backup.passwordTooShort")
      : pw !== pw2
        ? t("backup.passwordMismatch")
        : null;

  const run = async () => {
    if (pwProblem) return setErr(pwProblem);
    setBusy(true);
    setErr(null);
    try {
      const out = await api.exportConfig(includeSecrets ? pw : undefined);
      if (!out) return onClose(); // 用户取消选文件，不算失败
      if (out.undecryptable > 0) {
        // 文件已经写成功了，只是少了几条密钥。停在弹窗上把这事说清楚。
        setSkipped(out);
        setBusy(false);
        return;
      }
      showToast("success", t("backup.exportDone", { path: out.path }));
      onClose();
    } catch (e) {
      setErr(String((e as Error)?.message ?? e));
      setBusy(false);
    }
  };

  // 导出成功但有条目被跳过：单独一屏，必须用户点掉才走。
  if (skipped) {
    return (
      <ModalShell title={t("backup.exportTitle")} onClose={onClose}>
        <p className="break-all font-mono text-xs text-text-secondary">{skipped.path}</p>
        <InlineAlert tone="warning">{t("backup.exportSkipped", { n: skipped.undecryptable })}</InlineAlert>
        <div className="flex justify-end pt-1">
          <Button size="sm" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell title={t("backup.exportTitle")} onClose={onClose} busy={busy}>
      <label className="flex cursor-pointer items-start gap-2.5">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={includeSecrets}
          onChange={(e) => setIncludeSecrets(e.target.checked)}
        />
        <div>
          <div className="text-sm text-text-primary">{t("backup.includeSecrets")}</div>
          <div className="mt-0.5 text-xs leading-relaxed text-text-secondary">
            {t("backup.includeSecretsDesc")}
          </div>
        </div>
      </label>

      {includeSecrets ? (
        <div className="space-y-2">
          <input
            type="password"
            className={pwInputCls}
            placeholder={t("backup.exportPassword")}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoFocus
          />
          <input
            type="password"
            className={pwInputCls}
            placeholder={t("backup.exportPasswordAgain")}
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
          />
          <InlineAlert tone="warning">{t("backup.passwordLostWarning")}</InlineAlert>
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-text-secondary">{t("backup.noSecretsHint")}</p>
      )}

      <InlineAlert tone="warning">{t("backup.legacyExportWarning")}</InlineAlert>

      {/* 口令校验提示常驻渲染：只把它塞进 disabled 判据的话，用户只看到一个灰掉的按钮，
          界面上一个字都不说为什么（「至少 8 位」这个约束也无从得知）。开始输入后才显示，
          避免刚打开弹窗就报红。 */}
      {includeSecrets && pwProblem && (pw.length > 0 || pw2.length > 0) && (
        <div className="text-xs leading-relaxed text-warning">{pwProblem}</div>
      )}

      {err && (
        <InlineAlert tone="danger" className="whitespace-pre-line">{err}</InlineAlert>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button size="sm" onClick={() => void run()} disabled={busy || !!pwProblem}>
          {busy ? t("backup.exporting") : t("backup.exportAction")}
        </Button>
      </div>
    </ModalShell>
  );
}

/** 导入配置弹窗：展示预检结果 → 选模式 →（若含密钥）输口令 → 执行。 */
function ImportDialog({
  path,
  preview,
  onClose,
  onDone,
  t,
}: {
  path: string;
  preview: ImportPreview;
  onClose: () => void;
  onDone: () => void;
  t: (k: string, vars?: Record<string, string | number>) => string;
}) {
  const showToast = useStore((s) => s.showToast);
  const [mode, setMode] = useState<ImportMode>("merge");
  const [pw, setPw] = useState("");
  const [legacyConsent, setLegacyConsent] = useState(false);
  const [operation, setOperation] = useState<"import" | "sanitize" | null>(null);
  const busy = operation !== null;
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);

  const run = async () => {
    if (busy || preview.localConfig || (preview.unauthenticatedSecrets && !legacyConsent)) return;
    setOperation("import");
    setErr(null);
    try {
      const r = await api.applyImportConfig(path, mode, preview.hasSecrets ? pw : undefined, legacyConsent);
      setReport(r);
      showToast(
        "success",
        t("backup.importDone", {
          added: r.keysAdded,
          overwritten: r.keysOverwritten,
          removed: r.keysRemoved,
          secrets: r.secretsImported,
        }),
      );
    } catch (e) {
      // 口令错 / 文件损坏都在这里。后端已保证「失败时本机配置一点没动」。
      setErr(String((e as Error)?.message ?? e));
    } finally {
      setOperation(null);
    }
  };

  // 导入已完成：只展示结果与警告，按「完成」才刷新全局状态并关闭。
  if (report) {
    return (
      <ModalShell title={t("backup.importTitle")} onClose={onDone}>
        <InlineAlert tone="success">
          {t("backup.importDone", {
            added: report.keysAdded,
            overwritten: report.keysOverwritten,
            removed: report.keysRemoved,
            secrets: report.secretsImported,
          })}
        </InlineAlert>
        {/* 清理掉的旧密钥要明确报告（P2-3）：密钥是敏感材料，删了几条不该无声发生。 */}
        {report.secretsPruned > 0 && (
          <p className="text-xs leading-relaxed text-text-secondary">{t("backup.secretsPruned", { n: report.secretsPruned })}</p>
        )}
        {report.backupPath && (
          <div className="space-y-1.5">
            <div className="break-all font-mono text-xs text-text-secondary">
              {t("backup.backupSaved", { path: report.backupPath })}
            </div>
            {/* 备份路径原先只是显示出来，用户不知道拿它能干什么（docs/15 UX #20）。 */}
            <div className="text-xs leading-relaxed text-text-secondary">
              {t("backup.backupRestoreHint")}
            </div>
            {/* 回滚时，密钥库的备份必须并列给出并单独说明怎么用：
                secrets.enc 不是能被「导入」的格式，只能手动拷回去。
                少了这一句，用户按上面那行导回配置，会得到「Key 都回来了、密钥没了」的半截状态。 */}
            {report.secretsBackupPath && (
              <>
                <div className="break-all font-mono text-xs text-text-secondary">
                  {t("backup.secretsBackupSaved", { path: report.secretsBackupPath })}
                </div>
                <div className="text-xs leading-relaxed text-text-secondary">
                  {t("backup.secretsBackupRestoreHint")}
                </div>
              </>
            )}
          </div>
        )}
        {report.warnings.length > 0 && (
          <InlineAlert tone="warning">
            {report.warnings.map((w, i) => <p key={i}>{w}</p>)}
          </InlineAlert>
        )}
        <div className="flex justify-end pt-1">
          <Button size="sm" onClick={onDone}>
            {t("common.close")}
          </Button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell title={t("backup.importTitle")} onClose={onClose} busy={busy}>
      <BackupImportPreview
        legacyConsent={legacyConsent} onLegacyConsent={setLegacyConsent}
        path={path}
        preview={preview}
        busy={busy}
        onBusyChange={(working) => setOperation(working ? "sanitize" : null)}
        t={t}
      />

      {!preview.localConfig && <div className="space-y-2">
        <div className="font-bold">{t("backup.modeTitle")}</div>
        <ModeOption
          checked={mode === "merge"}
          onSelect={() => setMode("merge")}
          title={t("backup.modeMerge")}
          desc={t("backup.modeMergeDesc")}
          note={
            preview.conflictingKeys > 0
              ? t("backup.conflictNote", { n: preview.conflictingKeys })
              : undefined
          }
        />
        <ModeOption
          checked={mode === "replace"}
          onSelect={() => setMode("replace")}
          title={t("backup.modeReplace")}
          desc={t("backup.modeReplaceDesc")}
          note={
            preview.localOnlyKeys > 0
              ? t("backup.removeNote", { n: preview.localOnlyKeys })
              : undefined
          }
          danger
        />
      </div>}

      {/* 可疑冲突（P3-5）：id 相同但名字与地址都不同 → 极可能是历史时间戳 id 跨机碰撞，
          导入会把一条完全无关的本机 Key 换成对方的配置。必须逐条显示，
          而不是混进 conflictingKeys 那个计数里——后者与「同一条 Key 的正常更新」无法区分。 */}
      {preview.suspiciousConflicts.length > 0 && (
        <InlineAlert tone="danger">
          <p className="font-bold">{t("backup.suspiciousTitle", { n: preview.suspiciousConflicts.length })}</p>
          <p>{t("backup.suspiciousDesc")}</p>
          <ul className="mt-1.5 space-y-1">
            {preview.suspiciousConflicts.map((c) => (
              <li key={c.id} className="break-all">
                {t("backup.suspiciousRow", { local: c.localName, localUrl: c.localBaseUrl, incoming: c.incomingName, incomingUrl: c.incomingBaseUrl })}
              </li>
            ))}
          </ul>
        </InlineAlert>
      )}

      {preview.hasSecrets && (
        <input
          type="password"
          className={pwInputCls}
          placeholder={t("backup.importPassword")}
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
      )}

      {err && (
        <InlineAlert tone="danger" className="whitespace-pre-line">{err}</InlineAlert>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          {t(preview.localConfig ? "common.close" : "common.cancel")}
        </Button>
        {!preview.localConfig && <Button
          size="sm"
          onClick={() => void run()}
          disabled={busy || (preview.hasSecrets && pw.length === 0) || (preview.unauthenticatedSecrets && !legacyConsent)}
        >
          {operation === "sanitize" ? t("backup.sanitizing") : busy ? t("backup.importing") : t("backup.importAction")}
        </Button>}
      </div>
    </ModalShell>
  );
}

/** 导入模式单选项。`danger` 用于「替换」这种破坏性选项，要删掉的东西用警示色写出来。 */
function ModeOption({
  checked,
  onSelect,
  title,
  desc,
  note,
  danger,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  desc: string;
  note?: string;
  danger?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input type="radio" className="mt-1" checked={checked} onChange={onSelect} />
      <div className="min-w-0">
        <div className={checked ? "font-bold" : undefined}>{title}</div>
        <div className="mt-0.5 text-xs leading-relaxed text-text-secondary">{desc}</div>
        {note && (
          <div className={`mt-0.5 text-xs ${danger ? "font-bold text-warning" : "text-text-secondary"}`}>
            {note}
          </div>
        )}
      </div>
    </label>
  );
}

/** 备份与主口令弹窗的外壳。
 *
 *  `busy` 期间 Esc、遮罩与 X 都不响应：这两条路径的结果（导出跳过条数、迁移失败原因）只存在于
 *  弹窗组件的局部 state，组件一卸载 setState 就是 no-op，React 不报错也不提示 ——
 *  用户会带着一份缺条目的导出文件走，或以为主口令启用成功了。取消按钮本来就 disabled，
 *  遮罩与 X 必须同口径，否则「禁用」形同虚设。 */
function ModalShell({
  title,
  onClose,
  busy = false,
  children,
}: {
  title: string;
  onClose: () => void;
  /** 进行中：禁止通过遮罩/X 关闭，防止结果信息随组件卸载丢失 */
  busy?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  const titleId = useId();
  return (
    <DialogFrame ariaLabelledBy={titleId} onClose={busy ? undefined : onClose}>
      <DialogHeader>
        <h2 id={titleId} className={dialogTitle}>{title}</h2>
        <IconButton variant="ghost" label={t("common.close")} onClick={onClose} disabled={busy} icon={<X size={16} />} />
      </DialogHeader>
      <DialogBody className="space-y-3 pb-5">{children}</DialogBody>
    </DialogFrame>
  );
}

const pwInputCls = "sr-control h-9 w-full px-3 placeholder:text-text-muted";

/**
 * 主口令增强模式的四合一对话框（FR-018 可选增强）。
 *
 * 四种用途共用一个组件，因为它们的结构完全一致（收 1~2 个口令 → 调一个命令 → 报结果），
 * 分成四个组件只会把同样的错误处理、忙碌态、回车提交抄四遍。
 *
 * | kind | 收什么 | 调什么 |
 * |---|---|---|
 * | `enable` | 新口令 ×2 | `enableMasterPassword` |
 * | `disable` | 当前口令 | `disableMasterPassword` |
 * | `unlock` | 当前口令 | `unlockMasterPassword` |
 * | `change` | 旧口令 + 新口令 ×2 | `changeMasterPassword` |
 *
 * 失败**不关闭弹窗**：口令错是最常见的失败，关掉会让用户从头点起。
 */
function MasterPasswordDialog({
  kind,
  onClose,
  onDone,
  t,
}: {
  kind: "enable" | "disable" | "unlock" | "change";
  onClose: () => void;
  onDone: () => void;
  t: (k: string, vars?: Record<string, string | number>) => string;
}) {
  const showToast = useStore((s) => s.showToast);
  const [oldPw, setOldPw] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // 需要「设新口令」的两种：要二次确认 + 长度下限。
  // 8 位下限是务实底线——真正的保护来自 Argon2id 的派生成本，但太短仍挡不住字典攻击。
  const settingNew = kind === "enable" || kind === "change";
  const pwProblem = !settingNew
    ? null
    : pw.length < 8
      ? t("master.passwordTooShort")
      : pw !== pw2
        ? t("master.passwordMismatch")
        : null;
  // 提交按钮的可用判据：各 kind 需要的字段都填了、且新口令校验通过。
  const canSubmit =
    !busy &&
    !pwProblem &&
    (kind === "change" ? oldPw.length > 0 && pw.length > 0 : pw.length > 0);

  const titleKey = {
    enable: "master.enableTitle",
    disable: "master.disableTitle",
    unlock: "master.unlockTitle",
    change: "master.changeTitle",
  }[kind];
  const descKey = {
    enable: "master.enableDesc",
    disable: "master.disableDesc",
    unlock: "master.unlockDesc",
    change: "master.changeDesc",
  }[kind];
  const actionKey = {
    enable: "master.enableAction",
    disable: "master.disableAction",
    unlock: "master.unlockAction",
    change: "master.changeAction",
  }[kind];
  const busyKey = {
    enable: "master.enabling",
    disable: "master.disabling",
    unlock: "master.unlocking",
    change: "master.changing",
  }[kind];

  const run = async () => {
    if (pwProblem) return setErr(pwProblem);
    setBusy(true);
    setErr(null);
    try {
      if (kind === "unlock") {
        await api.unlockMasterPassword(pw);
        showToast("success", t("master.unlockAction"));
      } else if (kind === "enable") {
        const n = await api.enableMasterPassword(pw);
        showToast("success", t("master.enabled", { count: n }));
      } else if (kind === "disable") {
        const n = await api.disableMasterPassword(pw);
        showToast("success", t("master.disabled", { count: n }));
      } else {
        const n = await api.changeMasterPassword(oldPw, pw);
        showToast("success", t("master.changed", { count: n }));
      }
      onDone();
    } catch (e) {
      // 不关弹窗：口令错是最常见的失败，关掉等于让用户从头点一遍。
      setErr(String((e as Error)?.message ?? e));
      setBusy(false);
    }
  };

  // 回车提交：这几个弹窗都是纯口令输入，用户手不会离开键盘。
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && canSubmit) void run();
  };

  return (
    <ModalShell title={t(titleKey)} onClose={onClose} busy={busy}>
      <p className="text-xs leading-relaxed text-text-secondary">{t(descKey)}</p>

      {kind === "change" && (
        <input
          type="password"
          className={pwInputCls}
          placeholder={t("master.oldPassword")}
          value={oldPw}
          onChange={(e) => setOldPw(e.target.value)}
          onKeyDown={onKeyDown}
          autoFocus
        />
      )}

      <input
        type="password"
        className={pwInputCls}
        placeholder={t(settingNew ? "master.newPassword" : "master.password")}
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        onKeyDown={onKeyDown}
        autoFocus={kind !== "change"}
      />

      {settingNew && (
        <input
          type="password"
          className={pwInputCls}
          placeholder={t("master.newPasswordAgain")}
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
          onKeyDown={onKeyDown}
        />
      )}

      {/* 启用是不可逆风险最高的一步：忘记口令等于永久失去全部密钥，必须显式警告。 */}
      {kind === "enable" && (
        <InlineAlert tone="warning">{t("master.enableWarning")}</InlineAlert>
      )}

      {/* 口令校验提示常驻渲染，理由同导出弹窗：只塞进 disabled 判据的话，
          用户只看到一个灰掉的按钮而界面不说原因。开始输入后才显示。 */}
      {pwProblem && (pw.length > 0 || pw2.length > 0) && (
        <div className="text-xs leading-relaxed text-warning">{pwProblem}</div>
      )}

      {err && (
        <InlineAlert tone="danger" className="whitespace-pre-line">{err}</InlineAlert>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button size="sm" onClick={() => void run()} disabled={!canSubmit}>
          {busy ? t(busyKey) : t(actionKey)}
        </Button>
      </div>
    </ModalShell>
  );
}
