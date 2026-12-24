import { usePolling } from "@/lib/usePolling";
import { useBackendEvent, FALLBACK_POLL_MS } from "@/lib/useBackendEvents";
import { useMemo, useRef, useState } from "react";
import { useStore } from "@/store";
import { useProxyStates } from "@/lib/proxyStates";
import { KeyCard } from "@/components/KeyCard";
import { ProxyStatusBar } from "@/components/ProxyStatusBar";
import { AgentConfigPanel } from "@/components/AgentConfigPanel";
import { isAgentCategory } from "@/lib/clientCategories";
import { Button, IconButton } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader, dialogTitle } from "@/components/ui/DialogFrame";
import { Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/bridge";
import { withShortcut } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/useT";
// 与状态条共用：两份实现必然漂移，而漂移后果是「界面列出的模型后端压根没宣称过 →
// 转发时被当成客户端自己编的名字放过、静默降级」。完整理由见 modelSets.ts。
import { discoverableModels, keyExpectedSet, routingPrimaryKey } from "@/lib/modelSets";
// 鼠标拖放排序的状态机（Pointer Events）。抽成 hook 而不是写在本页里：它是一台
// 有 5 个监听器要成对拆掉的状态机，混在页面组件里必然漏掉某一条清理。
import { useKeyDrag } from "@/lib/useKeyDrag";
import type { CategoryType, EventLogEntry, ProviderKey } from "@/types";
import { Plus, X } from "lucide-react";
import { CATEGORY_ICONS } from "@/lib/categoryIcons";
import { keyTracks } from "@/lib/keyTracks";
import { useNow } from "@/lib/useNow";
import { useRoutingOverview } from "@/lib/useRoutingOverview";
import { CategoryNotices, type CategoryNotice } from "@/components/CategoryNotices";
import { EnvConflictDetails, useEnvConflicts } from "@/components/EnvConflictBanner";
import { ActiveRequestsPanel } from "@/components/ActiveRequestsPanel";
import { RouteEmptyState } from "@/components/RouteEmptyState";

/** 客户端页：页头写清开没开、先走哪条 Key，下面是提醒和按使用顺序排的 Key。 */
interface CategoryPageProps {
  onAddKey: () => void;
  onEditKey: (k: ProviderKey) => void;
  /** 复制一条 Key 的配置（打开预填好的编辑器，密钥留空）。 */
  onDuplicateKey: (k: ProviderKey) => void;
  /** 跳转到运行日志页（「最近失败原因」横幅的「查看详情」用）。 */
  onOpenLogs: () => void;
}

export function CategoryPage(props: CategoryPageProps) {
  const activeCategory = useStore((state) => state.activeCategory);
  const [vaultLocked, setVaultLocked] = useState(false);
  const vaultRead = useRef(0);
  const refreshVault = () => {
    const request = ++vaultRead.current;
    void api.getMasterPasswordState().then((state) => {
      if (request === vaultRead.current) setVaultLocked(state.enabled && state.locked);
    }).catch(() => {});
  };
  useBackendEvent(["vault"], refreshVault);
  usePolling(refreshVault, FALLBACK_POLL_MS);

  return <ClientPage key={activeCategory} activeCategory={activeCategory} vaultLocked={vaultLocked} {...props} />;
}

function ClientPage({ activeCategory, vaultLocked, onAddKey, onEditKey, onDuplicateKey, onOpenLogs }: CategoryPageProps & {
  activeCategory: CategoryType;
  vaultLocked: boolean;
}) {
  // 细粒度订阅（勿改回整店解构 `useStore()`）：整店订阅会让本页在 LogsPage 每 2s
  // 刷新 events 时也全量重渲染——连同它下面的全部 KeyCard。
  const keys = useStore((s) => s.keys);
  const proxy = useProxyStates((states) => states[activeCategory] ?? null);
  const loading = useStore((s) => s.loading);
  const keyLoadError = useStore((s) => s.keyLoadError);
  const refreshCategory = useStore((s) => s.refreshCategory);
  const t = useT();
  const [gapDialogOpen, setGapDialogOpen] = useState(false);

  // 排序：按优先级
  const sorted = useMemo(
    () => [...keys].sort((a, b) => a.priority - b.priority),
    [keys]
  );

  const drag = useKeyDrag(sorted.map((k) => k.id));

  // 路由意义上的主 Key（首个**启用** Key）—— 与后端 `enabled_keys_sorted`、状态条、
  // 托盘同口径。卡片徽标据此画，而不是各自用 `priority === 0`：那个判据在
  // 「priority-0 被禁用」与「多条同为 0」（历史配置/cc-switch 导入）时会与实际路由不符。
  const routingPrimaryId = useMemo(() => routingPrimaryKey(keys)?.id, [keys]);
  const enabledKeys = useMemo(() => keys.filter((key) => key.enabled), [keys]);
  const healthyKeys = useMemo(
    () => enabledKeys.filter((key) => key.health.status === "up"),
    [enabledKeys],
  );

  // 只把**明确连不上**的算进去。没检查过的、正在检查的不算：健康检查与路由是刻意分离的
  // （见 health::is_candidate：真实流量才是可用性裁判），算进去的话刚加完 Key 就会报红。
  const downCount = enabledKeys.filter((key) => key.health.status === "down").length;
  const allDown = downCount > 0 && downCount === enabledKeys.length;

  // 模型映射兜底检查（FR-006a）：统计启用 Key 中，各期望模型的覆盖缺口
  const gaps = useMemo(() => detectMappingGaps(keys.filter((k) => k.enabled)), [keys]);

  // 暂停中的 Key（FR-028）：连续失败自动暂停，必须常驻可见，否则用户看到某条 Key 没被用到，
  // 会以为是自己配错了。有暂停的时候每秒走一格，倒计时结束的那一刻线路就改回来。
  const now = useNow(keys.some((k) => (k.health.breakerUntil ?? 0) > Date.now()));
  const trippedKeys = keys.filter((k) => (k.health.breakerUntil ?? 0) > now);

  // 每条 Key 现在走不走得通：限流、余额、正在传输只有后端知道，和总览用同一份数据、同一套判断。
  const { data: overview, activeRoutes } = useRoutingOverview();
  const row = overview?.categories.find((item) => item.categoryId === activeCategory);
  const tracks = keyTracks(sorted, row, { running: proxy?.status === "running", vaultLocked, now }, t);

  const warningRead = useRef(0);
  const failureRead = useRef(0);
  const [takeover, setTakeover] = useState<string | null>(null);
  const [recentFailure, setRecentFailure] = useState<EventLogEntry | null>(null);

  // 桌面端接入是否已被其他工具接管（cc-switch 重写 _meta.json）。
  //
  // **这条只能轮询**（UX#5 的另一个例外）：判据是**外部文件**被别的程序改写，
  // 后端不知道它何时变，除非加一套文件监视 —— 那是另一套机制，而接管是低频事件。
  //
  // 拉长到 30s 不会让用户等：`usePolling` 有「窗口重新可见时立即补一次」的语义，
  // 而这里的真实场景恰恰是「用户切到 cc-switch 点了一下，再切回 SynaRoute」——
  // 切回来那一刻就会刷新，根本走不到周期。
  // 常驻风险告警的轮询目标：桌面端查「被 cc-switch 接管」，Codex 查「接入漂移」。
  //
  // Codex 那条同样必需（真机 401 事故）：Codex 桌面端 App 拥有 config.toml，会在接入**之后**
  // 重写它并可能覆盖掉我们的 provider 配置。那时 apply 早已返回成功，只有常驻检测能发现 ——
  // 否则用户看到的是「Incorrect API key provided: synarout***roxy」打向 api.openai.com，
  // 被引向「我的 OpenAI 密钥填错了」这个完全错误的方向。
  //
  // Claude CLI 不查：它读的是 settings.json 里的 env 变量，没有「provider 表被冲掉」这回事。
  const warnCategory =
    activeCategory === "claude-desktop" || activeCategory === "codex" ? activeCategory : null;
  usePolling(
    () => {
      if (!warnCategory) return;
      const request = ++warningRead.current;
      void api
        .getToolConfigPreview(warnCategory)
        .then((p) => {
          if (request === warningRead.current) setTakeover(p.takeoverWarning ?? null);
        })
        .catch(() => {
          // 预览读不出来（路径不存在等）不影响主界面，静默即可
        });
    },
    FALLBACK_POLL_MS,
    warnCategory !== null,
    proxy?.status,
  );

  /**
   * 最近一次转发失败（UX#11）。
   *
   * 为什么要常驻在这里：转发失败时用户在客户端只看到 502/529 之类的状态码，
   * 而真实原因（哪个 Key、什么错、是鉴权还是限流）藏在运行日志页里——用户得先想到去翻日志。
   * 这条把它提到最显眼的位置，与上面 vaultLocked / takeover 两条警告同一模式
   * （那个模式已被证明好用）。
   *
   * **为什么走后端 `recentFailure` 而不在前端遍历 `events`**：分类刷新不读取事件日志。
   * events 仅由运行日志页按需增量同步，分类页不能依赖它判断最新失败。
   * 后端这个命令只返回**一条**已剥离 trace 的事件，代价可忽略。
   */
  const FRESH_MS = 5 * 60 * 1000; // 5 分钟内的失败才算「最近」
  const refreshRecentFailure = () => {
    const request = ++failureRead.current;
    void api
      .recentFailure(activeCategory, FRESH_MS)
      .then((ev) => {
        if (request === failureRead.current) setRecentFailure(ev);
      })
      .catch(() => {
        // 读不到就不提示（宁可漏提示，也不要因一次 IPC 抖动弹个假警告）
      });
  };
  // 订阅 `logs`：转发失败会写事件，所以这条横幅要跟着日志走而不是跟着配置走。
  // 后端已对 logs 主题限速 1500ms（见 events.rs 的 min_interval_ms），
  // 密集失败时不会把这个查询打成高频。
  useBackendEvent(["logs"], refreshRecentFailure);
  usePolling(refreshRecentFailure, FALLBACK_POLL_MS);

  const env = useEnvConflicts(isAgentCategory(activeCategory) ? null : activeCategory);

  // 提醒按「离接入不生效有多近」排：前两条说明请求可能根本没走到这里。
  const notices: CategoryNotice[] = [];
  // 桌面端接入被其他工具接管（cc-switch 一被点开就整份重写 _meta.json）、Codex 接入漂移：
  // 档还在磁盘上、代理也在跑，但客户端实际走的是别处 → 表现为「接入了但不生效」。
  // 这是该无头案的唯一线索，故常驻在列表顶部而非只藏在预览弹窗里。
  if (takeover) {
    notices.push({ id: "takeover", tone: "warning", title: t("category.noticeTakeover"), hint: takeover, body: <p>{takeover}</p> });
  }
  // 环境变量顶掉我们写的配置：与上一条同族（都是「接入完成但不生效」）。只报 conflict 级，见该组件模块头。
  if (env.found.length > 0 || env.note) {
    notices.push({
      id: "env",
      tone: "warning",
      title: env.found.length > 0 ? t("env.title", { n: env.found.length }) : t("env.resultTitle"),
      body: <EnvConflictDetails env={env} />,
    });
  }
  // 最近一次转发失败（UX#11）：客户端只会显示 502/529 之类的状态码，真实原因
  // （哪个 Key、鉴权还是限流）此前只藏在运行日志页里，用户得先想到去翻。
  if (recentFailure) {
    notices.push({
      id: "failure",
      tone: "danger",
      title: t("category.noticeFailure"),
      hint: recentFailure.detail,
      body: (
        <>
          <p>{recentFailure.detail}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={onOpenLogs}>{t("category.recentFailureView")}</Button>
        </>
      ),
    });
  }
  // 熔断中的 Key（FR-028 常驻告警）：连续失败已自动暂停使用，其他 Key 接管。
  // 说明里要答「我要做什么吗？」——不用，倒计时结束自动恢复。没有这句，用户会去手动停用/删除那条 Key。
  if (trippedKeys.length > 0) {
    const names = trippedKeys.map((k) => k.name).join(t("common.listSep"));
    notices.push({
      id: "tripped",
      tone: "warning",
      title: t("category.noticeTripped", { n: trippedKeys.length }),
      hint: names,
      body: (
        <>
          <p>{names}</p>
          <p className="mt-1 text-text-secondary">{t("category.trippedKeysTip")}</p>
        </>
      ),
    });
  }
  // 映射缺口提示（FR-006a）：明细在弹窗里，避免条目过多撑爆页面。
  if (gaps.length > 0) {
    notices.push({
      id: "gaps",
      tone: "warning",
      title: t("category.mappingGapSummary", { count: gaps.length }),
      body: <Button size="sm" variant="outline" onClick={() => setGapDialogOpen(true)}>{t("category.mappingGapView")}</Button>,
    });
  }

  const order = enabledKeys.length > 1 ? "many" : enabledKeys.length === 1 ? "single" : "none";
  const Icon = CATEGORY_ICONS[activeCategory];
  return (
    <div className="flex h-full flex-col">
      <section aria-labelledby="category-page-title" className="sr-client-head">
        <header className="flex items-center gap-4">
          <span aria-hidden className="sr-app-tile h-14 w-14"><Icon size={34} /></span>
          <div className="min-w-0 flex-1">
            <h1 id="category-page-title" className="sr-title">{t(`nav.${activeCategory}`)}</h1>
            {keys.length > 0 && (
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-text-secondary">
                <Tooltip content={t("category.keyCountTip")} side="bottom">
                  <span className="inline-flex flex-wrap gap-x-3">
                    <span>{t("category.keyCount", { total: keys.length, enabled: enabledKeys.length })}</span>
                    {enabledKeys.length > 0 && downCount === 0 && <span>{t("category.healthyCount", { n: healthyKeys.length })}</span>}
                  </span>
                </Tooltip>
                {/* 健康检查连不上：在页头就看得见，不用进列表找。说明里要写清它只是检查结果，
                    请求照样会试 —— 没有这句，用户会以为代理已经不能用了。 */}
                {downCount > 0 && (
                  <Tooltip content={t(allDown ? "proxy.allKeysDownTip" : "proxy.someKeysDownTip")} side="bottom">
                    <span className={cn("font-medium", allDown ? "text-danger" : "text-warning")}>
                      {allDown ? t("proxy.allKeysDown", { n: downCount }) : t("proxy.someKeysDown", { down: downCount })}
                    </span>
                  </Tooltip>
                )}
              </div>
            )}
          </div>
          <Tooltip content={withShortcut(t("category.addKey"), "N")} side="left">
            <Button data-page-add size="sm" variant={proxy?.status !== "running" && enabledKeys.length > 0 ? "outline" : "primary"} onClick={onAddKey} aria-label={t("category.addKey")} aria-keyshortcuts="Control+n Meta+n">
              <Plus size={15} aria-hidden />
              {t("category.addKey")}
            </Button>
          </Tooltip>
        </header>
        <ProxyStatusBar proxy={proxy} />
      </section>

      <div ref={drag.scrollRef} className="sr-client-scroll sr-scroll min-h-0 flex-1">
        <div className="sr-page-body space-y-2.5 pt-2.5">
          {/* 密钥库锁定：让**全部**转发失败，不是某一项配置不完美，所以不收进下面那一行。 */}
          {vaultLocked && <InlineAlert tone="danger">{t("master.lockedBanner")}</InlineAlert>}
          <div className="sr-group sr-rows">
            <CategoryNotices items={notices} />
            <ActiveRequestsPanel category={activeCategory} />
            {isAgentCategory(activeCategory) && <AgentConfigPanel category={activeCategory} port={proxy?.port ?? null} />}
          </div>

          {gapDialogOpen && (
            <MappingGapDialog gaps={gaps} onClose={() => setGapDialogOpen(false)} />
          )}

          <section aria-labelledby="category-keys-title" aria-busy={loading || undefined}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 pb-1.5 pt-3.5">
              <h2 id="category-keys-title" className="sr-section__title">{t("category.keysHeading")}</h2>
              {sorted.length > 0 && (
                <Tooltip content={t("proxy.routeModeTip")} side="left">
                  <span className="text-xs text-text-secondary">{t(`category.order.${order}`)}</span>
                </Tooltip>
              )}
            </div>

            {/* 已经有 Key 时在后台刷新，不插提示：多一行会把整列往下推，马上又弹回来 */}
            {loading && sorted.length === 0 && <KeyListPlaceholder label={t("common.loading")} />}

            {keyLoadError && (
              <InlineAlert tone="danger" className="mb-2" action={<Button variant="outline" size="sm" onClick={() => void refreshCategory()}>{t("common.retry")}</Button>}>
                {t("category.keyLoadFailed")} {keyLoadError}
              </InlineAlert>
            )}
            {!loading && !keyLoadError && sorted.length === 0 && (
              <RouteEmptyState
                title={t("category.empty")}
                description={t("category.emptyHint")}
                action={<Button onClick={onAddKey}><Plus size={15} aria-hidden />{t("category.addFirst")}</Button>}
              />
            )}

            <div className="sr-key-list" data-single={sorted.length === 1 || undefined}>
              {sorted.map((k, i) => {
                const track = tracks.get(k.id)!;
                return (
                  <div key={k.id} ref={(el) => drag.registerCard(k.id, el)}>
                    <KeyCard
                      k={k}
                      onEdit={onEditKey}
                      onDuplicate={onDuplicateKey}
                      isFirst={i === 0}
                      isLast={i === sorted.length - 1}
                      order={enabledKeys.length > 1 && k.enabled ? sorted.filter((key) => key.enabled).indexOf(k) + 1 : 0}
                      isRoutingPrimary={k.id === routingPrimaryId}
                      lit={track.lit}
                      blocked={track.blocked}
                      moving={track.lit && activeRoutes.has(activeCategory)}
                      note={track.note?.text}
                      noteTone={track.note?.tone}
                      onDragHandleDown={drag.onHandleDown}
                      dragging={drag.draggingId === k.id}
                      dropBefore={drag.anchorId === k.id}
                    />
                  </div>
                );
              })}
              {/* 拖到列表末尾时的指示线（锚点为 null = 放最后）。没有它，「拖到最后」这个
                  完全正常的意图在界面上没有任何反馈，用户会以为拖出范围了。 */}
              {drag.draggingId && drag.anchorId === null && (
                <div aria-hidden className="mx-1 h-1 rounded-full bg-primary" />
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/** 读 Key 的时候先画出几行，文字的位置留空。 */
function KeyListPlaceholder({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="sr-key-list">
      {[34, 26, 30].map((width) => (
        <div key={width} aria-hidden>
          <div className="sr-key">
            <span />
            <span className="sr-placeholder h-10 rounded-[23%]" />
            <div className="space-y-3 py-2">
              <div className="sr-placeholder" style={{ width: `${width}%` }} />
              <div className="sr-placeholder" style={{ width: `${width + 24}%` }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

interface Gap {
  expected: string;
  /** 唯一能服务它的那条 Key 的备注名（单点才会进 Gap，见 detectMappingGaps）。 */
  owner: string;
}

/**
 * 单点模型检查（FR-006a）——「哪些模型只有一条 Key 能服务」。
 *
 * 🔴 **判据两次改过，别照旧注释理解**：
 * - 交集时代：回答「哪些模型没进 /model 选择器」（补映射让它出现）。
 * - 并集之后（2026-08-31）：那些模型全都在选择器里，于是改成回答「哪些模型缺冗余」。
 * - 当天用户实报**太臃肿**后再收窄到现在这条：**只报单点**（有且仅有 1 条 Key 能服务）。
 *
 * 为什么「不是所有 Key 都能服务」是个坏判据：用户有 17 条 Key，一个模型只要 3 条缺映射
 * 就会被报出来 —— 而它还有 14 条能服务，完全不值得提醒。实测一屏十几条，全是噪音，
 * 于是真正要紧的那一条（`claude-opus-5-thinking` 只有 1 条 Key 能服务）被埋在里面。
 *
 * 单点才是值得说的：唯一服务者一熔断，后端 `reject_if_unserviceable` 就会对这个模型
 * 直接回 503（刻意不悄悄换成别的模型）。用户日志里那 88 条「当前不可用」正是这么来的。
 */
function detectMappingGaps(enabledKeys: ProviderKey[]): Gap[] {
  if (enabledKeys.length < 2) return [];
  const sets = enabledKeys.map((k) => ({ key: k, set: keyExpectedSet(k) }));
  const gaps: Gap[] = [];
  for (const expected of discoverableModels(enabledKeys)) {
    const owners = sets.filter(({ set }) => set.has(expected));
    // 有 2 条以上能服务它就已经有冗余了 —— 提醒它纯属噪音。
    if (owners.length !== 1) continue;
    gaps.push({ expected, owner: owners[0].key.name });
  }
  return gaps;
}

/** 映射缺口明细弹窗：条目多时页面顶部只留精简条，明细在此滚动查看，避免撑爆页面 */
function MappingGapDialog({ gaps, onClose }: { gaps: Gap[]; onClose: () => void }) {
  const t = useT();
  return (
    <DialogFrame
      size="md"
      ariaLabel={t("category.mappingGapTitle")}
      onClose={onClose}
    >
      <DialogHeader>
        <div className="min-w-0">
          <h2 className={dialogTitle}>{t("category.mappingGapTitle")}</h2>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary">{t("category.mappingGapHint")}</p>
        </div>
        <IconButton variant="ghost" label={t("common.close")} onClick={onClose} icon={<X size={17} />} />
      </DialogHeader>
      <DialogBody>
        <ul className="sr-rows">
          {gaps.map((g) => (
            <li key={g.expected} className="flex flex-wrap justify-between gap-x-6 py-2 text-xs">
              <span className="break-all">{g.expected}</span>
              <span className="text-text-secondary">{t("category.mappingGapItem", { keys: g.owner })}</span>
            </li>
          ))}
        </ul>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>{t("common.close")}</Button>
      </DialogFooter>
    </DialogFrame>
  );
}
