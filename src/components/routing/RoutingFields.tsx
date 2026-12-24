import type { ReactNode, SelectHTMLAttributes } from "react";
import { useT } from "@/lib/useT";
import type { RoutingSyncResult } from "@/lib/routingPolicies";

export const routingInput = "sr-control w-full min-w-0 px-2.5 py-2 disabled:opacity-50";

export function RoutingField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0"><span className="mb-1 block text-xs text-text-secondary">{label}</span>{children}</label>;
}

export function RoutingSelect({ options, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] }) {
  const t = useT();
  const value = String(props.value ?? "");
  return (
    <select {...props} className="sr-control h-9 w-full min-w-0 px-2 disabled:opacity-50">
      {value && !options.some((o) => o.value === value) && <option value={value}>{t("routing.scene.unavailable", { value })}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

const SYNC_STATUS = ["synced", "managed", "unchanged", "stopped", "not_managed", "manual", "failed"];

/** 每个客户端的同步结果。外层常驻，读屏才能念出后来出现的内容。 */
export function RoutingSyncResults({ results }: { results: RoutingSyncResult[] }) {
  const t = useT();
  return (
    <div role="status" className="sr-rows">
      {results.map((result) => (
        <div key={result.categoryId} className="py-2 text-xs leading-relaxed">
          <p className="text-sm">
            <span className="mr-3 font-bold">{t(`nav.${result.categoryId}`)}</span>
            {t(`routing.sync.${SYNC_STATUS.includes(result.status) ? result.status : "failed"}`)}
          </p>
          <p className="break-words text-text-secondary">{result.message}</p>
          {result.backupDir && <p className="break-all text-text-secondary">{t("routing.backup", { path: result.backupDir })}</p>}
        </div>
      ))}
    </div>
  );
}
