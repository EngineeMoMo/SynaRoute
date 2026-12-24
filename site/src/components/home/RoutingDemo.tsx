import { useEffect, useState } from "react";
import { RotateCw, X } from "lucide-react";
import { SectionHead } from "@/components/home/SectionHead";
import { quietTone, smallButton } from "@/components/ui/Button";
import { AppIcon } from "@/components/ui/AppIcon";
import { LogoMark } from "@/components/ui/Logo";
import { useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/**
 * 三条 Key。path 是宽屏上从 SynaRoute 画到这一行的线，画布 232 × 300，三行的中线在 44、150、256；
 * cut 是断开时那个叉的位置，at 是它在整条线上的比例，红线画到那里为止。
 */
const KEYS = [
  { name: "relay-a", latency: 620, path: "M0 150C116 150 116 44 232 44", cut: { x: 176, y: 54.4, at: 0.78 } },
  { name: "relay-b", latency: 1240, path: "M0 150H232", cut: { x: 176, y: 150, at: 0.76 } },
  { name: "official", latency: 1980, path: "M0 150C116 150 116 256 232 256", cut: { x: 176, y: 245.6, at: 0.78 } },
];

/** 每条 Key 试多久再看下一条 */
const STEP_MS = 520;

type State = "trying" | "failed" | "hit" | "down" | "standby";

const TONE: Record<State, string> = {
  trying: "text-primary",
  failed: "text-danger",
  hit: "text-primary",
  down: "text-danger",
  standby: "text-text-secondary",
};

/**
 * 演示：断开任意一条 Key，请求会从第一条开始试，直到有一条接住。
 *
 * 一开始就是第一条断开、第二条接住的样子：不用点，也不用脚本，就能看懂这个程序做什么。
 * 宽屏画出客户端、SynaRoute 和三条线，窄屏只留从上到下的一列。
 * 系统设置了「减少动态效果」时直接显示结果，不演示中间过程。
 */
export function RoutingDemo() {
  const t = useT();
  const [cut, setCut] = useState([true, false, false]);
  /** 正在试第几条；null 是已经有结果 */
  const [trying, setTrying] = useState<number | null>(null);

  useEffect(() => {
    if (trying === null) return;
    const timer = window.setTimeout(
      () => setTrying(cut[trying] && trying < KEYS.length - 1 ? trying + 1 : null),
      STEP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [trying, cut]);

  const send = () => setTrying(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? null : 0);
  const toggle = (index: number) => {
    setCut((current) => current.map((value, at) => (at === index ? !value : value)));
    send();
  };

  const found = cut.indexOf(false);
  const hit = found < 0 ? null : found;
  /** 请求现在走到第几条 */
  const reached = trying ?? hit ?? KEYS.length - 1;

  const stateOf = (index: number): State => {
    if (index === trying) return "trying";
    if (index < reached) return "failed";
    if (trying === null && index === hit) return "hit";
    if (trying === null && hit === null) return "failed";
    return cut[index] ? "down" : "standby";
  };
  const note = (index: number, state: State) => {
    if (state === "trying") return t("demo.trying");
    if (state === "failed") return t(index < KEYS.length - 1 ? "demo.failedNext" : "demo.failed");
    if (state === "hit") return t("demo.hit", { ms: KEYS[index].latency });
    return t(state === "down" ? "demo.down" : "demo.standby");
  };

  let sentence: string;
  if (hit === null) sentence = t("demo.sayNone");
  else if (hit === 2) sentence = t("demo.sayThird", { hit: KEYS[2].name });
  else if (hit === 1) sentence = t("demo.sayNext", { cut: KEYS[0].name, hit: KEYS[1].name });
  else if (cut.includes(true)) sentence = t("demo.sayBehind", { hit: KEYS[hit].name });
  else sentence = t("demo.sayAll");

  /** 三条都断了，请求没有送到任何一家 */
  const lost = trying === null && hit === null;

  return (
    <section aria-labelledby="demo-title" className="section wrap">
      <SectionHead id="demo-title" title={t("demo.heading")} lead={t("demo.body")} />
      <div role="group" aria-label={t("demo.label")} className="tile mt-10 leading-normal lg:mt-14">
        <div className="p-5 pb-0 sm:p-10 sm:pb-0 lg:grid lg:grid-cols-[8rem_minmax(3rem,1fr)_6rem_232px_minmax(0,25rem)] lg:items-center lg:px-16 lg:pt-16">
          <div className="flex items-center gap-4 lg:relative lg:block">
            <AppIcon id="claude-cli" size={56} className="lg:hidden" />
            <AppIcon id="claude-cli" size={96} className="mx-4 hidden lg:inline-flex" />
            <div className="min-w-0 lg:absolute lg:inset-x-0 lg:top-full lg:mt-4 lg:text-center">
              <p className="whitespace-nowrap text-[1.125rem] font-semibold leading-snug">Claude CLI</p>
              <p className="whitespace-nowrap font-mono text-[0.8125rem] text-text-secondary">127.0.0.1:47100</p>
            </div>
          </div>
          <span
            aria-hidden="true"
            className={cn("-mr-1 hidden h-1 rounded-full transition-colors duration-200 lg:block", lost ? "bg-danger" : "bg-primary")}
          />
          <span aria-hidden="true" className="relative hidden lg:block">
            <LogoMark size={96} />
            <span className="absolute inset-x-0 top-full mt-4 text-center text-[1.125rem] font-semibold leading-snug">SynaRoute</span>
          </span>
          <svg aria-hidden="true" viewBox="0 0 232 300" width={232} height={300} fill="none" strokeWidth={4} className="hidden lg:block">
            {KEYS.map(({ name, path }) => (
              <path key={name} d={path} className="stroke-text-primary/12" />
            ))}
            {KEYS.map(({ name, path, cut: { at } }, index) => {
              const drawn = index <= reached;
              const length = cut[index] ? at : 1;
              return (
                <path
                  key={name}
                  d={path}
                  pathLength={1}
                  strokeDasharray={`${length} 2`}
                  strokeDashoffset={drawn ? 0 : length}
                  className={cn(
                    stateOf(index) === "failed" ? "stroke-danger" : "stroke-primary",
                    drawn ? "demo-line" : "opacity-0",
                  )}
                />
              );
            })}
            {KEYS.map(({ name, cut: { x, y } }, index) =>
              cut[index] ? (
                <g key={name}>
                  <circle cx={x} cy={y} r={17} className="fill-tile" />
                  <circle cx={x} cy={y} r={12} className="fill-danger" />
                  <X x={x - 7.5} y={y - 7.5} size={15} strokeWidth={3} className="stroke-danger-foreground" />
                </g>
              ) : null,
            )}
          </svg>

          <ol className="mt-5 lg:mt-0 lg:space-y-[18px]">
            {KEYS.map(({ name }, index) => {
              const state = stateOf(index);
              const live = state === "hit" || state === "trying";
              return (
                <li key={name} className={cn("relative", index > 0 && "mt-3.5 lg:mt-0")}>
                  {index > 0 && (
                    <span aria-hidden="true" className="absolute -top-3.5 left-[31px] h-3.5 w-[3px] overflow-hidden bg-text-primary/12 lg:hidden">
                      <span
                        className={cn(
                          "block h-full origin-top bg-primary transition-transform duration-300 ease-out",
                          index > reached && "scale-y-0",
                        )}
                      />
                    </span>
                  )}
                  <div
                    className={cn(
                      "flex min-h-[4.75rem] items-center gap-3.5 rounded-[18px] bg-surface pl-[18px] pr-4 transition-shadow duration-200 lg:h-[88px] lg:gap-4 lg:pl-5 lg:pr-5",
                      live ? "shadow-[0_0_0_2px_rgb(var(--primary)),0_10px_28px_-8px_rgb(var(--primary)/0.45)]" : "shadow-control",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors duration-200",
                        live && "bg-primary-solid text-primary-foreground",
                        state === "failed" && "bg-danger/12 text-danger",
                        (state === "standby" || state === "down") && "bg-fill text-text-secondary",
                        state === "trying" && "demo-pulse",
                      )}
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 whitespace-nowrap text-[1.0625rem] font-semibold leading-snug">
                        {name}
                        {index === 0 && (
                          <span className="rounded-full bg-fill px-2 py-0.5 text-xs font-normal text-text-secondary">{t("demo.primary")}</span>
                        )}
                      </p>
                      <p className={cn("text-[0.875rem] leading-snug tabular-nums", TONE[state])}>{note(index, state)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggle(index)}
                      aria-label={t(cut[index] ? "demo.restoreOne" : "demo.cutOne", { name })}
                      className={cn(smallButton, quietTone, "min-w-[4.25rem]")}
                    >
                      {t(cut[index] ? "demo.restore" : "demo.cut")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="mt-6 flex flex-col gap-x-10 gap-y-4 px-5 pb-6 sm:px-10 sm:pb-9 lg:mt-16 lg:flex-row lg:items-center lg:justify-between lg:px-16 lg:pb-12">
          <div className="min-w-0">
            {/* 两行字都按最长的那句留好高度，点按钮时下面的内容不会跟着跳 */}
            <p aria-live="polite" className="min-h-[3.2rem] text-[1.0625rem] font-semibold leading-normal sm:min-h-0 sm:text-[1.2rem]">
              {trying === null ? sentence : t("demo.wait")}
            </p>
            <p
              className={cn(
                "mt-1.5 min-h-[3.8rem] break-words font-mono text-[0.78rem] leading-relaxed text-text-secondary sm:min-h-[2.54rem] md:min-h-0",
                // 结果出来之前先藏着，留着位置
                trying !== null && "invisible",
              )}
            >
              {hit === null
                ? "HTTP/1.1 529"
                : `X-SynaRoute-Decision: key=${KEYS[hit].name}; model=claude-opus-5-5; attempts=${hit + 1}; latency_ms=${KEYS[hit].latency}`}
            </p>
          </div>
          <button type="button" onClick={send} className={cn(smallButton, quietTone, "h-10 shrink-0 self-start px-5 lg:self-auto")}>
            <RotateCw size={16} strokeWidth={2} aria-hidden="true" />
            {t("demo.send")}
          </button>
        </div>
      </div>
    </section>
  );
}
