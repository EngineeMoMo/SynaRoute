import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  KeyRound,
  Play,
  Loader2,
  AlertTriangle,
  ArrowRight,
  Waypoints,
} from "lucide-react";
import { AgentConfigPanel } from "@/components/AgentConfigPanel";
import { isAgentCategory, ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { CATEGORY_ICONS } from "@/lib/categoryIcons";
import type { CategoryType, FirstRequestProbe } from "@/types";
import type { NavKey } from "@/components/Sidebar";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { useProxyStates } from "@/lib/proxyStates";
import { useT } from "@/lib/useT";
import { Button } from "@/components/ui/Button";
import { KeyEditor } from "@/components/KeyEditor";

const CLIENTS = ROUTING_CATEGORIES.map((cat) => ({ cat, icon: CATEGORY_ICONS[cat] }));

interface Props {
  /** 必须传 App 的 handleNav 本体：它同时做 setNav 与 setActiveCategory */
  onPickCategory: (k: NavKey) => void;
  onOpenLogs: () => void;
}

/**
 * 首启四步向导（UX#1 / UX#2）。
 *
 * 解决的问题：新用户打开应用看到的是一个空分类页，得自己想明白
 * 「加 Key → 起代理 → 接入客户端 → 验证」这条链路，而其中任何一步做错都只表现为
 * 「用不了」，没有任何指引。
 *
 * **第④步是这里最关键的一步**：在此之前，用户接入完客户端后没有任何东西告诉他「成功了」，
 * 只能自己去开一个会话试。这一步靠「自向导开始起该分类有没有 route 事件」实时打勾，
 * 并且在收到失败时把失败原因直接摆出来 —— 只说「还没收到请求」帮不了配错的人。
 *
 * 复用而非重写：Key 用 KeyEditor、启动用 store.startProxy
 * （它内部 start + applyToolConfig，语义与界面按钮和托盘完全一致）。
 */
export function OnboardingWizard({ onPickCategory, onOpenLogs }: Props) {
  const t = useT();
  const dismissOnboarding = useStore((s) => s.dismissOnboarding);
  const startProxy = useStore((s) => s.startProxy);
  const keys = useStore((s) => s.keys);

  const [step, setStep] = useState(1);
  const [cat, setCat] = useState<CategoryType | null>(null);
  const explicit = cat !== null && isAgentCategory(cat);
  const proxy = useProxyStates((states) => cat && states[cat]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [probe, setProbe] = useState<FirstRequestProbe | null>(null);
  const startSequence = useRef(0);
  const keyCount = keys.filter((key) => key.categoryId === cat).length;
  const running = proxy?.status === "running";

  /**
   * 第④步的时间基准：**进入该步的那一刻**。
   *
   * 必须是「进入第④步」而不是「向导打开」——用户可能在第②步试过连通性、留下了
   * route 事件，那样一进第④步就直接打勾，用户根本没接入客户端却被告知成功了。
   */
  useEffect(() => {
    if (step !== 4 || !cat) return;
    const since = Date.now();
    let alive = true;
    let checking = false;
    const tick = () => {
      if (checking) return;
      checking = true;
      void api
        .firstRequestSince(cat, since)
        .then((p) => {
          if (alive) setProbe(p);
        })
        .catch(() => {
          // 探针读不到就当作「还没收到」，不弹错误：这一步本来就是等待态，
          // 一次 IPC 抖动不该变成一条吓人的报错。
        })
        .finally(() => { checking = false; });
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [step, cat]);

  const pickClient = (c: CategoryType) => {
    setCat(c);
    setStartError(null);
    onPickCategory(c as NavKey); // 同时切侧栏高亮与 activeCategory，否则后续操作作用在别的分类上
    setStep(2);
  };

  const doStart = async () => {
    if (!cat || starting) return;
    const request = ++startSequence.current;
    setStarting(true);
    setStartError(null);
    setProbe(null);
    // announce: false —— 本步骤自己就在说明写了什么配置，再弹一个「已写入」对话框会盖住向导
    const ok = await startProxy({ category: cat, announce: false });
    if (request !== startSequence.current) return;
    setStarting(false);
    if (ok) setStep(4);
    else setStartError(t("onboarding.startFailed"));
  };

  const goBack = () => {
    ++startSequence.current;
    setStarting(false);
    setStep((current) => current - 1);
  };

  const finish = () => void dismissOnboarding();

  const stepTitles = [
    t("onboarding.step1"),
    t("onboarding.step2"),
    t("onboarding.step3"),
    t("onboarding.step4"),
  ];

  return createPortal(
    <>
      {/* 层级规则：低于命令面板 z-[90] 与 Toast z-[100]；平时 z-[80] 盖住主界面。
          ⚠️ 子弹窗（KeyEditor）是 z-50 —— 同一层叠上下文里
          z-index 高者恒在上，DOM 后挂载顺序**不能**翻转它（此前注释的「portal 后挂载
          所以能盖住」是错误认知，实测第②步整个编辑器被向导遮罩挡住、鼠标完全点不到）。
          故子弹窗打开期间把向导整体降到 z-40：编辑器浮上来可交互，向导仍盖住主界面。 */}
      <div
        className={`sr-overlay fixed inset-0 flex items-center justify-center p-4 ${
          editorOpen ? "z-40" : "z-[80]"
        }`}
      >
        {/* KeyEditor 打开时向导退为背景层：不能再自称 aria-modal，否则读屏会把它当作
            唯一 modal，同级的编辑器内容不可达。 */}
        <div role="dialog" aria-modal={editorOpen ? undefined : true} aria-label={t("onboarding.title")} className="sr-dialog flex max-h-[90vh] w-[min(560px,94vw)] flex-col overflow-hidden">
          {/* 头部：进度指示 */}
          <div className="border-b border-border/80 px-5 py-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-primary text-primary-foreground">
                <Waypoints size={17} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-text-primary">{t("onboarding.title")}</div>
                <div className="truncate text-[11px] text-text-muted">{t("onboarding.subtitle")}</div>
              </div>
              <button
                onClick={finish}
                className="shrink-0 rounded-control px-2 py-1.5 text-xs text-text-secondary hover:bg-surface-hover hover:text-text-primary focus-visible:outline-primary"
              >
                {t("onboarding.skip")}
              </button>
            </div>
            <div className="mt-3 flex items-center gap-1.5">
              {stepTitles.map((title, i) => {
                const n = i + 1;
                const done = step > n;
                const active = step === n;
                return (
                  <div key={n} className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-medium ${
                        done
                          ? "bg-route text-route-foreground"
                          : active
                            ? "bg-primary text-primary-foreground"
                            : "bg-surface-hover text-text-muted"
                      }`}
                    >
                      {done ? <Check size={11} /> : n}
                    </span>
                    <span
                      className={`hidden truncate text-[11px] sm:block ${
                        active ? "font-medium text-text-primary" : "text-text-muted"
                      }`}
                    >
                      {title}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div key={step} className="sr-step-content min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {/* ── 第①步：选客户端 ── */}
            {step === 1 && (
              <div className="grid gap-2 sm:grid-cols-2">
                <p className="col-span-full mb-1 text-xs leading-relaxed text-text-secondary">{t("onboarding.s1Desc")}</p>
                {CLIENTS.map(({ cat: c, icon: Icon }) => (
                  <button
                    key={c}
                    onClick={() => pickClient(c)}
                    className="sr-control group flex w-full items-center gap-3 px-3 py-2.5 text-left hover:border-route hover:bg-route/8 focus-visible:outline-primary"
                  >
                    <Icon size={18} className="shrink-0 text-text-secondary group-hover:text-primary" />
                    <span className="flex-1 text-sm text-text-primary">{t(`nav.${c}`)}</span>
                    <ArrowRight size={15} className="shrink-0 text-text-muted group-hover:text-primary motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
                  </button>
                ))}
              </div>
            )}

            {/* ── 第②步：加 Key ── */}
            {step === 2 && (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-text-secondary">{t("onboarding.s2Desc")}</p>
                <div className="grid gap-2">
                  <button
                    onClick={() => setEditorOpen(true)}
                    className="sr-control flex flex-col items-start gap-1.5 px-3.5 py-3 text-left hover:border-route"
                  >
                    <KeyRound size={17} className="text-text-secondary" />
                    <span className="text-sm font-medium text-text-primary">
                      {t("onboarding.s2Manual")}
                    </span>
                    <span className="text-[11px] leading-relaxed text-text-muted">
                      {t("onboarding.s2ManualHint")}
                    </span>
                  </button>
                </div>
                {keyCount > 0 && (
                  <div className="flex items-center gap-2 rounded-control border border-success/30 bg-success/8 px-3 py-2 text-xs text-success">
                    <Check size={14} className="shrink-0" />
                    <span className="flex-1">{t("onboarding.s2Done", { n: keyCount })}</span>
                  </div>
                )}
              </div>
            )}

            {/* ── 第③步：一键启动并接入 ── */}
            {step === 3 && (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-text-secondary">{t(explicit ? "agents.configTitle" : "onboarding.s3Desc", { name: cat ? t(`nav.${cat}`) : "" })}</p>
                <div className="rounded-control border border-border bg-surface-hover px-3.5 py-3 text-[11px] leading-relaxed text-text-secondary">
                  {t(explicit ? "agents.startHint" : "onboarding.s3What")}
                </div>
                {startError && (
                  <div className="flex items-start gap-2 rounded-control border border-danger/30 bg-danger/8 px-3 py-2 text-xs text-danger">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span className="flex-1 leading-relaxed">{startError}</span>
                  </div>
                )}
                {running && !startError && (
                  <div className="flex items-center gap-2 rounded-control border border-success/30 bg-success/8 px-3 py-2 text-xs text-success">
                    <Check size={14} className="shrink-0" />
                    <span className="flex-1">{t(explicit ? "sidebar.proxy.running" : "onboarding.s3Running")}</span>
                  </div>
                )}
              </div>
            )}

            {/* ── 第④步：验证真的收到了第一个请求 ── */}
            {step === 4 && (
              <div className="space-y-3">
                {explicit && <AgentConfigPanel category={cat} port={proxy?.port ?? null} />}
                <p className="text-xs leading-relaxed text-text-secondary">
                  {t("onboarding.s4Desc", { cat: cat ? t(`nav.${cat}`) : "" })}
                </p>

                {probe?.routed ? (
                  <div className="flex items-start gap-2 rounded-control border border-success/30 bg-success/8 px-3 py-3 text-xs text-success">
                    <Check size={15} className="mt-0.5 shrink-0" />
                    <div className="flex-1 leading-relaxed">
                      <div className="font-medium">{t("onboarding.s4Got")}</div>
                      {probe.detail && <div className="mt-0.5 break-all opacity-80">{probe.detail}</div>}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-control border border-border bg-surface-hover px-3 py-3 text-xs text-text-secondary">
                    <Loader2 size={15} className="shrink-0 animate-spin" />
                    <span className="flex-1 leading-relaxed">{t("onboarding.s4Waiting")}</span>
                  </div>
                )}

                {/* 收到了请求但失败：这时候只说「还没收到」是帮倒忙，得让他看见真实原因 */}
                {probe?.failed && !probe.routed && (
                  <div className="flex items-start gap-2 rounded-control border border-danger/30 bg-danger/8 px-3 py-2 text-xs text-danger">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <div className="flex-1 leading-relaxed">
                      <div className="font-medium">{t("onboarding.s4Failed")}</div>
                      {probe.failureDetail && (
                        <div className="mt-0.5 break-all opacity-90">{probe.failureDetail}</div>
                      )}
                      <button
                        onClick={() => {
                          finish();
                          onOpenLogs();
                        }}
                        className="mt-1 underline underline-offset-2 hover:opacity-80"
                      >
                        {t("onboarding.s4OpenLogs")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 底部操作条 */}
          {step > 1 && <div className="flex items-center gap-2 border-t border-border/80 px-5 py-3">
            <Button size="sm" variant="outline" onClick={goBack}>
              {t("onboarding.back")}
            </Button>
            <div className="flex-1" />
            {step === 2 && (
              <Button size="sm" disabled={!keyCount} onClick={() => setStep(3)}>
                {t("onboarding.next")} <ArrowRight size={14} />
              </Button>
            )}
            {step === 3 && (
              <Button size="sm" disabled={starting} onClick={() => void doStart()}>
                {starting ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {t(explicit ? "proxy.start" : "onboarding.s3Action")}
              </Button>
            )}
            {step === 4 && (
              <Button size="sm" onClick={finish}>
                <Check size={14} /> {t("onboarding.finish")}
              </Button>
            )}
          </div>}
        </div>
      </div>

      {/* 复用既有组件，不重写。KeyEditor 保存成功后直接推进到第③步：
          用户刚填完表单，不该再要求他点一次「下一步」。 */}
      {editorOpen && cat && (
        <KeyEditor
          category={cat}
          initial={null}
          onClose={() => setEditorOpen(false)}
          onSaved={() => setStep(3)}
        />
      )}
    </>,
    document.body,
  );
}
