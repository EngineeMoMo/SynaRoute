import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CornerDownLeft, FolderOpen, KeyRound, Play, Plus, Search, Square, Star } from "lucide-react";
import { Kbd } from "@/components/ui/Kbd";
import type { CategoryType, ProviderKey } from "@/types";
import { readProxyState, useProxyStates } from "@/lib/proxyStates";
import { NAV_ICONS, NAV_KEYS, NAV_TINTS, NavTile, type NavKey } from "@/components/Sidebar";
import type { CategoryIcon } from "@/lib/categoryIcons";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { useT } from "@/lib/useT";
import { fuzzyMatchAny } from "@/lib/fuzzyMatch";
import { openLogDir } from "@/lib/openLogDir";
import { useModalLayer } from "@/lib/useModalLayer";
import { cn } from "@/lib/utils";
import { ROUTING_CATEGORIES as CATEGORIES } from "@/lib/clientCategories";

/** 一条候选项。`run` 返回 false 表示执行失败（调用方据此不弹成功提示）。 */
interface Item {
  id: string;
  icon: CategoryIcon;
  /** 图标小方块的底色，和侧栏一致。 */
  tint?: string;
  /** 客户端用自己的图标，不垫小方块。 */
  bare?: boolean;
  title: string;
  /** 写在右边：这条 Key、这个操作属于哪个客户端，或者代理现在的状态。 */
  subtitle?: string;
  /** 分组标题（渲染时按此聚合） */
  group: string;
  /** 参与模糊匹配的字段。靠 label 不为空的字段匹配上时，右边会写出是哪个字段。 */
  haystack: { label: string; value: string }[];
  run: () => void | Promise<void>;
}

interface Props {
  onClose: () => void;
  onNavigate: (key: NavKey) => void;
  onEditKey: (k: ProviderKey) => void;
  onAddKey: () => void;
}

/**
 * 全局命令面板（UX#7，Ctrl/Cmd+K）。
 *
 * **零新增依赖**：本项目是桌面应用、包体积敏感，且 UI 组件全是自建的。
 * 也刻意**不复用 Combobox** —— 那个组件的 typing/shownValue 双态语义是为「可编辑值字段」
 * 设计的（值即文本），而命令面板的查询串与选中项之间没有值绑定关系。硬合并会同时弄脏
 * 映射下拉与兜底模型下拉这两个已经稳定的场景。
 *
 */
export function CommandPalette({ onClose, onNavigate, onEditKey, onAddKey }: Props) {
  const t = useT();
  const showToast = useStore((s) => s.showToast);
  const setPrimaryKey = useStore((s) => s.setPrimaryKey);
  const startProxy = useStore((s) => s.startProxy);
  const stopProxy = useStore((s) => s.stopProxy);

  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [allKeys, setAllKeys] = useState<{ cat: CategoryType; keys: ProviderKey[] }[]>([]);
  const proxies = useProxyStates();
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /**
   * 上一次**真实**的鼠标位置，用于识别「鼠标其实没动」的伪 mousemove。
   *
   * 不加这道判断会有一个很难描述的抖动 bug：键盘 ↑↓ 会触发 `scrollIntoView` 滚动列表，
   * 滚动让另一行移动到静止的鼠标指针**下方**，浏览器据此派发一个 mousemove ——
   * 于是 `onMouseMove` 把 cursor 改成鼠标下那一行，**键盘选择被鼠标抢走**。
   * 表现为连按方向键时选中项乱跳、按住不放时来回抖，而用户的鼠标根本没碰。
   *
   * 判据是坐标：伪 mousemove 的 clientX/clientY 与上次完全相同，直接忽略。
   */
  const lastMouse = useRef<{ x: number; y: number } | null>(null);

  // 面板是条件渲染的（`{paletteOpen && <CommandPalette/>}`），所以这个 effect
  // 天然等价于「每次打开刷新一次」，不需要额外的 open 依赖。
  useEffect(() => {
    let alive = true;
    void Promise.allSettled(CATEGORIES.map(readProxyState));
    void (async () => {
      // 必须 allSettled 而不是 all：一个分类读失败就整块空白，
      // 与 store.loadCategory 的既有容错口径也不一致（那边是单分类失败不影响其余）。
      const keyResults = await Promise.allSettled(CATEGORIES.map((c) => api.listKeys(c)));
      if (!alive) return;
      setAllKeys(
        CATEGORIES.map((cat, i) => {
          // 先存局部变量再判 status —— 不能写成 `keyResults[i].status === "fulfilled"
          // ? keyResults[i].value : []`：那样两次索引在 TS 看来是两个不同的表达式，
          // 类型收窄不生效，`.value` 在联合类型 `PromiseSettledResult` 上压根不存在
          //（实测：临时开 `noUncheckedIndexedAccess` 时报 TS2339）。运行时没问题，
          // 但同一个函数里下面那段已经是正确写法，两种写法并存迟早被抄错的那一种带走。
          const r = keyResults[i];
          return { cat, keys: r?.status === "fulfilled" ? r.value : [] };
        }),
      );
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 面板里只有输入框一个可聚焦元素（候选行是 role="option" 的 div），故打开即聚焦它、
  // Tab 停在它上面，都由共用规则完成。
  useModalLayer(panelRef, onClose);

  /** 执行一个动作：先关面板（让界面立刻有反应），再跑。 */
  const exec = (fn: () => void | Promise<void>) => {
    onClose();
    void Promise.resolve(fn()).catch((e) => {
      showToast("error", String((e as Error)?.message ?? e));
    });
  };

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    // 操作先攒着，最后接在 Key 后面：边遍历 Key 边插的话，两组会混在一起。
    const actions: Item[] = [];

    // ---- 跳页 ----
    for (const key of NAV_KEYS) {
      out.push({
        id: `nav:${key}`,
        icon: NAV_ICONS[key],
        tint: NAV_TINTS[key],
        bare: !NAV_TINTS[key],
        title: t(`nav.${key}`),
        group: t("palette.groupNav"),
        haystack: [{ label: "", value: t(`nav.${key}`) }],
        run: () => onNavigate(key),
      });
    }

    // ---- Key：跨三分类，可搜备注名 / 厂商 / 模型名 ----
    for (const { cat, keys } of allKeys) {
      for (const k of keys) {
        const models = k.models.map((m) => m.realName);
        const outward = k.mappings.map((m) => m.expectedName).filter(Boolean);
        out.push({
          id: `key:${k.id}`,
          icon: KeyRound,
          title: k.name,
          // 不同客户端下的 Key 常常同名
          subtitle: t(`nav.${cat}`),
          group: t("palette.groupKeys"),
          haystack: [
            { label: "", value: k.name },
            { label: t("palette.fieldVendor"), value: k.vendor },
            ...models.map((m) => ({ label: t("palette.fieldModel"), value: m })),
            ...outward.map((m) => ({ label: t("palette.fieldOutward"), value: m })),
          ],
          run: () => onEditKey(k),
        });

        // 切主 Key：只对**启用**的 Key 提供（禁用的不进候选池，设为主毫无意义）
        if (k.enabled) {
          actions.push({
            id: `primary:${k.id}`,
            icon: Star,
            title: t("palette.setPrimary", { name: k.name }),
            subtitle: t(`nav.${cat}`),
            group: t("palette.groupActions"),
            haystack: [
              { label: "", value: `${t("palette.setPrimary", { name: k.name })}` },
              { label: "", value: k.name },
            ],
            run: async () => {
              onNavigate(cat as NavKey);
              const ok = await setPrimaryKey(k.id, cat);
              if (ok) showToast("success", t("palette.primaryDone", { name: k.name }));
            },
          });
        }
      }
    }

    // ---- 启停代理：按分类 ----
    for (const cat of CATEGORIES) {
      const status = proxies[cat]?.status;
      if (!status || status === "stale") continue;
      const running = status === "running";
      const restorePending = proxies[cat]?.restorePending;
      const title = t(restorePending ? "palette.retryRestore" : running ? "palette.stopProxy" : "palette.startProxy", { cat: t(`nav.${cat}`) });
      actions.push({
        id: `proxy:${cat}`,
        icon: running ? Square : Play,
        title,
        subtitle: running ? t("proxy.running") : t("proxy.stopped"),
        group: t("palette.groupActions"),
        haystack: [
          {
            label: "",
            value: title,
          },
        ],
        run: async () => {
          onNavigate(cat as NavKey);
          if (running || restorePending) await stopProxy(cat);
          else await startProxy({ category: cat });
        },
      });
    }

    // ---- 新建 Key / 打开日志目录 ----
    actions.push({
      id: "action:addKey",
      icon: Plus,
      title: t("palette.addKey"),
      group: t("palette.groupActions"),
      haystack: [{ label: "", value: t("palette.addKey") }],
      run: () => onAddKey(),
    });
    actions.push({
      id: "action:logDir",
      icon: FolderOpen,
      title: t("settings.logOpenDir"),
      group: t("palette.groupActions"),
      haystack: [{ label: "", value: t("settings.logOpenDir") }],
      // 丢弃返回的路径：命令面板只负责触发，不做回显（设置页那处会 toast 路径）。
      run: async () => {
        await openLogDir();
      },
    });

    return [...out, ...actions];
  }, [
    allKeys,
    proxies,
    t,
    onNavigate,
    onEditKey,
    onAddKey,
    setPrimaryKey,
    startProxy,
    stopProxy,
    showToast,
  ]);

  /**
   * 过滤 + 排序。空查询时保持声明顺序（跳页在前，便于纯键盘导航）。
   * 有查询时按得分排，再把同一组的收到一起：最匹配的那条所在的组排在最前。
   */
  const filtered = useMemo(() => {
    const scored = items
      .map((it) => {
        const m = fuzzyMatchAny(query, it.haystack);
        return m ? { it, score: m.score, hitField: m.field, hitValue: m.value } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    if (query.trim()) scored.sort((a, b) => b.score - a.score);
    const groups = new Map<string, typeof scored>();
    for (const entry of scored.slice(0, 50)) {
      const group = groups.get(entry.it.group);
      if (group) group.push(entry);
      else groups.set(entry.it.group, [entry]);
    }
    return [...groups.values()].flat();
  }, [items, query]);

  // 查询变化后光标要回到第一条，否则会停在一个已被过滤掉的下标上（表现为「按回车没反应」）。
  useEffect(() => setCursor(0), [query]);

  // 让选中项始终可见。用 block:"nearest" 而不是 scrollIntoView() 默认值，
  // 后者会把整个面板在页面里滚动一下。
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${cursor}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    // 组字期间的方向键和回车属于输入法候选框，不能拿来选条目。
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, filtered.length - 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[cursor];
      if (target) exec(target.it.run);
    }
  };

  return createPortal(
    <div
      // z-[90]：必须夹在弹窗的 z-50 与 Toast 的 z-[100] 之间 ——
      // 低了会被抽屉盖住，高了会挡住执行失败的红色提示。
      className="sr-overlay fixed inset-0 z-[90] flex items-start justify-center pt-[12vh]"
      // 遮罩关闭必须用 onMouseDown + target===currentTarget，禁止 onClick={onClose}：
      // 否则在输入框里拖选文字、松手落在遮罩上会误关面板并丢掉已输入的查询。
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={panelRef}
        className="sr-dialog flex max-h-[70vh] w-[min(640px,92vw)] flex-col overflow-hidden"
        onKeyDown={onKeyDown}
        role="dialog"
        aria-modal="true"
        aria-label={t("palette.title")}
      >
        <div className="flex items-center gap-3 border-b border-border px-4 py-3.5">
          <Search size={18} aria-hidden className="shrink-0 text-text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("palette.placeholder")}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-text-muted"
            role="combobox"
            aria-label={t("palette.placeholder")}
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={filtered[cursor] ? `palette-opt-${cursor}` : undefined}
          />
          <Kbd>Esc</Kbd>
        </div>

        <div ref={listRef} id="palette-list" role="listbox" aria-label={t("palette.title")} className="min-h-0 flex-1 scroll-py-2 overflow-y-auto px-2 pb-2">
          {filtered.length === 0 && <p className="px-2.5 py-5 text-text-secondary">{t("palette.noResults")}</p>}
          {filtered.map((f, i) => {
            const selected = i === cursor;
            const Icon = f.it.icon;
            return (
              <div key={f.it.id}>
                {filtered[i - 1]?.it.group !== f.it.group && (
                  <div className="px-2.5 pb-1 pt-3 text-xs font-semibold text-text-muted">{f.it.group}</div>
                )}
                <div
                  id={`palette-opt-${i}`}
                  data-idx={i}
                  role="option"
                  aria-selected={selected}
                  onMouseMove={(e) => {
                    // 只有鼠标真的移动了才接管选中项，详见 lastMouse 注释
                    const p = lastMouse.current;
                    if (p && p.x === e.clientX && p.y === e.clientY) return;
                    lastMouse.current = { x: e.clientX, y: e.clientY };
                    setCursor(i);
                  }}
                  onClick={() => exec(f.it.run)}
                  className={cn("flex h-9 cursor-pointer items-center gap-2.5 rounded-control px-2.5", selected && "bg-primary/12")}
                >
                  <span className="grid h-[22px] w-[22px] shrink-0 place-items-center">{f.it.bare ? <Icon size={19} aria-hidden /> : <NavTile icon={Icon} tint={f.it.tint} />}</span>
                  <span className="min-w-0 truncate" title={f.it.title}>{f.it.title}</span>
                  <span className="ml-auto flex min-w-0 max-w-[60%] shrink-0 gap-4 text-xs text-text-secondary">
                    {/* 用户搜模型名时最想确认的就是「这条 Key 是因为哪个模型被搜出来的」 */}
                    {f.hitField && <span className="truncate" title={f.hitValue}>{`${f.hitField} ${f.hitValue}`}</span>}
                    {f.it.subtitle && <span className="shrink-0">{f.it.subtitle}</span>}
                  </span>
                  {selected && <CornerDownLeft size={14} aria-hidden className="shrink-0 text-text-secondary" />}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
