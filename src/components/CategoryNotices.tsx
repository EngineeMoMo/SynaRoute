import { useId, useState, type ReactNode } from "react";
import { AlertCircle, AlertTriangle, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/useT";

export interface CategoryNotice {
  id: string;
  tone: "danger" | "warning";
  /** 收起时显示的短标题。必须单独读得懂，别只写「注意」。 */
  title: string;
  /** 只有一条提醒时跟在标题后面，放不下就截断；完整内容在展开后。 */
  hint?: string;
  body: ReactNode;
}

/**
 * 客户端页顶部的提醒：不管有几条，收起时都只占一行，标题始终看得见，点开看详情和操作。
 *
 * 此前每条各占一块，三四条同时出现时（环境变量那条自己就有 200 多像素）
 * 会把 Key 列表整个挤出最小窗口。密钥库锁定不走这里：它让所有请求都失败，要单独完整显示。
 */
export function CategoryNotices({ items }: { items: CategoryNotice[] }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;

  const danger = items.some((item) => item.tone === "danger");
  const Icon = danger ? AlertCircle : AlertTriangle;
  const single = items.length === 1 ? items[0] : null;
  const summary = single ? single.hint : items.map((item) => item.title).join(t("common.listSep"));
  return (
    <section
      aria-label={t("category.notices")}
      className={cn("text-xs text-text-primary", danger ? "bg-danger/12" : "bg-warning/12")}
    >
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left"
        >
          <Icon size={15} className={cn("shrink-0", danger ? "text-danger" : "text-warning")} aria-hidden />
          <span className="shrink-0 font-bold">{single ? single.title : t("category.noticeCount", { n: items.length })}</span>
          <span className="min-w-0 flex-1 truncate text-text-secondary" title={summary}>{summary}</span>
          <ChevronDown size={15} className={cn("shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </button>
      </h2>
      <div id={id} hidden={!open}>
        {open && (
          <ul className="divide-y divide-border-strong/40 border-t border-border-strong/40">
            {items.map((item) => (
              <li key={item.id} className="py-2.5 pl-[37px] pr-3 leading-relaxed [overflow-wrap:anywhere]">
                {!single && <h3 className="mb-1 font-bold">{item.title}</h3>}
                {item.body}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
