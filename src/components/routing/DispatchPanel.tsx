import { useEffect, useState } from "react";
import { useStore } from "@/store";
import { api } from "@/lib/bridge";
import { defaultAdvanced, defaultProfile, strategies, type Extension, type Profile, type Report, type Strategy } from "@/lib/agentHub";
import type { CategoryPolicy, RoutingCategoryView } from "@/lib/routingPolicies";
import { Button } from "@/components/ui/Button";
import { Section } from "@/components/ui/Section";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { RoutingField, RoutingSelect, routingInput } from "./RoutingFields";
import { RouteSimulator } from "./RouteSimulator";
import { forecast } from "@/lib/workbench";

function localDate(time: number) {
  if (!time) return "";
  return new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function DispatchPanel({ policy, row, busy, change }: {
  policy: CategoryPolicy; row: RoutingCategoryView; busy: boolean; change: (value: CategoryPolicy) => void;
}) {
  const zh = useStore(state => state.lang) === "zh";
  const text = (cn: string, en: string) => zh ? cn : en;
  const settings = policy.advanced ?? defaultAdvanced();
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [batch, setBatch] = useState<string[]>([]);
  const key = row.keys.find(item => item.id === selected) ?? row.keys[0];
  const profiles = settings.profiles;
  const profile = profiles[key?.id] ?? defaultProfile();
  const window = report?.windows[key?.id];
  const projection = forecast(profile, window, Date.now());
  const unconfigured = row.keys.filter(item => item.enabled && !profiles[item.id]?.capacity);
  const update = (patch: Partial<typeof settings>) => change({ ...policy, advanced: { ...settings, ...patch } });
  const edit = (patch: Partial<Profile>) => update({ profiles: { ...profiles, [key.id]: { ...profile, ...patch } } });
  const rule = (index: number, patch: Partial<Extension>) => update({ extensions: settings.extensions.map((item, position) => position === index ? { ...item, ...patch } : item) });
  const keys = row.keys.map(item => ({ value: item.id, label: item.name }));
  const labels = zh ? ["列表优先级", "按回合轮询", "累计用量少的优先", "快重置的优先", "均衡消耗", "健康与额度综合"] : ["Priority", "Round robin by turn", "Least usage", "Soonest reset", "Paced", "Health and pace"];
  const refresh = () => { setError(""); void api.routingInsights(false, true).then(setReport, reason => setError(String(reason))); };
  useEffect(refresh, []);
  return <fieldset disabled={busy} className="min-w-0 space-y-4">
    <Section title={text("同级 Key 调度", "Routing among equivalent keys")} actions={<Button size="sm" variant="outline" onClick={() => setAdvanced(!advanced)}>{advanced ? text("简单模式", "Simple mode") : text("高级模式", "Advanced mode")}</Button>}>
      {error && <InlineAlert tone="danger">{error}</InlineAlert>}
      {report?.writeFailed && <InlineAlert tone="warning">{text("上次账本写入失败，重启可能丢失新记录。请检查磁盘空间和目录权限。", "The last save failed. Check disk space and directory permissions before restarting.")}</InlineAlert>}
      <RoutingField label={text("调度策略", "Strategy")}><RoutingSelect value={settings.strategy} onChange={event => update({ strategy: event.target.value as Strategy })} options={strategies.map((strategy, index) => ({ value: strategy, label: labels[index] }))} /></RoutingField>
      {(["smart", "pace", "dynamic"].includes(settings.strategy) && unconfigured.length > 0) && <InlineAlert tone="warning">
        {text("以下已启用的 Key 还没有设置周期额度：", "Enabled keys without a quota: ")}{unconfigured.map(item => item.name).join(", ")}
      </InlineAlert>}
      <p className="text-xs leading-relaxed text-text-secondary">{text("只调整同等可用的线路；会话保持仍优先。按额度调度时，同组每条 Key 都需配置额度，否则沿用列表顺序。用量为本机代理观测值，不含其他设备，不是厂商硬限额。", "Only equivalent routes are reordered. Affinity still takes precedence. Quota strategies require every peer to have a capacity. Counts cover this proxy only, not provider limits or other devices.")}</p>
      {([ ["sessions", text("记录会话账单（仅可靠会话标识的摘要）", "Track usage by verified session digest")], ["persistCache", text("跨重启保留热缓存线路（需选择缓存感知保持）", "Restore warm routes on restart in cache affinity mode")], ["restoreContacts", text("遮罩模式：仅在本机纯文本回复还原邮箱和手机号，流式文本可能延迟", "Redaction: restore email and phone in local plain text only. Streamed text may be delayed.")] ] as const).map(([name, label]) => <label key={name} className="flex items-center gap-2"><input type="checkbox" checked={settings[name]} onChange={event => update({ [name]: event.target.checked })} />{label}</label>)}
      {settings.persistCache && policy.affinity !== "cache" && <InlineAlert tone="warning">{text("请先在「会话保持」选择缓存感知，否则不会保存热缓存线路。", "Select cache-aware affinity first. Warm routes will not be saved otherwise.")}</InlineAlert>}
      {settings.restoreContacts && (policy.privacy.mode !== "redact" || !policy.privacy.phones && !policy.privacy.emails) && <InlineAlert tone="warning">{text("请在敏感内容中开启遮罩及邮箱或手机号检测。", "Enable redaction and the email or phone detector first.")}</InlineAlert>}
    </Section>
    <RouteSimulator row={row} policy={policy} />
    {key && <Section title={text("线路参数", "Key profile")} actions={<Button size="sm" variant="ghost" onClick={refresh}>{text("刷新用量", "Refresh usage")}</Button>}>
      <RoutingField label="Key"><RoutingSelect value={key.id} options={keys} onChange={event => setSelected(event.target.value)} /></RoutingField>
      <div className="grid gap-3 sm:grid-cols-2">
        {([ ["capacity", text("周期总 Token（0 不跟踪）", "Tokens per window (0 disables)"), 0, 1e12], ["hours", text("周期（小时）", "Window (hours)"), 1, 8760], ["cacheMinutes", text("缓存分钟数（0 使用默认 5 分钟）", "Cache minutes (0 uses 5)"), 0, 1440] ] as const).map(([name, label, min, max]) => <RoutingField key={name} label={label}><input className={routingInput} type="number" min={min} max={max} value={profile[name]} onChange={event => edit({ [name]: Math.max(min, Math.min(max, Math.trunc(Number(event.target.value)))) })} /></RoutingField>)}
        <RoutingField label={text("重置基准（本地时间）", "Reset anchor (local time)")}><input type="datetime-local" className={routingInput} value={localDate(profile.resetAt)} onChange={event => { const time = Date.parse(event.target.value); if (time >= 0) edit({ resetAt: time }); }} /></RoutingField>
      </div>
      {window && profile.capacity > 0 && window.reset > Date.now() && profile.hours > 0 && (window.reset - profile.resetAt) % (profile.hours * 3600000) === 0 && <p className="text-xs text-text-secondary">{text("本周期已观测", "Observed")} {window.used.toLocaleString()} / {profile.capacity.toLocaleString()} Token · {text("重置", "Resets")} {new Date(window.reset).toLocaleString()}</p>}
      <label className="flex items-center gap-2"><input type="checkbox" checked={profile.inferWrite} onChange={event => edit({ inferWrite: event.target.checked })} />{text("未报告缓存时，按输入量推断保持（不计作缓存命中）", "Infer affinity from input if cache use is absent; no billing impact")}</label>
      {key.protocol === "gemini" && <InlineAlert>{text("Gemini 原生线路：模型发现、健康检查、对话测试和大脑聚合均使用原生接口。", "Native Gemini is also used for discovery, probes, key chat and aggregation.")}</InlineAlert>}
      {profile.gemini && <Button size="sm" variant="outline" onClick={() => edit({ gemini: false })}>{text("关闭旧版 Gemini 代理适配", "Disable legacy Gemini transport")}</Button>}
      {profile.capacity > 0 && <>
        <InlineAlert tone={projection?.early ? "warning" : "info"}>{!projection ? text("至少需要 4 次用量、覆盖 5 分钟才能预测。", "Forecast requires four reports over five minutes.") : projection.early ? `${text("预计在重置前用完：", "Projected depletion: ")}${new Date(projection.at).toLocaleString()}` : text("按本机消耗速度，预计可用至重置。", "Local usage is on track until reset.")}</InlineAlert>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!profile.adaptive} onChange={event => edit({ adaptive: event.target.checked })} />{text("预测提前耗尽时，在额度策略同级候选中后移", "Defer if likely to run out early in quota strategies")}</label>
        <div className="flex flex-wrap items-center gap-2 text-xs">{text("系统提醒阈值（%）", "System alerts (%)")}
          {(profile.alerts ?? []).map((value, index) => <label key={index} className="flex items-center gap-1"><input type="number" min={1} max={100} className="sr-control w-16 p-1" value={value} onChange={event => edit({ alerts: profile.alerts?.map((level, position) => position === index ? Math.max(1, Math.min(100, Math.trunc(+event.target.value))) : level) })} /><button type="button" aria-label={text("删除阈值", "Remove threshold")} onClick={() => edit({ alerts: profile.alerts?.filter((_, position) => position !== index) })}>×</button></label>)}
          <Button size="sm" variant="ghost" disabled={(profile.alerts?.length ?? 0) >= 5} onClick={() => edit({ alerts: profile.alerts?.length ? [...profile.alerts, 99] : [70, 85, 95] })}>{profile.alerts?.length ? "+" : text("开启 70 / 85 / 95", "Enable 70 / 85 / 95")}</Button>
        </div>
      </>}
      {advanced && row.keys.length > 1 && <details className="space-y-2 text-xs"><summary className="cursor-pointer">{text("批量复制额度、预警与缓存参数", "Copy quota, alerts and cache settings")}</summary>
        <div className="flex flex-wrap gap-3">{row.keys.filter(item => item.id !== key.id).map(item => <label key={item.id}><input type="checkbox" checked={batch.includes(item.id)} onChange={event => setBatch(event.target.checked ? [...batch, item.id] : batch.filter(id => id !== item.id))} /> {item.name}</label>)}</div>
        <Button variant="outline" size="sm" disabled={!batch.some(id => id !== key.id)} onClick={() => {
          const updated = { ...profiles };
          for (const item of row.keys) if (item.id !== key.id && batch.includes(item.id)) updated[item.id] = { ...profile, gemini: !!profiles[item.id]?.gemini };
          update({ profiles: updated }); setBatch([]);
        }}>{text("应用到所选草稿", "Apply to selected drafts")}</Button>
      </details>}
    </Section>}
    {advanced && <>
    <Section title={text("路由扩展", "Routing extensions")} actions={<Button size="sm" variant="outline" disabled={!key || settings.extensions.length >= 32} onClick={() => update({ extensions: [...settings.extensions, { id: crypto.randomUUID(), keyId: key.id, modelPrefix: "", effect: "observe", enabled: true }] })}>{text("添加规则", "Add rule")}</Button>}>
      <p className="text-xs text-text-secondary">{text("按请求模型前缀匹配，空值匹配全部。首条排序规则生效，计数使用实际模型。只允许内置动作，不执行脚本。", "First matching rank rule by requested model prefix wins. Blank matches all. Counters use real models. Built-in actions only.")}</p>
      {settings.extensions.map((item, index) => <div key={item.id} className="flex flex-wrap items-end gap-2">
        <RoutingField label="Key"><RoutingSelect value={item.keyId} options={keys} onChange={event => rule(index, { keyId: event.target.value })} /></RoutingField>
        <RoutingField label={text("模型前缀", "Model prefix")}><input className={routingInput} value={item.modelPrefix} maxLength={128} onChange={event => rule(index, { modelPrefix: event.target.value })} /></RoutingField>
        <RoutingField label={text("动作", "Action")}><RoutingSelect value={item.effect} onChange={event => rule(index, { effect: event.target.value as Extension["effect"] })} options={[{ value: "observe", label: text("仅计数", "Observe") }, { value: "prefer", label: text("优先", "Prefer") }, { value: "defer", label: text("后移", "Defer") }]} /></RoutingField>
        <label className="flex items-center gap-1 py-2"><input type="checkbox" checked={item.enabled} onChange={event => rule(index, { enabled: event.target.checked })} />{text("启用", "Enabled")} · {report?.observations[`${row.categoryId}:${item.id}`] ?? 0}</label>
        <Button size="sm" variant="ghost" onClick={() => update({ extensions: settings.extensions.filter(value => value !== item) })}>{text("移除", "Remove")}</Button>
      </div>)}
    </Section>
    </>}
  </fieldset>;
}
