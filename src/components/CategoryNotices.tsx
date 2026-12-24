import { useId, useState, type ReactNode } from "react";
import { AlertCircle, AlertTriangle } from "lucide-react";
import { RowToggle } from "@/components/ui/RowToggle";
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
  const single = items.length === 1 ? items[0] : null;
  const summary = single ? single.hint : items.map((item) => item.title).join(t("common.listSep"));
  return (
    <section
      aria-label={t("category.notices")}
      className="text-[13px]"
    >
      <h2>
        <RowToggle
          icon={danger ? AlertCircle : AlertTriangle}
          color={danger ? "bg-danger" : "bg-warning"}
          title={single ? single.title : t("category.noticeCount", { n: items.length })}
          open={open}
          onToggle={() => setOpen((value) => !value)}
          controls={id}
        >
          <span className="min-w-0 flex-1 truncate text-text-secondary" title={summary}>{summary}</span>
        </RowToggle>
      </h2>
      <div id={id} hidden={!open}>
        {open && (
          <ul className="sr-rows pb-1.5 pl-[50px] pr-3.5">
            {items.map((item) => (
              <li key={item.id} className="py-3 leading-relaxed [overflow-wrap:anywhere] first:pt-1">
                {!single && <h3 className="mb-1 font-semibold">{item.title}</h3>}
                {item.body}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
