import { useEffect, useState } from "react";
import type { Catalog, ServerStats } from "@/lib/agentHub";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { InlineAlert } from "./ui/InlineAlert";

export function McpServiceStatus({ catalog, busy }: { catalog: Catalog; busy: boolean }) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const [stats, setStats] = useState<Record<string, ServerStats>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    if (busy) return;
    let active = true, reading = false;
    let timer: number | undefined;
    const update = async () => {
      window.clearTimeout(timer);
      if (document.hidden || reading) return;
      reading = true;
      try {
        const report = await api.agentServiceStats();
        if (active) { setStats(report); setError(""); }
      } catch (reason) { if (active) setError(String(reason)); }
      finally {
        reading = false;
        if (active && !document.hidden) timer = window.setTimeout(update, 5000);
      }
    };
    void update();
    document.addEventListener("visibilitychange", update);
    return () => { active = false; window.clearTimeout(timer); document.removeEventListener("visibilitychange", update); };
  }, [catalog.revision, busy]);
  return <div className="space-y-2 text-xs">
    <p className="text-text-secondary">{text("已保存服务 · 本次运行统计，每 5 秒更新，不记录调用参数。", "Saved services · in-memory metrics, refreshed every 5 s. No arguments logged.")}</p>
    {error && <InlineAlert tone="warning">{error}</InlineAlert>}
    {catalog.servers.map(server => {
      const record = Object.prototype.hasOwnProperty.call(stats, server.name) ? stats[server.name] : undefined;
      return <div key={server.name} className="space-y-1 break-all tabular-nums">
        <p><strong>{server.name}</strong> · {text("调用", "Calls")} {record?.calls ?? 0} · {text("进行中", "Active")} {record?.active ?? 0} · {text("成功率", "Success")} {record?.calls ? `${(100 * record.successes / record.calls).toFixed(1)}%` : "—"} · {text("平均耗时", "Mean")} {record?.calls ? `${Math.round(record.totalMs / record.calls)} ms` : "—"}</p>
        {record?.lastError && <p>{text("最近错误", "Last error")} {record.errorAt && new Date(record.errorAt).toLocaleString()} · {record.lastError}</p>}
        {record?.changed && <InlineAlert tone="warning">{text("工具列表已变化，请检查白名单。", "Tool list changed. Review the allowlist.")}</InlineAlert>}
      </div>;
    })}
  </div>;
}
