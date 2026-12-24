import * as React from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { Tooltip } from "@/components/ui/Tooltip";
import { HealthBadge } from "@/components/HealthBadge";
import { KeyChatButton } from "@/components/KeyChatDialog";
import { BrandIcon } from "@/components/BrandIcon";
import { STOP_TONE } from "@/components/RouteStrip";
import type { KeyTrack } from "@/lib/keyTracks";
import type { StopNote } from "@/lib/routeStops";
import { type ProviderKey, protocolLabel } from "@/types";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { cn, formatRelativeTime } from "@/lib/utils";
import { balanceFingerprint, formatBalanceAmount, usedPercent } from "@/lib/balance";
import { usePolling } from "@/lib/usePolling";
import { openExternalUrl } from "@/lib/openExternal";
import { useT } from "@/lib/useT";
import { ChevronUp, ChevronDown, GripVertical, RefreshCw, Pencil, Copy, Trash2 } from "lucide-react";

/** 排序三个小图标的统一点击范围（24×24）。 */
const ORDER_BUTTON =
  "flex h-6 w-6 items-center justify-center text-text-muted hover:bg-surface-hover hover:text-text-primary disabled:invisible";
/** 指针在这一行上、或键盘焦点在这一行里时才显出来，平时不占注意力。 */
const ON_ROW = "opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100";
/** 收起时最多列几个模型。 */
const MODELS_SHOWN = 3;

/**
 * 列表里的一条厂商 Key（FR-001/003/006/010/011）：左边一段线路，右边是名字、地址、模型和操作。
 *
 * **用 memo 包住（PERF-2）**：CategoryPage 每 5s 轮询一次 `listKeys`，日志页每 2s 刷 events。
 * 一份分类下有 N 张卡片，无 memo 时每次轮询都要把 N 张全部重渲染一遍（含 Tooltip、
 * 徽标、Switch 全套子树），而绝大多数轮询的返回内容与上次完全一致。
 *
 * 这个 memo **依赖 store 侧的 `reuseUnchanged`**：IPC 每次都返回全新对象，
 * 若不在 store 里复用未变对象，`prevProps.k === nextProps.k` 恒为 false、memo 恒失效
 * （实测确认过：轮询后 k 引用必变而内容全等）。两者必须成对存在，改一处要想到另一处。
 */
export const KeyCard = React.memo(function KeyCard({ k, onEdit, onDuplicate, isFirst, isLast, isRoutingPrimary, rail, lit, blocked, moving, note, noteTone, onDragHandleDown, dragging, dropBefore }: {
  k: ProviderKey;
  onEdit: (k: ProviderKey) => void;
  /**
   * 「复制这条 Key 的配置」。与 `onEdit` 同样必须由父级用 `useCallback` 包稳 ——
   * 本组件是 `memo`，每次父级重渲染都造新函数的话浅比较在这一项上就失败，N 张卡片全量重渲染
   * （见文件头那段注释）。
   */
  onDuplicate: (k: ProviderKey) => void;
  isFirst: boolean;
  isLast: boolean;
  /**
   * 这条是否为**路由意义上**的主 Key（首个启用 Key）。
   *
   * 由父级算好传入，而不是在卡片内用 `k.priority === 0` 判 —— 后者需要看到整列才能得出
   * 正确结论（priority-0 可能被禁用、也可能多条同为 0），单张卡片没有那个视野。
   * 口径与 `routingPrimaryKey` / 后端 `enabled_keys_sorted` / 状态条 / 托盘完全一致。
   */
  isRoutingPrimary: boolean;
  /**
   * 左边那段线路和名字后面那句话（见 lib/keyTracks）。拆成基本类型传：
   * 父级每次都算出一批新对象，传对象会让 memo 恒失效。
   */
  rail: KeyTrack["rail"];
  lit: KeyTrack["lit"];
  blocked: boolean;
  /** 有请求正在这条 Key 上传输。 */
  moving: boolean;
  note?: string;
  noteTone?: StopNote["tone"];
  /**
   * 拖动把手被按下。**只挂在把手上，整张卡不做 draggable** ——
   * 卡片里有开关、编辑、复制、删除、余额刷新、可点地址六个交互元素，
   * 整卡可拖会让它们全部变成「点一下就开始拖」。
   *
   * 由父级（CategoryPage）实现：它才掌握完整顺序与滚动容器，能算插入位置。
   * 必须用 `useCallback` 包稳（本组件是 `memo`，见文件头）。
   */
  onDragHandleDown: (keyId: string, e: React.PointerEvent) => void;
  /** 这一行正在被拖动（淡化，让用户看清自己在动哪一条）。 */
  dragging: boolean;
  /** 松手会插到这张卡**之前**（在卡片上沿画一条指示线）。 */
  dropBefore: boolean;
}) {
  // 细粒度订阅：KeyCard 会被渲染 N 份（每个 Key 一份），整店解构时任何无关字段变化
  // （如日志页每 2s 的 events）都会把整列卡片全部重渲染一遍。
  const toggleKey = useStore((s) => s.toggleKey);
  const deleteKey = useStore((s) => s.deleteKey);
  const checkHealth = useStore((s) => s.checkHealth);
  const loadCategory = useStore((s) => s.loadCategory);
  const moveKey = useStore((s) => s.moveKey);
  const setPrimaryKey = useStore((s) => s.setPrimaryKey);
  const vendors = useStore((s) => s.vendors);
  const t = useT();
  // Key 自己的 icon 覆盖优先于厂商的（见 ProviderKey.icon：「自定义」下多条 Key 各指不同站点，
  // 图标必须能单独设）。两者都空才退回按名字启发式猜。
  const vendorIcon = k.icon ?? vendors.find((v) => v.id === k.vendor)?.icon;
  // 就地二次确认：不用原生 confirm()（在 Tauri WebView2 里行为不可靠，会导致删除不触发）
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);
  // 确认条替换掉整排图标，拿着焦点的删除按钮随之消失：接到「取消」上，取消后再还给删除按钮。
  const deleteButton = React.useRef<HTMLButtonElement>(null);
  const cancelDelete = () => {
    // 立刻提交再聚焦：等下一帧的话，紧接着按下的键会落空，或者焦点回来时把用户刚移走的焦点抢回去。
    flushSync(() => setConfirmingDelete(false));
    deleteButton.current?.focus();
  };
  // 模型多了默认只列前几个，点「+N」展开
  const [modelsExpanded, setModelsExpanded] = React.useState(false);

  // ---- 余额（第④批）----
  // 只订阅本 Key 那一条，不订阅整张 balances 表：后者一变（任意别的 Key 查完余额）
  // 就会把这一列卡片全部重渲染，正是上面 memo 要避免的事。
  const balanceEntry = useStore((s) => s.balances[k.id]);
  const balanceBusy = useStore((s) => !!s.balanceLoading[k.id]);
  const refreshBalance = useStore((s) => s.refreshBalance);
  const showToast = useStore((s) => s.showToast);
  const balanceEnabled = !!k.balanceQuery?.enabled;
  // 站点域名根（用于「点地址在浏览器打开」）。取 origin 而非完整 baseUrl：后者带
  // `/v1` 之类 API 路径，浏览器打开多半是 404 或一段 JSON 错误；用户真正想去的是站点首页
  // （查额度/看公告/读文档）。地址不合法时为 null，此时不渲染可点链接。
  const siteOrigin = React.useMemo(() => {
    try {
      return new URL(k.baseUrl.trim()).origin;
    } catch {
      return null;
    }
  }, [k.baseUrl]);
  // 指纹进 deps：用户改了查询地址/认证方式后指纹变，这里会自动重查一次，
  // 而不是继续显示旧配置查出来的那条错误（看着像「改了没生效」）。
  const fingerprint = balanceFingerprint(k);

  // 「能不能自动打上游」的口径：启用中，**或**已勾选「允许大脑聚合使用」。
  // 后者不是顺手加的 —— 那样的 Key 正在被聚合真实调用、正在烧额度，而余额显示存在的
  // 全部意义就是别让用户看着一个过期数字。原先只认 `enabled` 的理由（「禁用常因欠费/
  // 出问题，自动请求既烧额度又可能触发限流」）在这条 Key 上已经不成立：它本来就在被打。
  // ⚠️ 健康探测仍只对 `enabled` 发（后端口径，本轮不动）—— 故这类 Key 的健康状态会停在
  // 「未知」。那是已知的不对称，写在这里免得下一个人以为是 bug。
  const canAutoQuery = k.enabled || !!k.allowInAggregate;

  React.useEffect(() => {
    // 手动点刷新按钮不受此门限制 —— 用户主动要看时仍可查。
    if (!balanceEnabled || !canAutoQuery) return;
    // 是否真的发请求由 store 判定（指纹 + TTL + 并发去重），这里只管声明「该有值」。
    // 判定逻辑放 store 而不是这里，是因为 StrictMode 下本 effect 会跑两次，
    // 只有在 store 里同步读写那面旗才拦得住重复请求。
    void refreshBalance(k.id, fingerprint);
  }, [k.id, balanceEnabled, canAutoQuery, fingerprint, refreshBalance]);

  /**
   * 余额自动轮询（对齐 cc-switch 的 `autoQueryInterval`）。
   *
   * `autoIntervalMin` 此前是**死字段**：结构里有、UI 能填、值能落盘，却没有任何代码读它
   * —— 用户设了「每 30 分钟自动查」，实际永远只在打开界面时查一次。
   *
   * 三条刻意约束：
   * 1. **`0` = 不自动查**（与字段文档一致）。`usePolling` 对 `intervalMs <= 0` 直接不起表，
   *    故这里传 0 即可，无需另加分支。
   * 2. **`force: false`**：仍然过 store 的指纹 + TTL 判定。轮询只是「到点了去问一下」，
   *    真正要不要打上游由 store 决定 —— 否则用户把间隔设成 1 分钟就是每分钟一次真实上游
   *    请求，而余额几乎不会那么快变。
   * 3. **窗口不可见时前台停表**（`usePolling` 自带）：余额查询打的是真实上游、消耗额度。
   *    ⚠️ 这条**不再等于「最小化到托盘后一次都不查」** —— 2026-08-30 起后端的余额闸门
   *    （`health::balance_gate`）会为**代理运行中的分类**在后台按同一间隔刷新，因为路由要用
   *    新鲜值判「这条 Key 是不是已经欠费」。它同样尊重 `0 = 不自动查`，所以那个设置仍然是
   *    「一个字节都不往上游发」的总开关。
   */
  const autoIntervalMs = React.useMemo(() => {
    const min = k.balanceQuery?.autoIntervalMin ?? 0;
    // 下限 1 分钟：防手填 0.x 之类的极小值把上游打爆（0 仍然表示「关闭」，见上）。
    return min > 0 ? Math.max(min, 1) * 60_000 : 0;
  }, [k.balanceQuery?.autoIntervalMin]);

  usePolling(
    // 新鲜度门槛取**间隔的 90%**而不是间隔本身：挂载即查后 queriedAt ≈ 网络延迟 L，
    // 第 1 次 tick 在 t=T 时缓存年龄 = T−L 恒小于 T —— 门槛取 T 会把每个奇数次 tick
    // 全部拦掉，实际生效周期变成配置值的 2 倍（设 30 分钟实为 1 小时，静默偏差）。
    // 留 10% 余量后 tick 时年龄 T−L > 0.9T（只要 L < 0.1T，间隔下限 1 分钟 → 余量 6s，
    // 网络往返远小于它），奇数次 tick 正常放行。后端缓存同样留了 10% 余量（get_balance_cache）。
    () => void refreshBalance(k.id, fingerprint, false, autoIntervalMs * 0.9),
    autoIntervalMs,
    balanceEnabled && canAutoQuery,
  );

  const balance = balanceEntry?.result;
  // `remaining` 必须显式判 null 才显示：后端刻意让它可缺失（查不到时不给 0），
  // 这里若写 `balance.remaining ?? 0` 就会把「取不到」渲染成「余额 0」，
  // 让用户以为额度真用光了 —— 后端为此付的代价不能在最后一步毁掉。
  const hasAmount = balance?.ok && balance.remaining != null;
  const pct = hasAmount ? usedPercent(balance.remaining!, balance.total) : null;

  // 有映射就列映射（真实模型 → 对外名），没有才列原生模型
  const models = k.mappings.length > 0
    ? k.mappings.map((m) => ({ id: m.id, text: `${m.realName} → ${m.expectedName}`, title: t("key.mappingTitle") }))
    : k.models.map((m) => ({ id: m.realName, text: m.realName, title: undefined }));
  const moreModels = models.length - MODELS_SHOWN;
  // 由实时请求连续失败引起的暂停，和健康检查无关，这句话要说清楚。
  const pausedUntil = k.health.breakerUntil && k.health.breakerUntil > Date.now() ? k.health.breakerUntil : null;

  return (
    <div className={cn("sr-key-card group", dragging && "opacity-50")}>
      {/* 插入指示线：画在这一行的**上沿**，与「插到这条之前」的语义一一对应。
          用绝对定位的细线而不是真的挪动 DOM —— 挪 DOM 会让 getBoundingClientRect
          在 pointermove 过程中不断变化，命中判定跟着抖动（后端那条注释同源）。 */}
      {dropBefore && <div aria-hidden className="absolute inset-x-0 -top-0.5 z-10 h-1 bg-primary" />}

      {/* 优先级调整（FR-010）：越靠上越优先，故障转移先用它。
          三个控件刻意并存，各自补另一个的短板：
          - **拖动把手**：跨多位一步到位（用户原话「一个一个点太麻烦了」）；
          - **上/下按钮**：键盘与辅助技术的唯一路径（拖放在屏幕阅读器下不可达），
            也是 WebView 里拖放万一出问题时的可靠退路。**不要用拖放替换它们。** */}
      <div className="flex flex-col items-center pt-[18px]">
        <Tooltip content={t("key.dragHandleHint")} side="left">
          <button
            type="button"
            aria-label={t("key.dragHandle")}
            /* `touch-none` 必需：不禁掉浏览器的默认触摸手势，pointermove 会被
               滚动/长按选择抢走，表现为「拖一下页面在滚、这一行没动」。 */
            className={`${ORDER_BUTTON} cursor-grab touch-none active:cursor-grabbing`}
            onPointerDown={(e) => onDragHandleDown(k.id, e)}
          >
            <GripVertical size={15} />
          </button>
        </Tooltip>
        <Tooltip content={t("key.moveUp")} side="left">
          <button
            type="button"
            className={cn(ORDER_BUTTON, ON_ROW)}
            aria-label={t("key.moveUp")}
            disabled={isFirst}
            onClick={() => void moveKey(k.id, "up")}
          >
            <ChevronUp size={15} />
          </button>
        </Tooltip>
        <Tooltip content={t("key.moveDown")} side="left">
          <button
            type="button"
            className={cn(ORDER_BUTTON, ON_ROW)}
            aria-label={t("key.moveDown")}
            disabled={isLast}
            onClick={() => void moveKey(k.id, "down")}
          >
            <ChevronDown size={15} />
          </button>
        </Tooltip>
      </div>

      <Track first={isFirst} enabled={k.enabled} rail={rail} lit={lit} blocked={blocked} moving={moving} />

      <div className="sr-key-card__body">
        <div className="min-w-0 space-y-1 text-xs text-text-secondary">
          <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-0.5">
            <BrandIcon hint={k.vendor} fallbackLabel={k.name} iconUrl={vendorIcon} size={20} className={k.enabled ? undefined : "opacity-60 grayscale"} />
            <span className={cn("max-w-full truncate font-label text-base font-semibold leading-6", k.enabled ? "text-text-primary" : "text-text-muted")} title={k.name}>
              {k.name}
            </span>
            {isRoutingPrimary ? (
              /* **判据是「路由意义上的主 Key」（首个启用 Key），不是 `priority === 0`。**
                 后端路由（`enabled_keys_sorted`）与状态条、托盘都用前者。用 priority===0 会在
                 两种真实场景下与实际路由不一致：
                 ① priority-0 那条被禁用 → 标记指着一条根本不进候选池的 Key，而真正在用的
                    那条没有任何标识；
                 ② 历史配置/cc-switch 导入曾让多条同为 0 → **多条同时显示「主 Key」**，
                    一个「设为主」按钮都没有，用户无法从界面判断谁是主。 */
              <span className="shrink-0 font-bold text-primary">{t("key.primary")}</span>
            ) : (
              /* 「设为主 Key」只对**已启用**的 Key 给：停用的不进候选池，设完也不会先用它。
                 与托盘「主 Key」子菜单只列启用项同一口径。 */
              k.enabled && (
                <Tooltip content={t("key.setPrimaryHint")} side="top">
                  <button
                    type="button"
                    onClick={() => void setPrimaryKey(k.id)}
                    className={cn("order-last shrink-0 underline-offset-4 hover:text-primary hover:underline", ON_ROW)}
                  >
                    {t("key.setPrimary")}
                  </button>
                </Tooltip>
              )
            )}
            {note && noteTone && (
              <RouteNote
                text={note}
                tone={noteTone}
                blocked={blocked}
                title={pausedUntil ? t("health.breakerFromLive", { time: new Date(pausedUntil).toLocaleTimeString() }) : undefined}
              />
            )}
          </div>

          {/* 地址做成可点：中转站的额度/公告/文档都在自己的站点上，用户排查
              「这个 Key 是不是欠费了」的第一动作就是去开那个域名。点的是**域名根**
              而不是完整 baseUrl —— 后者带 `/v1` 之类 API 路径，直接打开多半是 404
              或一段 JSON 错误，帮不上忙。 */}
          <div className="flex items-center gap-4">
            {siteOrigin ? (
              <Tooltip content={t("key.openSiteTip", { site: siteOrigin })}>
                <button
                  type="button"
                  onClick={() => {
                    void openExternalUrl(siteOrigin).catch((e) =>
                      showToast("error", String((e as Error)?.message ?? e)),
                    );
                  }}
                  className="min-h-6 min-w-0 truncate font-mono underline-offset-4 hover:text-primary hover:underline"
                >
                  {k.baseUrl}
                </button>
              </Tooltip>
            ) : (
              // 地址不合法（历史配置里有纯文本地址）时不给可点的假链接
              <span className="truncate font-mono leading-6" title={k.baseUrl}>{k.baseUrl}</span>
            )}
            <span className="shrink-0">{protocolLabel(k.protocol)} {t("key.protocolSuffix")}</span>
          </div>

          {models.length > 0 && (
            <div className={cn("flex flex-wrap items-center gap-x-4", k.enabled && "text-text-primary")}>
              {(modelsExpanded ? models : models.slice(0, MODELS_SHOWN)).map((m) => (
                <span key={m.id} title={m.title} className="[overflow-wrap:anywhere]">{m.text}</span>
              ))}
              {moreModels > 0 && (
                <button
                  type="button"
                  aria-expanded={modelsExpanded}
                  aria-label={modelsExpanded ? t("key.collapse") : t("key.expandModels", { n: moreModels })}
                  onClick={() => setModelsExpanded(!modelsExpanded)}
                  className="min-h-6 min-w-6 text-left tabular-nums text-text-secondary underline-offset-4 hover:text-text-primary hover:underline"
                >
                  {modelsExpanded ? t("key.collapse") : `+${moreModels}`}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-6">
            <Tooltip
              content={k.health.lastChecked ? new Date(k.health.lastChecked).toLocaleString() : t("health.unknown")}
              side="top"
            >
              {/* 健康检查和余额都给最小宽度：放得下就对齐成两列，放不下就一起换行；余额查回来时卡片也不会突然长高 */}
              <div className="flex min-h-6 min-w-64 flex-wrap items-center gap-x-3 tabular-nums">
                <span>{t("key.healthCheckLabel")}</span>
                <HealthBadge health={k.health} probeOnly />
                {k.health.latencyMs != null && (
                  // 探测失败时这个延迟只是「失败前的往返耗时」，写明，避免被读成探测成功。
                  <span>{t(k.health.status === "down" ? "health.failedAfter" : "health.latency", { ms: k.health.latencyMs })}</span>
                )}
                {k.health.lastChecked && <span>{formatRelativeTime(k.health.lastChecked, t)}</span>}
              </div>
            </Tooltip>

            {/* 余额只在这条 Key 开了余额查询时出现：没开的写一行「未配置」纯属噪音。 */}
            {balanceEnabled && (
              <div className="flex min-h-6 min-w-[22rem] flex-wrap items-center gap-x-3 tabular-nums">
                <span>{t("balance.cardLabel")}</span>
                {hasAmount ? (
                  <>
                    <span className="font-bold text-text-primary">
                      {formatBalanceAmount(balance.remaining!)} {balance.unit ?? "USD"}
                    </span>
                    {/* 总额与百分比：上游给了才显示，不硬凑分母 */}
                    {balance.total != null && (
                      <span>
                        {t("balance.ofTotal", {
                          total: formatBalanceAmount(balance.total),
                          unit: balance.unit ?? "USD",
                        })}
                      </span>
                    )}
                    {pct != null && <span>{t("balance.usedPct", { pct: String(pct) })}</span>}
                    {balance.planName && <span className="max-w-40 truncate" title={balance.planName}>{balance.planName}</span>}
                  </>
                ) : (
                  <span>{balanceBusy ? t("balance.probing") : "—"}</span>
                )}

                {/* 查询时刻 + 手动刷新。时刻要常驻显示，陈旧才是可见的 ——
                    余额默认 10 分钟才自动重查一次，不标时间用户会把旧值当当下值。 */}
                <span className="flex items-center gap-0.5">
                  {balance && (
                    <Tooltip content={new Date(balance.queriedAt).toLocaleString()} side="top">
                      <span>{formatRelativeTime(balance.queriedAt, t)}</span>
                    </Tooltip>
                  )}
                  <Tooltip content={t("balance.refresh")} side="top">
                    <button
                      type="button"
                      aria-label={t("balance.refresh")}
                      disabled={balanceBusy}
                      onClick={() => void refreshBalance(k.id, fingerprint, true)}
                      className="flex h-6 w-6 items-center justify-center text-text-muted hover:bg-surface-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <RefreshCw size={12} className={balanceBusy ? "animate-spin motion-reduce:animate-none" : ""} />
                    </button>
                  </Tooltip>
                </span>
              </div>
            )}
          </div>

          {/* 失败原因**就地如实显示**，不只放进 tooltip：查询失败时用户最需要的就是
              这句话（是 404 路径错、还是 401 密钥错、还是超时），藏起来等于没说。
              长文本截断，全文进 tooltip。 */}
          {balanceEnabled && balance && !balance.ok && balance.error && (
            <Tooltip content={balance.error} side="top">
              <div className="truncate text-danger">{balance.error}</div>
            </Tooltip>
          )}
          {/* 上游明确说「这个号不能用了」——与查询失败分开显示（用 warning 而非 danger）：
              两者处理方式完全不同（一个是改配置，一个是去充钱/换号）。 */}
          {balanceEnabled && balance?.isValid === false && (
            <div className="truncate text-warning">
              {balance.invalidMessage ?? t("balance.keyInactive")}
            </div>
          )}
        </div>

        {/* 右侧操作区 */}
        <div className="flex flex-col items-end gap-2">
          <Switch
            checked={k.enabled}
            onCheckedChange={(v) => void toggleKey(k.id, v)}
            aria-label={t("key.enableAria")}
          />
          {/* 🔴 只在「已禁用」时出现的第二个开关：`enabled` 管「进不进故障转移池」，而
              大脑聚合**不走故障转移**（按 keyId::model 精确调用）。用户禁用一条 Key 常常
              正是因为它的模型名与主 Key 不重叠、进池会让故障转移 404 —— 那条 Key 本身
              是好的、有额度的。开了它，聚合的成员/决策者/汇总者列表里就能选到它。
              启用状态下不显示：那时它本来就能参与，多一个开关只会让人以为有从属关系。
              🔴 走**专用 IPC** 而不是 upsertKey：后者是整份替换，只沿用库里的 health 与
              cachedBalance 两项，会把后端刚探测到的余额端点顶回旧值。理由全文见
              `store/key_flags.rs`；`tests/allowInAggregateWrite.test.ts` 钉住这一行。 */}
          {!k.enabled && (
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-secondary">
              <input
                type="checkbox"
                checked={!!k.allowInAggregate}
                onChange={async (e) => {
                  // 🔴 失败必须可见。本文件其余写操作都走 store action，而那些 action 一律
                  // 「回滚 + 弹 toast，禁止静默吞掉」（见 store.ts `toggleKey` 的注释）。
                  // 这里直调 IPC，同一条纪律就得自己兑现 —— 否则表现是「勾了一下、
                  // 什么也没发生」：勾选态由 `k.allowInAggregate` 驱动，重载后自己弹回去，
                  // 而用户拿不到任何线索（主口令锁定、落盘失败都会走到这里）。
                  try {
                    await api.setKeyAllowInAggregate(k.id, e.target.checked);
                  } catch (err) {
                    showToast("error", String((err as Error)?.message ?? err));
                    return;
                  }
                  await loadCategory(k.categoryId);
                }}
                className="h-3.5 w-3.5"
              />
              {t("key.allowInAggregate")}
            </label>
          )}
          {confirmingDelete ? (
            <div
              className="flex flex-wrap items-center justify-end gap-1"
              onKeyDown={(e) => {
                if (e.key === "Escape") cancelDelete();
              }}
            >
              {/* 2026-10-12 起删 Key 会连用量记录一起删（不可逆）—— 确认这一步必须说出来。 */}
              <span role="alert" className="mb-1 max-w-52 text-xs leading-relaxed text-warning">{t("usage.deleteKeyNote")}</span>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  setConfirmingDelete(false);
                  void deleteKey(k.id);
                }}
              >
                {t("common.confirmDelete")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                autoFocus
                onClick={cancelDelete}
              >
                {t("common.cancel")}
              </Button>
            </div>
          ) : (
            <div className="-mr-2 flex items-center">
              {/* 图标按钮都要 aria-label：Tooltip 只是 hover/focus 时出现的视觉层，
                  不构成无障碍名称——没有 aria-label 时屏幕阅读器只会读到一个空按钮。
                  文案与 Tooltip 内容同源，避免两处各说一套。 */}
              <Tooltip content={t("key.checkHealth")} side="top">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t("key.checkHealth")}
                  onClick={() => void checkHealth(k.id)}
                >
                  <RefreshCw size={14} />
                </Button>
              </Tooltip>
              <KeyChatButton provider={k} />
              <Tooltip content={t("common.edit")} side="top">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t("common.edit")}
                  onClick={() => onEdit(k)}
                >
                  <Pencil size={14} />
                </Button>
              </Tooltip>
              {/* 复制：同一供应商常有多个 key（不同额度/账号），而 baseUrl、协议、模型列表、
                  映射、余额查询、计费倍率全都一样 —— 用户原话「新建太麻烦了」。
                  提示的第二行必须说明「密钥要重新填」，否则用户会以为密钥也复制了，
                  保存后转发报「未配置密钥」而他不知道漏了哪一步（密钥在加密库里，
                  前端只有 hasSecret 这个布尔值，本来就拿不到明文）。 */}
              <Tooltip content={<>{t("key.duplicate")}<br />{t("key.duplicateHint")}</>} side="top">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t("key.duplicate")}
                  onClick={() => onDuplicate(k)}
                >
                  <Copy size={14} />
                </Button>
              </Tooltip>
              <Tooltip content={t("common.delete")} side="top">
                <Button
                  ref={deleteButton}
                  size="icon"
                  variant="ghost"
                  aria-label={t("common.delete")}
                  onClick={() => setConfirmingDelete(true)}
                >
                  <Trash2 size={14} />
                </Button>
              </Tooltip>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

/**
 * 这一行的线路：主线竖着往下通，斜出去的岔道通向这条 Key。画法和总览的线路图一致
 * （紫 = 请求走的路，红 = 走不通，黄 = 正在传输），意思都写在右边的文字里，所以对读屏隐藏。
 */
function Track({ first, enabled, rail, lit, blocked, moving }: {
  first: boolean;
  enabled: boolean;
  rail: KeyTrack["rail"];
  lit: KeyTrack["lit"];
  blocked: boolean;
  moving: boolean;
}) {
  const here = lit === "here";
  return (
    <div className="relative" aria-hidden="true">
      {rail === "through" && <span className={cn("absolute inset-y-0 left-1 w-2", lit === "through" ? "bg-primary" : "bg-rail")} />}
      <svg className="absolute left-0 top-0 overflow-visible" width="60" height="44">
        <g fill="none" strokeWidth="8" strokeLinejoin="round">
          {first && rail !== "none" && <path d="M8 -14 V1" className={lit === "off" ? "stroke-rail" : "stroke-primary"} />}
          {enabled && <path d="M8 0 L38 30" className="stroke-rail" />}
          {here && <path d="M8 -14 V0 L38 30" pathLength={1} className="sr-lit stroke-primary" />}
        </g>
        {blocked && <path d="M14.5 20 L28 6.5" strokeWidth="6" className="sr-stopbar stroke-danger" />}
        {enabled
          ? <circle cx="38" cy="30" r="9" strokeWidth="5" className={cn(moving ? "fill-go" : "fill-surface", blocked ? "stroke-danger" : here ? "stroke-primary" : "stroke-rail")} />
          : <circle cx="38" cy="30" r="5" strokeWidth="3" className="fill-none stroke-rail" />}
      </svg>
    </div>
  );
}

/** 名字后面那句话：现在会不会选这条 Key。刚变成走不通的那一下抖动一次，之后不再动。 */
function RouteNote({ text, tone, blocked, title }: { text: string; tone: StopNote["tone"]; blocked: boolean; title?: string }) {
  const wasBlocked = React.useRef(blocked);
  const justBlocked = blocked && !wasBlocked.current;
  React.useEffect(() => {
    wasBlocked.current = blocked;
  }, [blocked]);
  return (
    <Tooltip content={title} side="top">
      <span className={cn("tabular-nums", STOP_TONE[tone], justBlocked && "status-shake")}>{text}</span>
    </Tooltip>
  );
}
