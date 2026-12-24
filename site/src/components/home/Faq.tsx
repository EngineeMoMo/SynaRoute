import { Plus } from "lucide-react";
import { useT } from "@/hooks/useLang";

const ITEMS = [
  { questionKey: "faq.free.q", answerKey: "faq.free.a" },
  { questionKey: "faq.running.q", answerKey: "faq.running.a" },
  { questionKey: "faq.manual.q", answerKey: "faq.manual.a" },
  { questionKey: "faq.update.q", answerKey: "faq.update.a" },
  { questionKey: "faq.source.q", answerKey: "faq.source.a" },
  { questionKey: "faq.help.q", answerKey: "faq.help.a" },
];

/** 用浏览器自带的 <details>：不需要脚本，页内搜索也能找到收起的内容。 */
export function Faq() {
  const t = useT();
  return (
    <section aria-labelledby="faq-title" className="section wrap grid gap-x-20 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <h2 id="faq-title" className="title-section">
        {t("faq.heading")}
      </h2>
      <div className="faq divide-y divide-border border-y border-border">
        {ITEMS.map(({ questionKey, answerKey }) => (
          <details key={questionKey} className="group">
            <summary className="flex cursor-pointer items-center justify-between gap-6 py-6 font-title text-[1.25rem] font-semibold leading-snug tracking-[-0.012em] transition-colors hover:text-primary">
              {t(questionKey)}
              <Plus
                size={22}
                strokeWidth={1.8}
                className="shrink-0 text-text-secondary transition-transform duration-300 group-open:rotate-45"
                aria-hidden="true"
              />
            </summary>
            <p className="-mt-1 max-w-[42em] pb-7 text-text-secondary">{t(answerKey)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
