import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/store";
import { Button, IconButton } from "@/components/ui/Button";
import { Choices } from "@/components/ui/Choices";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PageHeader } from "@/components/ui/PageHeader";
import { api } from "@/lib/bridge";
import { withShortcut } from "@/lib/shortcuts";
import { useT } from "@/lib/useT";
import { categoryRecord, ROUTING_CATEGORIES as CATEGORY_ORDER } from "@/lib/clientCategories";
import { usePolling } from "@/lib/usePolling";
import { useBackendEvent, FALLBACK_POLL_MS } from "@/lib/useBackendEvents";
import { cn, formatLatency } from "@/lib/utils";
import type { CategoryType, EventLogEntry, RequestTrace } from "@/types";
import { Check, ChevronRight, Copy, ScrollText, Search, Activity, AlertCircle, AlertTriangle, ArrowLeftRight, ArrowUpRight, Brain, KeyRound, Radio, Settings2, type LucideIcon } from "lucide-react";

/** 类型的颜色只落在图标上；要处理的几种（换了 Key、告警、错误）连文字一起变色。 */
const TYPE_META: Record<EventLogEntry["type"], { tKey: string; color: string; loud?: boolean; icon: LucideIcon }> = {
  route: { tKey: "logs.type.route", color: "text-success", icon: Radio },
  failover: { tKey: "logs.type.failover", color: "text-warning", loud: true, icon: ArrowLeftRight },
  health: { tKey: "logs.type.health", color: "text-info", icon: Activity },
  aggregate: { tKey: "logs.type.aggregate", color: "text-primary", icon: Brain },
  mcp: { tKey: "logs.type.mcp", color: "text-primary", icon: Brain },
  config: { tKey: "logs.type.config", color: "text-info", icon: Settings2 },
  error: { tKey: "logs.type.error", color: "text-danger", loud: true, icon: AlertCircle },
  warning: { tKey: "logs.type.warning", color: "text-warning", loud: true, icon: AlertTriangle },
  request: { tKey: "logs.type.request", color: "text-text-muted", icon: ArrowUpRight },
  // 后端每次启动都发一条 kind=system 的「启动自检」（lib.rs，记录本实例实际配置路径/keys 数/
  // 用户/exe，是 MSIX 平行宇宙问题的唯一判据，CLAUDE.md 明确「勿删」）。此前这里没登记它，
  // 于是走 `TYPE_META[type] ?? TYPE_META.route` 兜底 → 全项目最重要的诊断行被渲染成
  // 绿色「路由」成功，语义相反且极难找到。与 warning 那条是同一缺陷形态。
  system: { tKey: "logs.type.system", color: "text-text-muted", icon: ScrollText },
  // 余额查询成功。失败不走这里：后端按结果分流成 warning（否则失败会被埋在信息态里）。
  balance: { tKey: "logs.type.balance", color: "text-info", icon: KeyRound },
};

/** 日志分组：把事件类型归到用户可辨识的大类。
 * 「路由成功」与「故障转移」分开成两组：正常成功归 route（绿）、真正的换 Key 归 failover（橙），
 * 这样想只看故障时点 failover 组即可，不再被大量正常成功刷屏。
 * request（调用快照）归 route 组，作为路由链路的明细。 */
type LogGroup = "system" | "brain" | "route" | "failover" | "error";

const GROUP_OF: Record<EventLogEntry["type"], LogGroup> = {
  config: "system",
  health: "system",
  aggregate: "brain",
  mcp: "brain",
  route: "route",
  request: "route",
  failover: "failover",
  error: "error",
  // 配置告警（如余额查询 URL 用 {{baseUrl}} 应改 {{origin}}）归 error 组：它是需要用户处理的
  // 异常，与「路由成功」严格分开，否则会被渲染成绿色成功图标而彻底埋没（本轮审查确认的缺陷）。
  warning: "error",
  // 启动自检等系统事件归 system 组（此前靠 `?? "system"` 兜底碰巧落对，现在显式登记）。
  system: "system",
  balance: "system",
};

const GROUP_ORDER: LogGroup[] = ["system", "brain", "route", "failover", "error"];
const GROUP_ICON: Record<LogGroup, LucideIcon> = { system: Settings2, brain: Brain, route: Radio, failover: ArrowLeftRight, error: AlertCircle };

/** 首屏/每次「显示更多」渲染的条数。500 条一次性挂载会产生约 1.2 万 DOM 节点，
 *  首屏只渲染 80 条即可把插入与布局成本压到原来的六分之一左右。 */
const LOG_PAGE_SIZE = 80;

/** 运行日志 / 可观测性视图（FR-020）。合并全部分类连续展示，按「类型分组」与「来源分类」两维筛选。 */
export function LogsPage() {
  // 细粒度订阅（勿改回 `useStore()` 整店解构）：本页每 2s 刷新 events，
  // 而整店解构会让**所有**这样写的组件跟着每 2s 全量重渲染。
  const events = useStore((s) => s.events);
  const lang = useStore((s) => s.lang);
  const refreshEvents = useStore((s) => s.refreshEvents);
  const t = useT();
  // 类型分组筛选：null = 全部；否则只看某一组。
  const [filter, setFilter] = useState<LogGroup | null>(null);
  // 分类筛选：null = 全部分类；否则只看某一来源分类。与分组筛选正交。
  const [catFilter, setCatFilter] = useState<CategoryType | null>(null);
  // 搜索词（UX#10）：此前 500 条日志只能靠「类型分组 + 来源分类」两维筛选肉眼扫，
  // 排障时找一条具体记录（某个 Key、某个模型、某条错误）非常费劲。
  const [query, setQuery] = useState("");
  // 增量渲染：筛选/搜索条件变化时自动回到第一页（用 key 比较在渲染期重置，
  // 不走 effect，避免先闪一帧旧页数）。重置必须落到 state：只在 shownCount 里兜底的话，
  // 切到 B 再切回 A 时 page.key 仍是 A，旧页数会被错误恢复。
  // 新事件到达而筛选 key 不变时保留已展开的页数。
  const pageKey = `${filter ?? ""}:${catFilter ?? ""}:${query}`;
  const [page, setPage] = useState({ key: pageKey, count: LOG_PAGE_SIZE });
  if (page.key !== pageKey) setPage({ key: pageKey, count: LOG_PAGE_SIZE });
  const shownCount = page.key === pageKey ? page.count : LOG_PAGE_SIZE;

  // 实时刷新（UX#5）：改由后端在**有新事件写入时**推送，日志页收到即拉。
  // 这是全应用最密的轮询（原 2s），也是最值得改成推送的一处：空闲时降到 30s 兜底，
  // 而有流量时反而比 2s 更及时。
  //
  // 后端对 `logs` 主题限速 1500ms（见 events.rs 的 min_interval_ms）——
  // 转发热路径每次要写好几条事件，不限速的话这里会被打成比原来还高的频率，
  // 而本页对每次推送的反应是**重拉 500 条事件**。
  //
  // 走 usePolling 兜底：窗口不可见时自动停表，切回来立即补一次（见该 hook 的文档）。
  useBackendEvent(["logs"], () => void refreshEvents());
  usePolling(() => void refreshEvents(), FALLBACK_POLL_MS);

  // 计数与可见列表**一趟算完**（原先是 5 个各自遍历 events 的 useMemo：两个 Record 累加 +
  // 两个 filter().length + 一次 reverse+filter，合计 5 次全量遍历 + 2 次数组拷贝。日志每 2s
  // 刷一次、最多 500 条，没必要为几个计数把数组走 5 遍）。
  const { counts, catCounts, allByGroup, allByCat, visible } = useMemo(() => {
    const counts: Record<LogGroup, number> = { system: 0, brain: 0, route: 0, failover: 0, error: 0 };
    const catCounts = categoryRecord(() => 0);
    let allByGroup = 0;
    let allByCat = 0;
    const visible: EventLogEntry[] = [];
    // 搜索词（UX#10）：与两个筛选维度**正交叠加**——先按搜索缩小全集，再在其中做分组/分类计数，
    // 这样徽标数字始终与用户眼前看到的列表一致（否则会出现「徽标说有 20 条、列表只显示 3 条」）。
    // 500 条上限下纯前端过滤足够，不必回后端。
    const needle = query.trim().toLowerCase();
    for (const e of events) {
      // 匹配面覆盖用户实际会搜的东西：详情正文（含 Key 名、模型名、错误原因）、事件类型、分类。
      // detail 里已经拼了「Key 名 · 模型段 · 动词」，故搜 Key 名或模型名都能命中。
      const hit =
        !needle ||
        e.detail.toLowerCase().includes(needle) ||
        e.type.toLowerCase().includes(needle) ||
        e.categoryId.toLowerCase().includes(needle);
      if (!hit) continue;
      const g = GROUP_OF[e.type] ?? "system";
      const catOk = !catFilter || e.categoryId === catFilter;
      const groupOk = !filter || g === filter;
      // 交叉联动：每个维度的计数落在**另一个**维度的筛选范围内
      if (catOk) counts[g] += 1;
      if (groupOk) catCounts[e.categoryId] += 1;
      if (catOk) allByGroup += 1;
      if (groupOk) allByCat += 1;
      if (catOk && groupOk) visible.push(e);
    }
    visible.reverse(); // 最新在前（就地反转，省一次数组拷贝）
    return { counts, catCounts, allByGroup, allByCat, visible };
  }, [events, filter, catFilter, query]);
  const shown = visible.slice(0, shownCount);
  // 只列有过记录的客户端：没有记录的点了也是空列表。计数归零的当前筛选项要留着，否则没法取消它。
  const loggedCategories = useMemo(() => {
    const seen = new Set(events.map((event) => event.categoryId));
    return CATEGORY_ORDER.filter((category) => seen.has(category) || category === catFilter);
  }, [events, catFilter]);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t("logs.title")}
        description={t("logs.subtitle")}
        actions={
          <>
            {loggedCategories.length > 1 && (
              <select
                aria-label={t("logs.filter.client")}
                value={catFilter ?? ""}
                onChange={(e) => setCatFilter((e.target.value || null) as CategoryType | null)}
                className="sr-control h-9 pl-3 text-xs"
              >
                <option value="">{t("logs.filter.allCategories")} ({allByCat})</option>
                {loggedCategories.map((cat) => <option key={cat} value={cat}>{t(`nav.${cat}`)} ({catCounts[cat]})</option>)}
              </select>
            )}
            <div className="relative max-w-full">
              <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                data-page-search
                type="search"
                title={withShortcut(t("logs.searchPlaceholder"), "F")}
                aria-keyshortcuts="Control+f Meta+f"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("logs.searchPlaceholder")}
                aria-label={t("logs.searchPlaceholder")}
                className="sr-control h-9 w-72 max-w-full pl-8 pr-2.5 text-xs"
              />
            </div>
          </>
        }
        tabs={
          <Choices
            chips
            label={t("logs.filter.type")}
            value={filter ?? "all"}
            items={[
              { value: "all" as const, label: t("logs.filter.all"), count: allByGroup },
              ...GROUP_ORDER.map((g) => ({ value: g, label: t(`logs.group.${g}`), icon: GROUP_ICON[g], count: counts[g] })),
            ]}
            onChange={(next) => setFilter(next === "all" ? null : next)}
          />
        }
      />

      <div className="sr-page-body sr-scroll min-h-0 flex-1 pt-0">
        {visible.length === 0 ? (
          // 区分「真的没有事件」与「搜索没命中」：后者若也显示「还没有记录」，
          // 用户会以为日志功能坏了，而实际只是搜索词太窄。
          query.trim() ? (
            <div className="space-y-3 pt-5">
              <p>{t("logs.noMatch", { q: query.trim() })}</p>
              <Button variant="outline" size="sm" onClick={() => setQuery("")}>{t("logs.clearSearch")}</Button>
            </div>
          ) : (
            <p className="pt-5 text-text-secondary">{t(events.length ? "logs.emptyFiltered" : "logs.empty")}</p>
          )
        ) : (
          <>
            {groupByDay(shown).map((day) => (
              <section key={day.key} aria-label={day.name(lang)}>
                {/* 表头贴在滚动区顶上：翻到哪都看得到这是哪一天。 */}
                <h2 className="sticky top-0 z-[1] -mx-2.5 bg-background px-2.5 pb-1.5 pt-3.5 text-[16px] font-semibold">
                  {day.isToday && <>{t("logs.today")}<span aria-hidden className="inline-block w-2.5" /></>}
                  <span className={day.isToday ? "text-xs font-normal text-text-secondary" : undefined}>{day.name(lang)}</span>
                </h2>
                <ul className="sr-lines">
                  {day.rows.map((e) => <LogRow key={e.id} entry={e} showClient={loggedCategories.length > 1 && !catFilter} />)}
                </ul>
              </section>
            ))}
            {visible.length > shownCount && (
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => setPage({ key: pageKey, count: shownCount + LOG_PAGE_SIZE })}
              >
                {t("logs.showMore", { n: Math.min(LOG_PAGE_SIZE, visible.length - shownCount) })}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const DAY_NAME = {
  zh: new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }),
  en: new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", weekday: "long" }),
};
/** 两种语言都用 24 小时制：一列时间才对得齐。 */
const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** 按本机日期分段。只写时分秒的话，昨晚和今早的两条看不出差了一天。 */
function groupByDay(rows: EventLogEntry[]) {
  const today = new Date().toDateString();
  const days: { key: string; isToday: boolean; name: (lang: "zh" | "en") => string; rows: EventLogEntry[] }[] = [];
  for (const row of rows) {
    const date = new Date(row.ts);
    const key = date.toDateString();
    if (days[days.length - 1]?.key !== key) days.push({ key, isToday: key === today, name: (lang) => DAY_NAME[lang].format(date), rows: [] });
    days[days.length - 1].rows.push(row);
  }
  return days;
}

/** token 数的紧凑展示：≥10k 用 k 缩写，避免长数字把行挤变形。与后端 fmt_compact 同口径。 */
function fmtTokens(n: number): string {
  return n >= 10_000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

/**
 * 单条日志行。
 *
 * **用 memo 包住（PERF-1）**：本页 2s 轮询一次 `listAllEvents`，而后端事件环上限 500 条。
 * 无 memo 时每次轮询都要重渲染全部 500 行（每行含展开态 useState、若干 Badge、图标），
 * 而轮询的常态是「只在末尾追加一两条、前面几百条一字未改」。
 *
 * 同样**依赖 store 侧的 `reuseUnchanged`**：IPC 每次返回全新对象，不复用未变对象的话
 * `prevProps.entry === nextProps.entry` 恒为 false、这个 memo 就是白加的。
 *
 * 没有上虚拟滚动是**权衡后的决定**，不是遗漏：列表已按 LOG_PAGE_SIZE 增量渲染
 * （首屏只挂 80 条，点「显示更多」再追加），500 条封顶全量插入+布局实测约 27ms，
 * 而本行支持展开，展开后的高度取决于异步拉回的正文长度，变高虚拟滚动容易跳动。
 */
const LogRow = React.memo(function LogRow({ entry, showClient }: { entry: EventLogEntry; showClient: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  // 链路快照按需拉取：列表接口不带 trace 正文（每 2s 轮询 × 单条最坏 40000 字符会拖卡界面），
  // 展开时才按事件 id 单取一条。undefined = 还没取过；null = 已滚出保留窗口。
  const [trace, setTrace] = useState<RequestTrace | null | undefined>(undefined);
  const [loadingTrace, setLoadingTrace] = useState(false);
  // 缓存的这份 trace 是在 repeat 为几的时候取的。
  //
  // 为什么必须记：折叠事件**同 id 但内容会变** —— 后端 `push_event_in_memory` 在折叠时
  // 把 `detail` 和 `trace` 一起替换成最近一次的（只保留一份，避免 N 条正文堆在内存里）。
  // 本行的 trace 只在首次展开时取一次，于是同一条日志越折叠越不一致：
  // 表头显示「×7 · 最近一次 820ms」，展开的正文却还是第 1 次那份请求/响应，
  // 而界面上没有任何东西提示这两半不是同一次。排障时按住那份旧正文查，
  // 查的是一个已经不存在的现场。
  const [traceRepeat, setTraceRepeat] = useState<number | undefined>(undefined);
  const repeat = entry.repeat ?? 1;
  const meta = TYPE_META[entry.type] ?? TYPE_META.route;
  const lang = useStore((s) => s.lang);
  const textId = `log-${entry.id}`;
  // 详情里多半已经写了 Key 名，只在它被截到看不见、或压根没写时单独补上。
  const keyAt = entry.keyName ? entry.detail.indexOf(entry.keyName) : 0;
  const showKey = !!entry.keyName && (keyAt < 0 || keyAt > 40);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    // 首次展开且这条有快照 → 拉一次并缓存在本行 state 里（收起再展开不重复请求）。
    // **过期重取不在这里**：由下面那个 effect 独占，否则两处都可能发起 ——
    // setState 是异步的，`loadingTrace` 在同一轮里还是 false，会打出两个并发请求。
    if (next && entry.hasTrace && trace === undefined && !loadingTrace) {
      setLoadingTrace(true);
      const at = repeat;
      void api
        .getEventTrace(entry.id)
        .then((tr) => {
          setTrace(tr);
          setTraceRepeat(at);
        })
        .catch((e) => {
          console.error("getEventTrace failed", e);
          setTrace(null); // 取不到就按「无快照」渲染，不让展开态空着
          setTraceRepeat(at);
        })
        .finally(() => setLoadingTrace(false));
    }
  };

  // 展开着的这条又被折叠进了新的一次（repeat 变了）→ 缓存的正文已过期，就地重取。
  // 不做这一步的话，用户盯着一条展开的日志，看到 ×N 在涨、正文却纹丝不动 ——
  // 而正文其实已经不是当前那次了。`trace === undefined` 时不管（首取归 toggle）。
  useEffect(() => {
    if (!open || !entry.hasTrace || loadingTrace) return;
    if (trace === undefined || traceRepeat === repeat) return;
    setLoadingTrace(true);
    const at = repeat;
    void api
      .getEventTrace(entry.id)
      .then((tr) => {
        setTrace(tr);
        setTraceRepeat(at);
      })
      .catch(() => setTraceRepeat(at))
      .finally(() => setLoadingTrace(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repeat, open, entry.hasTrace, entry.id]);

  return (
    <li className={cn("text-[13px]", open && "bg-group", open && entry.hasTrace && "pb-4")}>
      {/* 整行都能用鼠标点开；键盘走行首那个按钮。按钮的点击会冒泡到这里，所以处理只写一份。 */}
      <div
        className="group flex cursor-pointer items-baseline gap-x-3 px-2.5 py-2.5"
        onClick={(event) => {
          // 正在拖选这一行的文字（要复制报错），不算点击。
          const selection = window.getSelection();
          if (event.detail && selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
          toggle();
        }}
      >
        <button type="button" aria-expanded={open} aria-labelledby={textId} className="self-start pt-[3px] text-text-muted group-hover:text-text-primary">
          <ChevronRight size={14} aria-hidden className={cn("transition-transform", open && "rotate-90")} />
        </button>
        <time dateTime={new Date(entry.ts).toISOString()} className="w-[3.75rem] shrink-0 text-xs tabular-nums text-text-secondary">{CLOCK.format(entry.ts)}</time>
        {showClient && <span className="w-24 shrink-0 truncate text-xs text-text-secondary" title={t(`nav.${entry.categoryId}`)}>{t(`nav.${entry.categoryId}`)}</span>}
        <span className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs", lang === "en" ? "w-[7rem]" : "w-[5.25rem]", meta.loud ? cn("font-medium", meta.color) : "text-text-secondary")}>
          <meta.icon size={14} aria-hidden className={cn("shrink-0", meta.color)} />
          <span className="self-baseline">{t(meta.tKey)}</span>
        </span>
        {/* 收起时只显示一行；展开后不截断，长报错能看全。 */}
        <span id={textId} title={open ? undefined : entry.detail} className={cn("min-w-0 flex-1", open ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "truncate")}>
          {/* 走了哪条 Key：后端按 id 回填的名字，不靠从详情里解析（FR-028 之三）。 */}
          {showKey && <span className="mr-3 font-semibold">{entry.keyName}</span>}
          {entry.detail}
        </span>
        {/* token 用量给独立位置，不只埋在详情里。合并条目上是 N 次的累计值（见后端 append_event_full）。 */}
        {entry.usage && (entry.usage.input > 0 || entry.usage.output > 0) && (
          <span
            className="shrink-0 text-xs tabular-nums text-text-secondary"
            title={t("logs.usageHint", {
              input: entry.usage.input.toLocaleString(),
              output: entry.usage.output.toLocaleString(),
              total: (entry.usage.input + entry.usage.output).toLocaleString(),
              cache: (entry.usage.cacheRead ?? 0).toLocaleString(),
            })}
          >
            ↑{fmtTokens(entry.usage.input)} ↓{fmtTokens(entry.usage.output)}
          </span>
        )}
        {/* 连续同类事件合并成一条时显示「×N」。 */}
        {repeat > 1 && <span className="shrink-0 text-xs font-semibold tabular-nums" title={t("logs.repeatHint")}>×{repeat}</span>}
      </div>

      {open && entry.hasTrace && (
        <div className="pl-9 pr-2.5">
          {loadingTrace ? (
            <p role="status" className="text-xs text-text-secondary">{t("logs.trace.loading")}</p>
          ) : trace ? (
            <TraceDetail trace={trace} />
          ) : trace === null ? (
            <p className="text-xs text-text-secondary">{t("logs.trace.evicted")}</p>
          ) : null}
        </div>
      )}
    </li>
  );
});

function TraceDetail({ trace }: { trace: RequestTrace }) {
  const t = useT();
  return (
    <div className="space-y-3 pt-1 text-xs">
      {trace.wasTruncated && <InlineAlert tone="warning">{t("logs.trace.truncatedWarning")}</InlineAlert>}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
        <Field label={t("logs.trace.key")}>{trace.keyName}</Field>
        <Field label={t("logs.trace.vendor")}>{trace.vendor}</Field>
        <Field label={t("logs.trace.protocol")}>{trace.protocol}</Field>
        <Field label={t("logs.trace.model")}>
          {trace.requestedModel === trace.realModel
            ? trace.realModel || "?"
            : `${trace.requestedModel || "?"} → ${trace.realModel}`}
        </Field>
        <Field label={t("logs.trace.url")}><span className="font-mono">{trace.url || "—"}</span></Field>
        <Field label={t("logs.trace.status")}>
          <span className={trace.ok ? "text-success" : "font-medium text-danger"}>
            {trace.status != null ? `HTTP ${trace.status}` : t("logs.trace.noResponse")}
          </span>
          <span className="ml-4 tabular-nums">{formatLatency(trace.latencyMs)}</span>
        </Field>
      </dl>
      <CodeBlock title={t("logs.trace.requestBody")} body={trace.requestBody} />
      <CodeBlock title={t("logs.trace.responseBody")} body={trace.responseBody} danger={!trace.ok} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-text-secondary">{label}</dt>
      <dd className="break-all">{children}</dd>
    </>
  );
}

function CodeBlock({ title, body, danger }: { title: string; body: string; danger?: boolean }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(body).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-text-secondary">{title}</span>
        <IconButton
          variant="ghost"
          label={t("logs.trace.copy")}
          onClick={copy}
          icon={copied ? <Check size={14} /> : <Copy size={14} />}
        />
      </div>
      <pre className={cn("sr-code max-h-72 overflow-auto font-mono leading-relaxed", danger && "text-danger")}>
        {body || "—"}
      </pre>
    </div>
  );
}
