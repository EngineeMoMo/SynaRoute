import { createContext, useContext, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { applyHead, describePage, type HeadInput, type PageHead } from "@/lib/head";

/** 预渲染时用来把页面的 <head> 信息带出来；浏览器里没有它。 */
export const HeadCollector = createContext<{ head: PageHead | null } | null>(null);

/**
 * 设置当前页面的标题、描述和搜索引擎标签。
 *
 * 不引 react-helmet 之类的库：要做的只是往 <head> 里写十几个标签。
 */
export function useSeo({ title, description, lang, type, indexable }: Omit<HeadInput, "pathname">) {
  const { pathname } = useLocation();
  const collector = useContext(HeadCollector);
  if (collector) collector.head = describePage({ title, description, lang, type, indexable, pathname });

  useEffect(() => {
    applyHead(describePage({ title, description, lang, type, indexable, pathname }));
  }, [title, description, lang, type, indexable, pathname]);
}
