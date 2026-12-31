import { useEffect, useState } from "react";
import { api } from "@/lib/bridge";
import type { Simulation } from "@/lib/agentHub";
import type { CategoryPolicy, RoutingCategoryView } from "@/lib/routingPolicies";
import { flags } from "@/lib/workbench";
import { useStore } from "@/store";
import { InlineAlert } from "../ui/InlineAlert";
import { Section } from "../ui/Section";
import { Button } from "../ui/Button";
import { RoutingField, RoutingSelect, routingInput } from "./RoutingFields";

export function RouteSimulator({ row, policy }: { row: RoutingCategoryView; policy: CategoryPolicy }) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const [model, setModel] = useState(row.models[0] ?? "");
  const [tokens, setTokens] = useState(1024);
  const [sticky, setSticky] = useState("");
  const [result, setResult] = useState<Simulation>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = (id: string) => row.keys.find(key => key.id === id)?.name || id;
  const latest = result?.latest;
  const signature = JSON.stringify([model, tokens, sticky, policy, row.keys]);
  const [shown, setShown] = useState("");
  useEffect(() => { setResult(undefined); }, [signature]);
  const preview = async () => {
    setBusy(true); setError(""); setResult(undefined);
    try { setResult(await api.simulateRoute(row.categoryId, model.trim(), tokens, sticky || null, policy)); setShown(signature); }
    catch (reason) { setError(String(reason)); } finally { setBusy(false); }
  };
  return <Section title={text("路由模拟", "Route simulator")} actions={<Button size="sm" disabled={busy || !model.trim()} onClick={() => void preview()}>{text("比较选路", "Compare routes")}</Button>}>
    <p className="text-xs text-text-secondary">{text("仅本机试算具体模型，不发送请求、不推进轮询。假设会话绑定有效；预计输入仅用于估价，不改变排序。", "Concrete models only. No requests or rotation changes. Assumes a valid binding; estimated input only affects cost and warnings.")}</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <RoutingField label={text("请求模型", "Model")}><input list="simulate-models" className={routingInput} value={model} onChange={event => setModel(event.target.value)} /><datalist id="simulate-models">{row.models.map(name => <option key={name} value={name} />)}</datalist></RoutingField>
      <RoutingField label={text("预计输入 Token", "Input tokens")}><input type="number" className={routingInput} value={tokens} min={0} max={1e8} onChange={event => setTokens(Math.max(0, Math.min(1e8, Math.trunc(+event.target.value))))} /></RoutingField>
      <RoutingField label={text("已有会话 / 热缓存", "Session / warm route")}><RoutingSelect value={sticky} onChange={event => setSticky(event.target.value)} options={[{ value: "", label: text("新会话", "New session") }, ...row.keys.map(key => ({ value: key.id, label: key.name }))]} /></RoutingField>
    </div>
    {error && <InlineAlert tone="danger">{error}</InlineAlert>}
    {result && shown === signature && <>
      {latest && <InlineAlert>{text("最近请求", "Latest request")} · {new Date(latest.at).toLocaleTimeString()} · {latest.model} · {latest.continuation ? text("续接", "Continuation") : latest.strategy} · {latest.candidates.map(label).join(" → ")} · {text("实际线路", "Served by")}: {latest.served ? label(latest.served) : "—"} · {text("切换", "Retries")} {latest.failures}</InlineAlert>}
      <div className="grid gap-4 sm:grid-cols-2">{(["saved", "draft"] as const).map(mode => <div key={mode} className="min-w-0">
        <h4 className="font-semibold">{mode === "saved" ? text("当前策略", "Saved") : text("修改后", "Draft")}</h4>
        {result[mode].map(option => <div key={option.id} className="break-all border-t border-border py-2 text-xs leading-relaxed">
          <strong>{option.rank ?? "×"} · {label(option.id)}</strong> → {option.real}<br />
          {option.flags.map(flag => flags[flag]?.[zh ? 0 : 1] ?? flag).join(" · ")}
          <div className="text-text-secondary">{text("输入估价", "Est. input")}: {option.estimate === null ? "—" : `$${(option.estimate / 1e9).toFixed(5)}`} {option.remaining !== null && ` · ${text("剩余", "Left")} ${option.remaining.toLocaleString()}`} {option.forecast && ` · ${text("预计耗尽", "Runs out")} ${new Date(option.forecast).toLocaleString()}`}</div>
        </div>)}
      </div>)}</div>
    </>}
  </Section>;
}
