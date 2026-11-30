import { usePolling } from "@/lib/usePolling";
import { useBackendEvent, FALLBACK_POLL_MS } from "@/lib/useBackendEvents";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/store";
import { KeyCard } from "@/components/KeyCard";
import { ProxyStatusBar } from "@/components/ProxyStatusBar";
import { Button, IconButton } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader } from "@/components/ui/DialogFrame";
import { Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/bridge";
import { useT } from "@/lib/useT";
// 与状态条共用：两份实现必然漂移，而漂移后果是「界面列出的模型后端压根没宣称过 →
// 转发时被当成客户端自己编的名字放过、静默降级」。完整理由见 modelSets.ts。
import { discoverableModels, keyExpectedSet, routingPrimaryKey } from "@/lib/modelSets";
// 鼠标拖放排序的状态机（Pointer Events）。抽成 hook 而不是写在本页里：它是一台
// 有 5 个监听器要成对拆掉的状态机，混在页面组件里必然漏掉某一条清理。
import { useKeyDrag } from "@/lib/useKeyDrag";
import type { EventLogEntry, ProviderKey } from "@/types";
import { Activity, AlertTriangle, CircleAlert, CircleCheck, GitBranch, Plus, RefreshCw, Server, ShieldCheck, X, type LucideIcon } from "lucide-react";
import { CATEGORY_ICONS } from "@/lib/categoryIcons";
import { EnvConflictBanner } from "@/components/EnvConflictBanner";
import { ActiveRequestsPanel } from "@/components/ActiveRequestsPanel";
import { RouteEmptyState } from "@/components/RouteEmptyState";

function CategoryHeroIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="sr-category-hero__icon" aria-hidden="true">
      <Icon size={22} strokeWidth={1.8} />
    </span>
  );
}

/** 分类主页：代理状态条 + 模型映射兜底提示 + Key 卡片列表 */
export function CategoryPage({ onAddKey, onEditKey, onDuplicateKey, onOpenLogs }: {
  onAddKey: () => void;
  onEditKey: (k: ProviderKey) => void;
  /** 复制一条 Key 的配置（打开预填好的编辑器，密钥留空）。 */
  onDuplicateKey: (k: ProviderKey) => void;
  /** 跳转到运行日志页（「最近失败原因」横幅的「查看详情」用）。 */
  onOpenLogs: () => void;
}) {
  // 细粒度订阅（勿改回整店解构 `useStore()`）：整店订阅会让本页在 LogsPage 每 2s
  // 刷新 events 时也全量重渲染——连同它下面的全部 KeyCard。
  const activeCategory = useStore((s) => s.activeCategory);
  const keys = useStore((s) => s.keys);
  const proxy = useStore((s) => s.proxy);
  const loading = useStore((s) => s.loading);
  const refreshCategory = useStore((s) => s.refreshCategory);
  const t = useT();
  const [gapDialogOpen, setGapDialogOpen] = useState(false);

  // 兜底轮询（UX#5）。真正的实时性由 App 层的 useBackendEvents 承担：代理启停、
  // 配置落盘、健康态翻转会被后端主动推过来、界面即时跟随。这里退成 30s 只为兜住
  // 「推送队列满被丢」与「监听注册前的窗口」两种漏网情况。
  // 窗口不可见时自动停表（见 usePolling）。挂载时 usePolling 自己会立即执行一次。
  usePolling(() => void refreshCategory(), FALLBACK_POLL_MS);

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
  const routingPrimary = useMemo(() => routingPrimaryKey(keys), [keys]);
  const enabledKeys = useMemo(() => keys.filter((key) => key.enabled), [keys]);
  const healthyKeys = useMemo(
    () => enabledKeys.filter((key) => key.health.status === "up"),
    [enabledKeys],
  );

  // 模型映射兜底检查（FR-006a）：统计启用 Key 中，各期望模型的覆盖缺口
  const gaps = useMemo(() => detectMappingGaps(keys.filter((k) => k.enabled)), [keys]);

  // 当前处于熔断中的 Key（FR-028）：breakerUntil 存在且未过期。常驻警告条的数据源。
  // 熔断是「连续失败自动暂停」的状态，必须常驻可见——否则用户看到某 Key 没被路由，
  // 却不知道它正被暂停、还以为是配置错。
  const trippedKeys = useMemo(
    () =>
      keys.filter((k) => {
        if (!k.health.breakerUntil) return false;
        return Date.now() < k.health.breakerUntil;
      }),
    [keys]
  );

  /**
   * 分类切换时作废「所有在途异步结果」的代际号。
   *
   * 为什么必须有：本页在三个分类间切换时**不会卸载**（App.tsx 对三个分类渲染的是同一个
   * `<CategoryPage>`、没给 `key`，切换只改 store 里的 activeCategory），所以：
   *
   * 1. 切换前发出的 IPC 请求会在切换**之后**才 resolve，然后把上一个分类的数据
   *    `setState` 进来——于是「Codex 刚刚转发失败」那条红色横幅会挂在 Claude CLI 页上，
   *    「桌面端被 cc-switch 接管」的警告会出现在根本没有这回事的 Codex 页上；
   * 2. 各条状态本身也不会因为换了分类而自动清空。
   *
   * 尤其阴险的是 takeover 那条：它的轮询只在「桌面端或 Codex」分类下开启，切到不查的分类后
   * 定时器就停了，**没有下一次轮询来纠正它**，那条假警告会一直挂到用户再切回为止。
   *
   * 故：切换分类时 ① 递增代际号，在途结果回来时代际对不上就丢弃；② 立即清空这些
   * 跨分类不通用的状态，不等下一次轮询（等的话最坏要顶着错误信息 5 秒）。
   */
  const genRef = useRef(0);
  const [takeover, setTakeover] = useState<string | null>(null);
  const [vaultLocked, setVaultLocked] = useState(false);
  const [recentFailure, setRecentFailure] = useState<EventLogEntry | null>(null);
  useEffect(() => {
    genRef.current += 1;
    setTakeover(null);
    setRecentFailure(null);
    // vaultLocked 刻意**不清**：密钥库锁没锁与分类无关，是全局状态，清了反而会闪一下。
    // 清空后**立即补查一次**新分类的失败横幅：它的两个数据源都不会因切分类触发
    // （usePolling 的 deps 不含分类、useBackendEvent 只在新日志时来），不补查的话
    // 新分类 5 分钟内的失败横幅最长要等 30s 兜底轮询才出现 —— 用户刚看到的失败提示
    // 来回切页后凭空消失，误以为问题已解决。gen 校验在函数内部，串台无虞。
    refreshRecentFailure();
    // refreshRecentFailure 每次渲染都是新引用，放进 deps 会让本 effect 每帧重跑；
    // 它内部只读 genRef 与 activeCategory（后者已在 deps 里），语义等价。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory]);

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
      const gen = genRef.current;
      void api
        .getToolConfigPreview(warnCategory)
        .then((p) => {
          if (gen === genRef.current) setTakeover(p.takeoverWarning ?? null);
        })
        .catch(() => {
          // 预览读不出来（路径不存在等）不影响主界面，静默即可
        });
    },
    FALLBACK_POLL_MS,
    warnCategory !== null,
  );

  // 密钥库是否锁着（主口令模式尚未解锁）。锁着时**每一次转发都会失败**，
  // 而失败原因藏在运行日志里 —— 必须在最显眼的位置常驻提示，否则用户会以为 Key 配错了。
  // 这条与分类无关（全局密钥库），故不参与代际作废。
  //
  // 锁/解锁由后端 `vault` 主题即时推送（在设置页点「立即锁定」后切回本页应已是最新），
  // 30s 轮询只作兜底。刻意留在本页而不搬进 App 层 hub：状态就在这里用，
  // 提到全局反而多一层传递。
  const refreshVault = () => {
    void api
      .getMasterPasswordState()
      .then((s) => setVaultLocked(s.enabled && s.locked))
      .catch(() => {
        // 读不到就不提示（宁可漏提示，也不要因一次 IPC 抖动弹个假警告）
      });
  };
  useBackendEvent(["vault"], refreshVault);
  usePolling(refreshVault, FALLBACK_POLL_MS);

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
   *
   * 结果要过 `genRef` 代际校验：切分类时本页不卸载，上一个分类的在途结果若直接写进来，
   * 就会把「Codex 刚失败」的红条挂到 Claude CLI 页上（详见 genRef 的注释）。
   */
  const FRESH_MS = 5 * 60 * 1000; // 5 分钟内的失败才算「最近」
  const refreshRecentFailure = () => {
    const gen = genRef.current;
    const cat = activeCategory;
    void api
      .recentFailure(cat, FRESH_MS)
      .then((ev) => {
        if (gen === genRef.current) setRecentFailure(ev);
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

  const proxyRunning = proxy?.status === "running";
  const proxyEndpoint = proxy?.port ? `127.0.0.1:${proxy.port}` : "—";

  return (
    <div className="sr-category-page flex h-full flex-col">
      <ProxyStatusBar proxy={proxy} />

      <section className="sr-category-hero" aria-labelledby="category-page-title">
        <div className="sr-category-hero__copy">
          <div className="sr-category-hero__eyebrow">
            <span className="sr-category-hero__eyebrow-mark" aria-hidden="true" />
            <span>{t("overview.signalHubHint")}</span>
          </div>
          <div className="sr-category-hero__title-row">
            <CategoryHeroIcon icon={CATEGORY_ICONS[activeCategory]} />
            <div className="min-w-0">
              <h1 id="category-page-title" className="sr-category-hero__title">
                {t(`nav.${activeCategory}`)}
              </h1>
              <Tooltip content={t("category.keyCountTip")} side="bottom">
                <p className="sr-category-hero__subtitle">
                  {t("category.keyCount", { total: keys.length, enabled: enabledKeys.length })}
                </p>
              </Tooltip>
            </div>
          </div>
        </div>

        <div className="sr-category-hero__actions">
          <div className="sr-category-hero__state" role="status" aria-live="polite">
            {proxyRunning ? <CircleCheck size={15} aria-hidden="true" /> : <CircleAlert size={15} aria-hidden="true" />}
            <span>{proxyRunning ? t("proxy.running") : t("proxy.stopped")}</span>
          </div>
          <Tooltip content={t("category.addKey")} side="left">
            <Button size="md" onClick={onAddKey} aria-label={t("category.addKey")}>
              <Plus size={16} />
              <span>{t("category.addKey")}</span>
            </Button>
          </Tooltip>
        </div>

        <div className="sr-category-hero__stats" aria-label={t("category.keyCount", { total: keys.length, enabled: enabledKeys.length })}>
          <div className="sr-category-stat">
            <span className="sr-category-stat__icon" aria-hidden="true"><Server size={15} /></span>
            <div className="min-w-0">
              <span className="sr-category-stat__label">{t("proxy.primaryKey")}</span>
              <strong className="sr-category-stat__value truncate">{routingPrimary?.name ?? t("proxy.primaryKeyNone")}</strong>
            </div>
          </div>
          <div className="sr-category-stat">
            <span className="sr-category-stat__icon" aria-hidden="true"><GitBranch size={15} /></span>
            <div className="min-w-0">
              <span className="sr-category-stat__label">{t("proxy.failoverMode", { n: enabledKeys.length })}</span>
              <strong className="sr-category-stat__value tabular-nums">{enabledKeys.length}</strong>
            </div>
          </div>
          <div className="sr-category-stat">
            <span className="sr-category-stat__icon" aria-hidden="true"><ShieldCheck size={15} /></span>
            <div className="min-w-0">
              <span className="sr-category-stat__label">{t("health.up")}</span>
              <strong className="sr-category-stat__value tabular-nums">{healthyKeys.length}/{enabledKeys.length}</strong>
            </div>
          </div>
          <div className="sr-category-stat sr-category-stat--endpoint">
            <span className="sr-category-stat__icon" aria-hidden="true"><Activity size={15} /></span>
            <div className="min-w-0">
              <span className="sr-category-stat__label">{t("proxy.copyEndpoint")}</span>
              <strong className="sr-category-stat__value font-mono text-[12px]">{proxyEndpoint}</strong>
            </div>
          </div>
        </div>
      </section>


      {/* 桌面端接入被其他工具接管（cc-switch 一被点开就整份重写 _meta.json）：
          档还在磁盘上、代理也在跑，但桌面端实际走的是别人那一档 → 表现为「接入了但不生效」。
          这是该无头案的唯一线索，故常驻在列表顶部而非只藏在预览弹窗里。 */}
      {/* 密钥库锁定：比其他警告更靠前，因为它让**全部**转发失败，不是某一项配置不完美。
          用 danger 而非 warning，且给出可执行动作。 */}
      {vaultLocked && (
        <InlineAlert tone="danger" className="mx-6 mb-2">
          {t("master.lockedBanner")}
        </InlineAlert>
      )}

      {takeover && (
        <InlineAlert tone="warning" className="mx-6 mb-2">
          {takeover}
        </InlineAlert>
      )}

      {/* 环境变量顶掉我们写的配置：与 takeover 同族（都是「接入完成但不生效」），
          故紧挨着它。只在真有 conflict 级发现时才渲染，见该组件模块头。 */}
      <EnvConflictBanner category={activeCategory} />

      {/* 最近一次转发失败（UX#11）：客户端只会显示 502/529 之类的状态码，真实原因
          （哪个 Key、鉴权还是限流）此前只藏在运行日志页里，用户得先想到去翻。
          放在 vaultLocked / takeover 之后：那两条是「全盘不可用」，这条是「刚刚失败过一次」。 */}
      {recentFailure && (
        <InlineAlert
          tone="danger"
          className="mx-6 mb-2"
          action={
            <button
              type="button"
              onClick={onOpenLogs}
              className="whitespace-nowrap font-medium underline underline-offset-2 hover:opacity-80"
            >
              {t("category.recentFailureView")}
            </button>
          }
        >
          <span className="font-medium">{t("category.recentFailure")}</span>
          <span className="ml-1 break-all">{recentFailure.detail}</span>
        </InlineAlert>
      )}

      {/* 熔断中的 Key（FR-028 常驻告警）：连续失败已自动暂停使用，其他 Key 接管。
          常驻而非一次性提示——熔断窗口最长 60s，用户切回来时若已恢复不该看到假警告，
          但若还在熔断中，必须一眼看见「这条为什么没被用」。 */}
      {trippedKeys.length > 0 && (
        /* 提示补的是横幅文字没答的那个问题：「我要做什么吗？」——答案是不用，
           倒计时结束自动恢复。没有这句，用户会去手动停用/删除那条 Key。 */
        <Tooltip content={t("category.trippedKeysTip")} side="bottom">
          <InlineAlert tone="warning" className="mx-6 mb-2">
            <span className="font-medium">{t("category.trippedKeys")}</span>
            <span className="ml-1 break-all">
              {trippedKeys.map((k) => k.name).join(t("common.listSep"))}
            </span>
          </InlineAlert>
        </Tooltip>
      )}

      {/* 映射缺口提示（FR-006a）：只保留一行精简条，明细收进弹窗，避免条目过多撑爆页面 */}
      {gaps.length > 0 && (
        <button
          type="button"
          onClick={() => setGapDialogOpen(true)}
          className="mx-6 mb-2 flex items-center gap-2 rounded-control border border-warning/30 bg-warning/8 px-3 py-2 text-left text-xs text-warning transition-colors hover:border-warning/50 hover:bg-warning/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning/40"
        >
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1 font-medium">{t("category.mappingGapSummary", { count: gaps.length })}</span>
          <span className="shrink-0 underline underline-offset-2">{t("category.mappingGapView")}</span>
        </button>
      )}

      {gapDialogOpen && (
        <MappingGapDialog gaps={gaps} onClose={() => setGapDialogOpen(false)} />
      )}

      {/* pb-24 是**底部留白**，不是为了避开某个浮动按钮。
          原注释说这里要给右下角常驻的快捷面板悬浮按钮让位 —— 那个 FAB 早已删除
          （见 App.tsx 的说明），理由已不成立。保留这段留白只是让最后一张卡片滚到底时
          不贴着窗口边缘；要改数值请按视觉效果自行决定，不必再顾虑 FAB 重叠。 */}
      {/* `drag.scrollRef` 必须挂在**这个**滚动容器上：拖到视口外时靠它自动滚动，
          不挂的话长列表里「把末尾那条拖到首位」根本走不到（首位那张卡在视口外）。 */}
      <div ref={drag.scrollRef} className="sr-category-list min-h-0 flex-1 space-y-2 overflow-y-auto px-6 pb-24">
        <div className="sr-category-list__heading">
          <div>
            <p className="sr-section-label">{t("overview.signalHubHint")}</p>
            <p className="mt-1 text-sm font-semibold text-text-primary">{t("category.keyCount", { total: keys.length, enabled: enabledKeys.length })}</p>
          </div>
          <span className="sr-category-list__route-note">
            {enabledKeys.length > 1 ? t("proxy.failoverMode", { n: enabledKeys.length }) : t("proxy.directMode")}
          </span>
        </div>
        <ActiveRequestsPanel key={activeCategory} category={activeCategory} />
        {loading && sorted.length > 0 && (
          <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-control border border-primary/15 bg-primary/8 px-3 py-2 text-xs text-primary">
            <RefreshCw size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <span>{t("common.loading")}</span>
          </div>
        )}

        {loading && sorted.length === 0 && <CategoryListSkeleton label={t("common.loading")} />}

        {!loading && sorted.length === 0 && (
          <RouteEmptyState
            title={t("category.empty")}
            description={t("category.emptyHint")}
            action={
              <Button variant="secondary" onClick={onAddKey}>
                <Plus size={16} /> {t("category.addFirst")}
              </Button>
            }
          />
        )}

        {!loading &&
          sorted.map((k, i) => (
            // 错峰进场：延迟由内联 `--i`（行序号）算，见 styles.css 的 .sr-enter。
            // 只在**挂载**时播一次 —— key 稳定，5s 轮询刷新数据不会让它重播。
            // fill-mode 是 backwards 而非 both：播完不留终态 transform，
            // 否则卡片会永久成为定位包含块，把拖拽指示线的绝对定位锚点挪走。
            <div
              key={k.id}
              ref={(el) => drag.registerCard(k.id, el)}
              className="sr-enter"
              style={{ "--i": i } as React.CSSProperties}
            >
              <KeyCard
                k={k}
                onEdit={onEditKey}
                onDuplicate={onDuplicateKey}
                isFirst={i === 0}
                isLast={i === sorted.length - 1}
                isRoutingPrimary={k.id === routingPrimaryId}
                onDragHandleDown={drag.onHandleDown}
                dragging={drag.draggingId === k.id}
                dropBefore={drag.anchorId === k.id}
              />
            </div>
          ))}
        {/* 拖到列表末尾时的指示线（锚点为 null = 放最后）。没有它，「拖到最后」这个
            完全正常的意图在界面上没有任何反馈，用户会以为拖出范围了。 */}
        {drag.draggingId && drag.anchorId === null && (
          <div aria-hidden className="h-0.5 rounded-full bg-primary" />
        )}
      </div>
    </div>
  );
}

function CategoryListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2">
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="route-card-skeleton rounded-card border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="h-9 w-9 rounded-control bg-surface-hover" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-3.5 w-40 max-w-full rounded bg-surface-hover" />
                <div className="h-2.5 w-64 max-w-full rounded bg-surface-hover" />
              </div>
            </div>
            <div className="h-8 w-20 rounded-control bg-surface-hover" />
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <div className="h-11 rounded-control bg-surface-hover" />
            <div className="h-11 rounded-control bg-surface-hover" />
            <div className="h-11 rounded-control bg-surface-hover" />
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
      onBackdropMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <DialogHeader>
        <div className="flex items-start gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-control bg-warning/12 text-warning">
            <AlertTriangle size={16} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">{t("category.mappingGapTitle")}</h2>
            <p className="mt-0.5 text-xs text-text-muted">{t("category.mappingGapHint")}</p>
          </div>
        </div>
        <IconButton
          variant="ghost"
          label={t("common.close")}
          onClick={onClose}
          className="h-8 w-8"
          icon={<X size={17} />}
        />
      </DialogHeader>
      <DialogBody className="space-y-1.5">
        {gaps.map((g) => (
          <div key={g.expected} className="rounded-control border border-warning/20 bg-warning/8 px-3 py-2 text-xs text-text-secondary">
            {t("category.mappingGapItem", { expected: g.expected, keys: g.owner })}
          </div>
        ))}
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>{t("common.close")}</Button>
      </DialogFooter>
    </DialogFrame>
  );
}
