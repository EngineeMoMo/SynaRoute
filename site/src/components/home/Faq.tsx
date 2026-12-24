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
    <section aria-labelledby="faq-title" className="border-t border-border">
      <div className="wrap grid gap-x-16 gap-y-8 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:py-24">
        <h2 id="faq-title" className="title-section">
          {t("faq.heading")}
        </h2>
        <div className="border-t border-border">
          {ITEMS.map(({ questionKey, answerKey }) => (
            <details key={questionKey} className="group border-b border-border">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-lg font-bold [&::-webkit-details-marker]:hidden">
                {t(questionKey)}
                <Plus
                  className="h-5 w-5 shrink-0 text-text-secondary transition-transform duration-200 group-open:rotate-45"
                  aria-hidden="true"
                />
              </summary>
              <p className="max-w-[44em] pb-5 leading-relaxed text-text-secondary">{t(answerKey)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
