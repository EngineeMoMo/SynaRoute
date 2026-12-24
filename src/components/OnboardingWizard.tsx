import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Loader2 } from "lucide-react";
import { AgentConfigPanel } from "@/components/AgentConfigPanel";
import { isAgentCategory, ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { CATEGORY_ICONS } from "@/lib/categoryIcons";
import type { CategoryType, FirstRequestProbe } from "@/types";
import type { NavKey } from "@/components/Sidebar";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { useModalLayer } from "@/lib/useModalLayer";
import { useProxyStates } from "@/lib/proxyStates";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { KeyEditor } from "@/components/KeyEditor";

const CLIENTS = ROUTING_CATEGORIES.map((cat) => ({ cat, icon: CATEGORY_ICONS[cat] }));

interface Props {
  /** 必须传 App 的 handleNav 本体：它同时做 setNav 与 setActiveCategory */
  onPickCategory: (k: NavKey) => void;
  onOpenLogs: () => void;
}

/**
 * 头上的线路：四步是四站，亮到正在做的这一步。
 * 第一个请求真的到了，整条线接通，列车开过去一趟。
 */
function StepTrack({ titles, step, arrived }: { titles: string[]; step: number; arrived: boolean }) {
  return (
    <div className="relative shrink-0">
      <div aria-hidden className="absolute inset-x-0 top-[9px] h-2 bg-rail" />
      <div
        aria-hidden
        className="absolute left-0 top-[9px] h-2 bg-primary transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width: arrived ? "100%" : `calc(37px + (100% - 48px) * ${(step - 1) / titles.length})` }}
      />
      <ol className="relative grid grid-cols-4 px-6">
        {titles.map((title, index) => {
          const current = step === index + 1;
          return (
            <li key={title} aria-current={current ? "step" : undefined}>
              <span
                aria-hidden
                className={cn("block h-[26px] w-[26px] rounded-full border-[5px] bg-surface", index < step ? "border-primary" : "border-rail")}
              />
              <span className={cn("mt-1 block pr-2 text-xs", current ? "font-bold" : "text-text-secondary")}>{title}</span>
            </li>
          );
        })}
      </ol>
      {arrived && (
        <svg aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[26px] w-full">
          <rect
            x="-13" y="-7" width="26" height="14" rx="3" strokeWidth="3" stroke="#15131f"
            className="sr-train fill-go"
            style={{ offsetPath: 'path("M-20 13 H640")', "--run": "2600ms", animationIterationCount: 1, animationFillMode: "both" } as CSSProperties}
          />
        </svg>
      )}
    </div>
  );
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
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Esc 不关向导：「跳过」会永久记下不再显示，不能由一次误按触发。
  useModalLayer(panelRef);
  // 换步时上一步的按钮已不存在，焦点会丢；接到新一步的内容上，读屏也从这里开始念。
  useEffect(() => contentRef.current?.focus(), [step]);
  const keyCount = keys.filter((key) => key.categoryId === cat).length;
  const running = proxy?.status === "running";
  const client = cat ? t(`nav.${cat}`) : "";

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
        <div ref={panelRef} role="dialog" aria-modal={editorOpen ? undefined : true} aria-label={t("onboarding.title")} className="sr-dialog flex max-h-[90vh] w-[min(600px,94vw)] flex-col overflow-hidden">
          <div className="flex shrink-0 items-start justify-between gap-4 px-6 pb-5 pt-5">
            <div className="min-w-0">
              <h2 className="sr-title">{t("onboarding.title")}</h2>
              <p className="mt-1 text-text-secondary">{t("onboarding.subtitle")}</p>
            </div>
            <Button size="sm" variant="ghost" className="-mr-3 shrink-0" onClick={finish}>{t("onboarding.skip")}</Button>
          </div>
          <StepTrack titles={stepTitles} step={step} arrived={step === 4 && probe?.routed === true} />

          <div key={step} ref={contentRef} tabIndex={-1} role="group" aria-label={stepTitles[step - 1]} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5 pt-5 leading-relaxed focus:outline-none">
            {/* ── 第①步：选客户端 ── */}
            {step === 1 && (
              <>
                <p className="text-text-secondary">{t("onboarding.s1Desc")}</p>
                <div className="grid gap-x-8 sm:grid-cols-2">
                  {CLIENTS.map(({ cat: c, icon: Icon }) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => pickClient(c)}
                      className="-mx-2 flex items-center gap-3 border-b border-border px-2 py-2.5 text-left hover:bg-surface-hover"
                    >
                      <Icon size={18} className="shrink-0" />
                      {t(`nav.${c}`)}
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* ── 第②步：加 Key ── */}
            {step === 2 && (
              <>
                <p className="text-text-secondary">{t("onboarding.s2Desc")}</p>
                {keyCount > 0 && <InlineAlert tone="success">{t("onboarding.s2Done", { n: keyCount })}</InlineAlert>}
                <div>
                  <Button variant={keyCount > 0 ? "outline" : "primary"} onClick={() => setEditorOpen(true)}>
                    {t("category.addKey")}
                  </Button>
                  <p className="mt-2 text-xs text-text-secondary">{t("onboarding.s2ManualHint")}</p>
                </div>
              </>
            )}

            {/* ── 第③步：一键启动并接入 ── */}
            {step === 3 && (
              <>
                {explicit ? (
                  <p>{t("onboarding.s3Explicit", { cat: client })}</p>
                ) : (
                  <div>
                    <p>{t("onboarding.s3Desc")}</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-5">
                      <li>{t("onboarding.s3What1")}</li>
                      <li>{t("onboarding.s3What2", { cat: client })}</li>
                    </ol>
                  </div>
                )}
                {startError && <InlineAlert tone="danger" role="alert">{startError}</InlineAlert>}
                {running && !startError && (
                  <InlineAlert tone="success">{t(explicit ? "sidebar.proxy.running" : "onboarding.s3Running")}</InlineAlert>
                )}
              </>
            )}

            {/* ── 第④步：验证真的收到了第一个请求 ── */}
            {step === 4 && (
              <>
                {explicit && <AgentConfigPanel category={cat} port={proxy?.port ?? null} />}
                {!probe?.routed && <p>{t("onboarding.s4Desc", { cat: client })}</p>}
                {probe?.routed ? (
                  <InlineAlert tone="success" role="status">
                    <p>{t("onboarding.s4Got")}</p>
                    {probe.detail && <p className="mt-0.5 break-all text-text-secondary">{probe.detail}</p>}
                  </InlineAlert>
                ) : probe?.failed ? (
                  // 收到了请求但失败：这时候只说「还没收到」是帮倒忙，得让他看见真实原因。
                  // 后面仍在等，修好再发一句就会变成成功。
                  <InlineAlert tone="danger" role="alert">
                    <p>{t("onboarding.s4Failed")}</p>
                    {probe.failureDetail && <p className="mt-0.5 break-all text-text-secondary">{probe.failureDetail}</p>}
                    <button
                      type="button"
                      onClick={() => {
                        finish();
                        onOpenLogs();
                      }}
                      className="mt-1 text-primary underline underline-offset-4 hover:no-underline"
                    >
                      {t("onboarding.s4OpenLogs")}
                    </button>
                  </InlineAlert>
                ) : (
                  <p role="status" className="flex items-center gap-2.5 text-text-secondary">
                    <Loader2 size={15} className="shrink-0 animate-spin" aria-hidden="true" />
                    {t("onboarding.s4Waiting")}
                  </p>
                )}
              </>
            )}
          </div>

          {/* 底部操作条 */}
          {step > 1 && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border-strong px-6 py-3">
              <Button variant="ghost" className="-ml-4" onClick={goBack}>
                {t("onboarding.back")}
              </Button>
              {step === 2 && (
                <Button disabled={!keyCount} onClick={() => setStep(3)}>
                  {t("onboarding.next")}
                </Button>
              )}
              {step === 3 && (
                <Button disabled={starting} onClick={() => void doStart()}>
                  {starting && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                  {t(explicit ? "proxy.start" : "onboarding.s3Action")}
                </Button>
              )}
              {step === 4 && <Button onClick={finish}>{t("onboarding.finish")}</Button>}
            </div>
          )}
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
