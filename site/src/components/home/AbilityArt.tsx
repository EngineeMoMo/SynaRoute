import { ArrowDown, Check, ChevronRight } from "lucide-react";
import { AppIcon } from "@/components/ui/AppIcon";
import { useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/**
 * 「还能做这些」每块下面的示意图，用程序里的样子画，数据是示例。
 * 意思都在旁边的文字里，所以整块对读屏软件隐藏。
 */

const card = "rounded-[14px] bg-surface shadow-control";

/** 路由策略：按问题选模型 */
export function PoliciesArt() {
  const t = useT();
  const rules = [
    { ask: t("art.askTests"), model: "claude-opus-5-5", chosen: true },
    { ask: t("art.askTranslate"), model: "deepseek-chat" },
    { ask: t("art.askOther"), model: "claude-sonnet-5-5" },
  ];
  return (
    <div className="space-y-2.5">
      {rules.map(({ ask, model, chosen }) => (
        <div key={model} className="flex items-center">
          <span className={cn(card, "flex h-[3.25rem] min-w-0 flex-1 items-center px-4 text-[0.94rem] sm:px-5 sm:text-base", chosen && "font-semibold")}>
            <span className="truncate">{ask}</span>
          </span>
          <span className={cn("h-[3px] w-4 shrink-0 sm:w-10", chosen ? "bg-primary" : "bg-text-primary/12")} />
          <span
            className={cn(
              "flex h-[3.25rem] w-[9.25rem] shrink-0 items-center whitespace-nowrap rounded-[14px] px-3.5 text-[0.875rem] sm:w-[12rem] sm:px-5 sm:text-[0.94rem]",
              chosen ? "bg-primary-solid font-semibold text-primary-foreground" : "bg-surface text-text-secondary shadow-control",
            )}
          >
            {model}
          </span>
        </div>
      ))}
    </div>
  );
}

/** 协议转换和模型映射：客户端发出的和厂商收到的 */
export function ModelsArt() {
  const t = useT();
  const side = (icon: string, who: string, model: string, protocol: string) => (
    <div className={cn(card, "flex items-center gap-4 p-4 pr-5")}>
      <AppIcon id={icon} size={48} />
      <div className="min-w-0 flex-1 leading-snug">
        <p className="text-[0.875rem] text-text-secondary">{who}</p>
        <p className="font-semibold">{model}</p>
      </div>
      <p className="hidden text-right text-[0.875rem] leading-snug text-text-secondary sm:block">{protocol}</p>
    </div>
  );
  return (
    <div>
      {side("claude-cli", t("art.sends"), "claude-opus-5-5", "Anthropic Messages")}
      <div className="relative z-10 -my-2.5 flex justify-center">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-solid text-primary-foreground ring-4 ring-tile transition-shadow duration-200 group-hover:ring-surface-hover">
          <ArrowDown size={18} strokeWidth={2.2} />
        </span>
      </div>
      {side("deepseek", t("art.receives"), "deepseek-chat", "OpenAI Chat Completions")}
    </div>
  );
}

/** 大脑聚合：三个回答汇到决策者 */
export function BrainArt() {
  const t = useT();
  return (
    <div className="relative mx-auto h-[190px] w-[260px]">
      <svg viewBox="0 0 260 190" fill="none" strokeWidth="3" className="absolute inset-0 stroke-primary/40">
        <path d="M36 56V74c0 16 12 28 28 28h38c16 0 28 6 28 22M130 56v68M224 56V74c0 16-12 28-28 28h-38c-16 0-28 6-28 22" />
      </svg>
      {["codex", "gemini", "deepseek"].map((id, index) => (
        <span key={id} className="absolute top-0" style={{ left: 8 + index * 94 }}>
          <AppIcon id={id} size={56} />
        </span>
      ))}
      <span className="absolute inset-x-0 bottom-0 flex justify-center">
        <span className="flex h-16 items-center gap-3 rounded-full bg-surface pl-2.5 pr-6 font-semibold shadow-[0_0_0_2px_rgb(var(--primary)),0_10px_28px_-8px_rgb(var(--primary)/0.45)]">
          <AppIcon id="claude" size={44} className="rounded-full" />
          {t("art.decider")}
        </span>
      </span>
    </div>
  );
}

/** 用量和花费：一周的柱子，今天的最深 */
export function CostArt() {
  const t = useT();
  const days = [1.33, 1.61, 2.23, 0.49, 1.11, 2.48, 1.93];
  return (
    <div>
      <p className="flex items-baseline gap-2.5">
        <span className="text-[2.35rem] font-semibold leading-none tracking-[-0.035em] tabular-nums">$5.06</span>
        <span className="text-[0.94rem] text-text-secondary">{t("art.week")}</span>
      </p>
      <div className="mt-6 flex h-[118px] items-end gap-3">
        {days.map((value, index) => (
          <span
            key={index}
            className={cn("flex-1 rounded-[7px]", index === days.length - 1 ? "bg-primary" : "bg-primary/25")}
            style={{ height: `${(value / 2.48) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}

/** Skills：选好同步给哪些工具 */
export function ManageArt() {
  const tools = ["claude", "codex", "antigravity"];
  const skills = [
    { name: "code-review", on: [true, true, true] },
    { name: "release-notes", on: [true, true, false] },
    { name: "web-design", on: [true, false, true] },
  ];
  const row = "grid grid-cols-[minmax(0,1fr)_repeat(3,2.75rem)] items-center";
  return (
    <div>
      <div className={cn(row, "pb-3")}>
        <span />
        {tools.map((id) => (
          <AppIcon key={id} id={id} size={34} className="mx-auto" />
        ))}
      </div>
      {skills.map(({ name, on }) => (
        <div key={name} className={cn(row, "h-12 border-t border-border text-[0.97rem]")}>
          <span className="truncate">{name}</span>
          {on.map((checked, index) => (
            <span
              key={index}
              className={cn(
                "mx-auto flex h-6 w-6 items-center justify-center rounded-full",
                checked ? "bg-primary-solid text-primary-foreground" : "quiet",
              )}
            >
              {checked && <Check size={14} strokeWidth={3} />}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** 日志：每次请求依次试了哪几条 Key */
export function LogsArt() {
  const rows = [
    { time: "14:32:08", client: "claude", tries: [["relay-a", "503"], ["relay-b", "200"]], took: "1.9 s" },
    { time: "14:31:55", client: "codex", tries: [["openai", "200"]], took: "2.4 s" },
    { time: "14:31:20", client: "claude", tries: [["relay-b", "429"], ["official", "200"]], took: "3.1 s" },
    { time: "14:30:47", client: "kimi", tries: [["relay-b", "200"]], took: "1.2 s" },
  ];
  return (
    <div className={cn(card, "divide-y divide-border tabular-nums")}>
      {rows.map(({ time, client, tries, took }) => (
        <div key={time} className="flex h-14 items-center gap-3 px-3.5 text-[0.94rem] sm:gap-4 sm:px-5">
          <span className="hidden text-text-secondary sm:block">{time}</span>
          <AppIcon id={client} size={30} />
          <span className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2.5">
            {tries.map(([key, status], index) => (
              <span key={key} className="flex items-center gap-1 whitespace-nowrap sm:gap-2.5">
                {index > 0 && <ChevronRight size={15} strokeWidth={2} className="text-text-muted" />}
                {key}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[0.8125rem] leading-snug sm:px-2",
                    status === "200" ? "bg-success/12 text-success" : status === "429" ? "bg-warning/12 text-warning" : "bg-danger/12 text-danger",
                  )}
                >
                  {status}
                </span>
              </span>
            ))}
          </span>
          <span className="hidden text-text-secondary sm:block lg:hidden xl:block">{took}</span>
        </div>
      ))}
    </div>
  );
}
