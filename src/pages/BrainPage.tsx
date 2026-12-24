import { usePolling } from "@/lib/usePolling";
import { FALLBACK_POLL_MS } from "@/lib/useBackendEvents";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { RadioList } from "@/components/ui/RadioList";
import { Section } from "@/components/ui/Section";
import { SettingRow } from "@/components/ui/SettingRow";
import { Switch } from "@/components/ui/Switch";
import { Button, IconButton } from "@/components/ui/Button";
import { Status } from "@/components/ui/Badge";
import { Choices } from "@/components/ui/Choices";
import { Field } from "@/components/ui/Field";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PageHeader } from "@/components/ui/PageHeader";
import { PopoverPanel, usePopover } from "@/components/ui/Popover";
import { Tooltip } from "@/components/ui/Tooltip";
import { ToggleRow } from "@/components/ToggleRow";
import { HealthBadge } from "@/components/HealthBadge";
import { BrandIcon } from "@/components/BrandIcon";
import { DecisionPanel } from "@/components/DecisionPanel";
import { NativeEffortPanel } from "@/components/NativeEffortPanel";
import { BrainRunPanel } from "@/components/BrainRunPanel";
import { computeQuickFill, hasBrainMember } from "@/lib/brainQuickStart";
import { probeKeyHealth } from "@/lib/keyHealth";
import { CodegraphPanel } from "@/components/CodegraphPanel";
import { useT } from "@/lib/useT";
import { formatRelativeTime } from "@/lib/utils";
import type { TFunc } from "@/lib/i18n";
import type { AggregateMode, BrainConfig, CategoryType, ProviderKey } from "@/types";
import type { RecentWorkdir } from "@/types";
import { Check, History, Plus, X, Save, Wand2, FolderOpen } from "lucide-react";

const CATEGORIES = ["claude-cli", "claude-desktop", "codex"] as const satisfies readonly CategoryType[];

/** 大脑聚合配置页（FR-013 ~ FR-017）——按端分类独立配置 */
export function BrainPage() {
  const t = useT();
  const showToast = useStore((s) => s.showToast);
  const vendors = useStore((s) => s.vendors);
  const loadVendors = useStore((s) => s.loadVendors);
  // 本页独立维护分类，不跟随侧栏，使三端聚合配置互相隔离
  const [category, setCategory] = useState<CategoryType>("claude-cli");
  // 当前分类的 ref 镜像：供**异步回调**判断「返回时用户是否已切走」。
  // 回调闭包捕获的是发起那一刻的 category，用它写 state 会造成切分类串台。
  const categoryRef = useRef(category);
  categoryRef.current = category;
  const [keys, setKeys] = useState<ProviderKey[]>([]);
  const [config, setConfig] = useState<BrainConfig | null>(null);
  const [savedConfig, setSavedConfig] = useState<BrainConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const configRef = useRef(config);
  configRef.current = config;
  const dirty = config !== savedConfig;
  const noDecider = config?.enabled && !config.deciderRef;

  // 本分类是否已把 synaroute MCP 写进对应客户端配置（Codex config.toml / CLI ~/.claude.json）。
  // 与聚合配置分开：聚合配好只是「有内容」，还得接入客户端，客户端才能调 synaroute_ai。
  const [mcpRegistered, setMcpRegistered] = useState<boolean | null>(null);
  const [mcpBusy, setMcpBusy] = useState(false);
  // 首屏加载失败的原因。`null` = 没失败（正在加载或已加载好）。
  // 没有它的话首屏三个 IPC 任一失败就永久停在「加载中…」——无错误、无重试、无从下手。
  const [loadError, setLoadError] = useState<string | null>(null);

  // 自定义厂商图标查找（成员行的品牌图标用）
  const vendorIcon = (vid?: string) => vendors.find((v) => v.id === vid)?.icon;

  useEffect(() => {
    void loadVendors();
  }, [loadVendors]);

  const loadGenRef = useRef(0);
  const loadBrain = useCallback(
    async (cat: CategoryType) => {
      const gen = ++loadGenRef.current;
      setLoadError(null);
      setConfig(null);
      setSavedConfig(null);
      setSaving(false);
      setMcpRegistered(null);
      try {
        const [cfg, ks, preview] = await Promise.all([
          api.getBrainConfig(cat),
          api.listKeys(cat),
          api.getToolConfigPreview(cat),
        ]);
        if (gen !== loadGenRef.current) return; // 已被更晚的加载取代，丢弃本次结果
        configRef.current = cfg;
        setConfig(cfg);
        setSavedConfig(cfg);
        setKeys(ks);
        setMcpRegistered(preview.mcpRegistered);
      } catch (e) {
        if (gen !== loadGenRef.current) return;
        const msg = String((e as Error)?.message ?? e);
        console.error("loadBrain failed", e);
        setLoadError(msg);
      }
    },
    [],
  );

  useEffect(() => {
    void loadBrain(category);
    return () => { ++loadGenRef.current; };
  }, [category, loadBrain]);

  // 一键接入/断开：把本分类的 synaroute MCP 写入（或移出）对应客户端配置。
  // 免去用户绕到「配置预览」弹窗底部——配好聚合的地方直接接入。
  const toggleMcp = async () => {
    setMcpBusy(true);
    try {
      if (mcpRegistered) {
        await api.unregisterMcpForCategory(category);
        if (category === categoryRef.current) setMcpRegistered(false);
      } else {
        await api.registerMcpForCategory(category);
        if (category === categoryRef.current) setMcpRegistered(true);
      }
    } catch (e) {
      showToast("error", String((e as Error)?.message ?? e));
    } finally {
      setMcpBusy(false);
    }
  };

  const checkKeyHealth = async (key: ProviderKey) => {
    const generation = loadGenRef.current;
    const isCurrent = () => generation === loadGenRef.current && key.categoryId === categoryRef.current;
    try {
      await probeKeyHealth(key, isCurrent, setKeys);
    } catch (error) {
      if (isCurrent()) showToast("error", String((error as Error)?.message ?? error));
    }
  };

  const update = (patch: Partial<BrainConfig>) => {
    if (!config) return;
    setConfig({ ...config, ...patch });
  };

  const save = async (next: BrainConfig) => {
    if (saving || next.categoryId !== categoryRef.current) return false;
    const generation = loadGenRef.current;
    setSaving(true);
    try {
      await api.saveBrainConfig(next);
      if (generation !== loadGenRef.current || category !== categoryRef.current) return false;
      setSavedConfig(next);
      if (configRef.current !== config) {
        showToast("error", t("brain.saveChanged"));
        return false;
      }
      setConfig(next);
      configRef.current = next;
      return true;
    } catch (error) {
      showToast("error", String((error as Error)?.message ?? error));
      return false;
    } finally {
      if (generation === loadGenRef.current) setSaving(false);
    }
  };

  const memberChecked = (keyId: string, model: string) =>
    !!config && hasBrainMember(config.members, keyId, model);

  const addMember = (keyId: string, input: string) => {
    const model = input.trim();
    if (!config || !model || memberChecked(keyId, model)) return;
    update({
      members: [...config.members, { id: `bm_${keyId}_${model}`, keyId, modelName: model }],
    });
  };

  const removeMember = (keyId: string, model: string) => {
    if (!config) return;
    update({ members: config.members.filter((m) => !(m.keyId === keyId && m.modelName === model)) });
  };

  const quickFill = () => {
    if (!config) return;
    const patch = computeQuickFill(config, keys);
    if (!patch) {
      showToast("error", t("brain.quickFillNoKeys"));
      return;
    }
    update(patch);
    showToast("success", t("brain.quickFillDone", { n: patch.members.length }));
  };

  // 就地改成员模型（无需删了重加）。避免与同 Key 下已有成员重复。
  const updateMemberModel = (memberId: string, newModel: string) => {
    if (!config || !newModel.trim()) return;
    const target = config.members.find((m) => m.id === memberId);
    if (!target || memberChecked(target.keyId, newModel)) return;
    const model = newModel.trim();
    update({
      // **id 必须随模型同步重算**（`bm_${keyId}_${model}` 是确定性 id）：只改 modelName
      // 保留旧 id 的话，改完 m1→m2 后添加器里 m1 不再显示已加，再加 k1/m1 会生成与旧行
      // **相同的 id** —— 此后按 id 匹配的下拉联动会把两行同时改掉（用户改 A 行 B 行跟着变）、
      // React 列表 key 重复、去重护栏失效、重复 id 落盘。
      members: config.members.map((m) =>
        m.id === memberId ? { ...m, id: `bm_${m.keyId}_${model}`, modelName: model } : m,
      ),
    });
  };

  if (!config || config.categoryId !== category) {
    return (
      <div className="sr-scroll h-full">
        <BrainHeader category={category} setCategory={setCategory} />
        <div className="sr-page-body">
          {loadError ? (
            /* 加载失败必须**可见且可重试**：原先无 catch，任一 IPC 失败就永久停在
               「加载中…」——没有原因、没有出路，用户只能切页再切回来赌一次。 */
            <InlineAlert
              tone="danger"
              role="alert"
              action={
                <Button variant="outline" size="sm" onClick={() => void loadBrain(category)}>
                  {t("common.retry")}
                </Button>
              }
            >
              <p className="font-bold">{t("brain.loadFailed")}</p>
              <p className="max-h-40 overflow-auto whitespace-pre-wrap break-all">{loadError}</p>
            </InlineAlert>
          ) : (
            <p role="status" className="text-text-secondary">{t("common.loading")}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="sr-scroll h-full scroll-pb-20">
      <BrainHeader category={category} setCategory={setCategory} enabled={config.enabled} onToggle={(enabled) => update({ enabled })} />

      <div className="sr-page-body pb-3.5">
        <BrainRunPanel key={category} config={config} keys={keys} dirty={dirty} saving={saving} onSave={save} />

        <Section id="brain-project" title={t("brain.projectTitle")}>
          <WorkDirBlock t={t} config={config} update={update} />
        </Section>

        {/* 接入到客户端：配好聚合后一键把 synaroute MCP 写进对应客户端配置（本分类），
            免去绕到「配置预览」弹窗底部。这是「客户端能不能调 synaroute_ai」的关键一步。 */}
        <Section title={t("brain.mcpConnectTitle")}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="min-w-0 max-w-[46rem] flex-1 basis-64 text-xs leading-relaxed text-text-secondary">
              {t("brain.mcpConnectDesc", { client: t(`nav.${category}`) })}
            </p>
            <div className="flex items-center gap-3">
              {mcpRegistered != null && (
                <Status tone={mcpRegistered ? "success" : "neutral"} className="text-xs text-text-secondary">
                  {mcpRegistered ? t("brain.mcpConnected") : t("brain.mcpNotConnected")}
                </Status>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={mcpBusy || mcpRegistered == null}
                onClick={() => void toggleMcp()}
              >
                {mcpBusy
                  ? t("common.loading")
                  : mcpRegistered
                    ? t("brain.mcpDisconnect")
                    : t("brain.mcpConnect")}
              </Button>
            </div>
          </div>
        </Section>

        {/* 成员选择（FR-014）——先选 Key 再二级选模型，不默认带入所有 Key */}
        <Section
          title={t("brain.membersTitle")}
          actions={
            /* 一键快速配置：新用户免去逐个手选，点一下自动填成员 + 决策者。
               说明较长（要交代它会动哪些字段、还得点保存），原生 title 承载不住：
               无换行控制、字号由系统定，长句会挤成一坨。 */
            <Tooltip content={t("brain.quickFillHint")} side="right">
              <Button size="sm" variant="outline" onClick={quickFill}><Wand2 size={14} aria-hidden />{t("brain.quickFill")}</Button>
            </Tooltip>
          }
        >
          {keys.length === 0 ? (
            <p className="text-xs text-text-secondary">{t("brain.noKeys", { category: t(`nav.${category}`) })}</p>
          ) : (
            <>
              {config.members.length === 0 ? (
                <p className="text-xs text-text-secondary">{t("brain.noMembers")}</p>
              ) : (
                <div className="sr-rows">
                  {config.members.map((m) => {
                    const k = keys.find((x) => x.id === m.keyId);
                    return (
                      <div key={m.id} className="flex items-center gap-3 py-2 first:pt-0">
                        <BrandIcon hint={k?.vendor ?? m.modelName} fallbackLabel={k?.name} iconUrl={k?.icon ?? vendorIcon(k?.vendor)} size={24} />
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                          {/* 🔴 禁用标识：聚合会**静默跳过**禁用成员，而此前只有「添加时」的选择器带它（2026-08-29 真实踩坑：两个成员实际只有一个参与） */}
                          <div className="min-w-0 flex-1 basis-32">
                            <div className="truncate" title={k?.name ?? m.keyId}>{k && !k.enabled && !k.allowInAggregate ? `${k.name}${t("brain.keyDisabledSuffix")}` : (k?.name ?? m.keyId)}</div>
                            {/* 成员的健康状态最容易被误读：「连不上」不会让整轮聚合失败，只是这个成员可能没有结果。 */}
                            {k && (
                              <Tooltip content={t("brain.memberHealthTip")} side="top">
                                <span className="block w-fit text-xs leading-4"><HealthBadge health={k.health} /></span>
                              </Tooltip>
                            )}
                          </div>
                          {k && k.models.length > 0 ? (
                            // 就地改模型：下拉选该 Key 的模型（含当前值，手动加的也保底可见）。
                            // 提示要点明「改完要保存」——本页改动只进内存，不说清会有人改完就关页面。
                            <Tooltip content={t("brain.memberModelTip")} side="top">
                              <select
                                aria-label={t("brain.memberModelOf", { name: k.name })}
                                value={m.modelName}
                                onChange={(e) => updateMemberModel(m.id, e.target.value)}
                                className="sr-control h-8 w-64 max-w-full px-2 text-xs"
                              >
                                {!k.models.some((mm) => mm.realName === m.modelName) && (
                                  <option value={m.modelName}>{m.modelName}</option>
                                )}
                                {k.models.map((mm) => (
                                  <option key={mm.realName} value={mm.realName}>{mm.realName}</option>
                                ))}
                              </select>
                            </Tooltip>
                          ) : (
                            <div className="min-w-0 truncate text-xs text-text-secondary" title={m.modelName}>{m.modelName}</div>
                          )}
                        </div>
                        <Tooltip content={t("brain.memberRemoveTip")} side="top">
                          <IconButton variant="ghost" label={t("common.remove")} onClick={() => removeMember(m.keyId, m.modelName)} icon={<X size={15} />} />
                        </Tooltip>
                      </div>
                    );
                  })}
                </div>
              )}
              {/* 添加成员：先选 Key 再选模型 */}
              <MemberPicker
                t={t}
                keys={keys}
                onCheckHealth={checkKeyHealth}
                isChecked={memberChecked}
                onAdd={addMember}
              />
            </>
          )}
        </Section>

        {/* 决策者 + 汇总模型 */}
        <Section title={t("brain.decisionTitle")}>
          <KeyModelSelect
            label={t("brain.decider")}
            hint={t("brain.deciderHint")}
            t={t}
            keys={keys}
            value={config.deciderRef ?? ""}
            onChange={(v) => update({ deciderRef: v || undefined })}
          />
          <KeyModelSelect
            label={t("brain.summarizer")}
            hint={t("brain.summarizerHint")}
            t={t}
            keys={keys}
            value={config.summarizerRef ?? ""}
            emptyLabel={t("brain.summarizerReuse")}
            onChange={(v) => update({ summarizerRef: v || undefined })}
          />
        </Section>

        {/* 聚合方式 + 并发 + 超时（FR-017 / CON-4） */}
        <Section title={t("brain.strategyTitle")}>
          <div>
            <p className="mb-1.5 text-xs text-text-secondary">{t("brain.aggregateMode")}</p>
            <RadioList<AggregateMode>
              label={t("brain.aggregateMode")}
              value={config.aggregateMode}
              onChange={(aggregateMode) => update({ aggregateMode })}
              className="grid gap-x-8 gap-y-3 space-y-0 sm:grid-cols-2"
              items={[
                { value: "compressed", label: t("brain.modeCompressedTitle"), desc: t("brain.modeCompressedDesc") },
                { value: "full", label: t("brain.modeFullTitle"), desc: t("brain.modeFullDesc") },
              ]}
            />
          </div>
          {/* 并发上限此前**完全没有说明**（下面那段 hint 只讲超时）：
              成员数超过上限时会怎样（排队分批，而不是被丢掉）是个真实疑问。 */}
          <NumberField
            label={t("brain.concurrency")}
            hint={t("brain.concurrencyHint")}
            value={config.concurrencyLimit}
            min={1}
            max={10}
            onChange={(v) => update({ concurrencyLimit: v })}
          />
          <NumberField
            label={t("brain.totalTimeout")}
            hint={t("brain.totalTimeoutHint")}
            value={config.totalTimeoutMs}
            min={10000}
            max={1800000}
            step={5000}
            onChange={(v) => update({ totalTimeoutMs: v })}
          />
        </Section>

        {/* 文件检索配置 */}
        <Section title={t("brain.retrievalSection")}>
          <ToggleRow
            title={t("brain.retrievalTitle")}
            desc={t("brain.retrievalDesc")}
            checked={config.retrievalEnabled}
            onChange={(v) => update({ retrievalEnabled: v })}
          />
          {config.retrievalEnabled && (
            <>
              <NumberField
                label={t("brain.maxContextTokens")}
                value={config.maxContextTokens ?? 50000}
                min={5000}
                max={500000}
                step={5000}
                onChange={(v) => update({ maxContextTokens: v })}
              />
              <CodegraphPanel t={t} categoryId={category} workDir={config.workDir} autoFollow={config.autoFollowActive ?? false} />
            </>
          )}
        </Section>

        {/*
          工具调用：独立一块，不塞进「文件检索」里 —— 两者互不依赖（工具可以在检索关闭时用，
          工作目录由 MCP 的 cwd / 自动跟随 / 手工目录任一提供）。默认关，且开启后必须把
          「会增加额度消耗」摊在用户眼前：每一轮都要重发完整历史，成本不是线性的。
        */}
        <Section title={t("brain.toolsSection")}>
          <ToggleRow
            title={t("brain.toolsTitle")}
            desc={t("brain.toolsDesc")}
            cost={t("brain.toolsCost")}
            checked={config.toolsEnabled ?? false}
            onChange={(v) => update({ toolsEnabled: v })}
          />
          {config.toolsEnabled && (
            <>
              <NumberField
                label={t("brain.maxToolRounds")}
                hint={t("brain.toolsRoundsHint")}
                value={config.maxToolRounds ?? 6}
                min={2}
                max={12}
                step={1}
                onChange={(v) => update({ maxToolRounds: v })}
              />
              <NumberField
                label={t("brain.toolCtxBudget")}
                hint={t("brain.toolCtxBudgetHint")}
                value={config.toolCtxBudgetChars ?? 60000}
                min={0}
                max={400000}
                step={1000}
                onChange={(v) => update({ toolCtxBudgetChars: v })}
              />
              <NumberField
                label={t("brain.toolResultCap")}
                hint={t("brain.toolResultCapHint")}
                value={config.toolResultCapChars ?? 8000}
                min={0}
                max={40000}
                step={500}
                onChange={(v) => update({ toolResultCapChars: v })}
              />
              <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("brain.toolsWorkDirHint")}</p>
              <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("brain.toolsSafetyHint")}</p>
            </>
          )}
        </Section>

        <DecisionPanel key={`decision-${category}`} category={category} brain={config} keys={keys} />
        <NativeEffortPanel key={`native-${category}`} category={category} workDir={config.workDir} autoFollowActive={config.autoFollowActive} />

        {(dirty || noDecider) && <div className={dirty ? "sr-dock" : "sr-dock pl-5"}>
          {dirty && <Button onClick={() => void save(config).then((ok) => { if (ok) showToast("success", t("common.saved")); })} disabled={saving}><Save size={15} aria-hidden />{t("brain.saveConfig")}</Button>}
          {dirty && <span role="status" className="text-xs text-text-secondary">{t("brain.unsaved")}</span>}
          {noDecider && <span className="text-xs text-warning">{t("brain.noDecider")}</span>}
        </div>}
      </div>
    </div>
  );
}

/** 页头：标题、总开关、客户端切换（各客户端的聚合配置互相独立）。没读到配置时不给开关。 */
function BrainHeader({
  category,
  setCategory,
  enabled = false,
  onToggle,
}: {
  category: CategoryType;
  setCategory: (c: CategoryType) => void;
  enabled?: boolean;
  onToggle?: (enabled: boolean) => void;
}) {
  const t = useT();
  return (
    <PageHeader
      title={t("brain.title")}
      description={t("brain.subtitle")}
      actions={
        onToggle && (
          <label className="flex items-center gap-2.5" title={t("brain.enableDesc")}>
            {t("brain.enableTitle")}
            <Switch aria-label={t("brain.enableTitle")} checked={enabled} onCheckedChange={onToggle} />
          </label>
        )
      }
      tabs={
        <Choices
          chips
          label={t("routing.category")}
          value={category}
          items={CATEGORIES.map((value) => ({ value, label: t(`nav.${value}`) }))}
          onChange={setCategory}
        />
      }
    />
  );
}

const selectClass = "sr-control h-9 w-full min-w-0 px-2.5 text-sm";

/** 选 Key 的下拉项。禁用的 Key 必须带标识：聚合运行时会跳过禁用成员（gather_members），
    决策者、汇总者用到它则直接报错（call_ref 的 enabled 检查）。长得和启用的一样的话，
    用户会选进来一个「永远不参与」的成员，结果面板少一位专家还查不出原因。 */
function KeyOptions({ keys, t }: { keys: ProviderKey[]; t: TFunc }) {
  return (
    <>
      {keys.map((key) => (
        <option key={key.id} value={key.id}>
          {key.enabled || key.allowInAggregate ? key.name : `${key.name}${t("brain.keyDisabledSuffix")}`}
        </option>
      ))}
    </>
  );
}

/** 成员添加器：先选 Key（可就地健康检测），再选该 Key 下的模型加入聚合 */
function MemberPicker({
  t,
  keys,
  onCheckHealth,
  isChecked,
  onAdd,
}: {
  t: TFunc;
  keys: ProviderKey[];
  onCheckHealth: (key: ProviderKey) => void;
  isChecked: (keyId: string, model: string) => boolean;
  onAdd: (keyId: string, model: string) => void;
}) {
  const [selKey, setSelKey] = useState("");
  const [manual, setManual] = useState("");
  const k = keys.find((x) => x.id === selKey);
  const canJoin = !!k && !!manual.trim() && !isChecked(k.id, manual);

  return (
    <div className="space-y-2.5">
      {/* 第一级：选 Key */}
      <Field label={t("brain.addMember")}>
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label={t("brain.addMember")}
            value={selKey}
            onChange={(e) => { setSelKey(e.target.value); setManual(""); }}
            className={`${selectClass} flex-1 basis-56`}
          >
            <option value="">{t("brain.pickKeyPlaceholder")}</option>
            <KeyOptions keys={keys} t={t} />
          </select>
          {k && (
            <>
              <HealthBadge health={k.health} />
              <Button
                size="sm"
                variant="outline"
                disabled={k.health.status === "checking"}
                onClick={() => onCheckHealth(k)}
              >
                {t("brain.checkKeyHealth")}
              </Button>
            </>
          )}
        </div>
      </Field>

      {/* 第二级：选该 Key 下的模型 */}
      {k && (
        <>
          {k.models.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {k.models.map((m) => {
                const added = isChecked(k.id, m.realName);
                return (
                  <Button
                    key={m.realName}
                    size="sm"
                    variant="outline"
                    disabled={added}
                    onClick={() => onAdd(k.id, m.realName)}
                    className="gap-1.5 px-2"
                  >
                    {added ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}
                    {m.realName}
                  </Button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-text-secondary">{t("brain.keyNoModels")}</p>
          )}
          {/* 手动输入模型名（该 Key 未拉取模型时也能加入聚合） */}
          <div className="flex gap-2">
            <input
              className="sr-control h-8 min-w-0 flex-1 px-2.5 text-xs"
              aria-label={t("brain.memberManualPlaceholder")}
              placeholder={t("brain.memberManualPlaceholder")}
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && canJoin) {
                  e.preventDefault();
                  onAdd(k.id, manual);
                  setManual("");
                }
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!canJoin}
              onClick={() => {
                onAdd(k.id, manual);
                setManual("");
              }}
            >
              {t("brain.join")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** 决策者/汇总者二级选择：先选 Key，再选模型，产出 `keyId::model` 引用 */
function KeyModelSelect({
  label,
  hint,
  t,
  keys,
  value,
  emptyLabel,
  onChange,
}: {
  label: string;
  hint?: string;
  t: TFunc;
  keys: ProviderKey[];
  value: string;
  emptyLabel?: string;
  onChange: (v: string) => void;
}) {
  // value 形如 `keyId::model`；拆出当前选中的 Key 与模型
  const [selKeyId, selModel] = value ? splitRef(value) : ["", ""];
  const k = keys.find((x) => x.id === selKeyId);

  const setKey = (keyId: string) => {
    if (!keyId) return onChange("");
    // 切换 Key 后默认选中其第一个模型（若有），否则留空待选
    const first = keys.find((x) => x.id === keyId)?.models[0]?.realName;
    onChange(first ? `${keyId}::${first}` : "");
  };
  const setModel = (model: string) => {
    if (!selKeyId || !model) return;
    onChange(`${selKeyId}::${model}`);
  };

  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <select aria-label={label} value={selKeyId} onChange={(e) => setKey(e.target.value)} className={selectClass}>
          <option value="">{emptyLabel ?? t("brain.pickKeyPlaceholder")}</option>
          <KeyOptions keys={keys} t={t} />
        </select>
        {k && (
          <select
            aria-label={t("brain.modelOf", { name: label })}
            value={selModel}
            onChange={(e) => setModel(e.target.value)}
            className={selectClass}
          >
            {k.models.length === 0 && <option value="">{t("brain.keyNoModels")}</option>}
            {selModel && !k.models.some((m) => m.realName === selModel) && (
              <option value={selModel}>{selModel}</option>
            )}
            {k.models.map((m) => (
              <option key={m.realName} value={m.realName}>
                {m.realName}
              </option>
            ))}
          </select>
        )}
      </div>
    </Field>
  );
}

/** 拆分 `keyId::model` 引用（model 名本身不含 :: ） */
function splitRef(ref: string): [string, string] {
  const idx = ref.indexOf("::");
  if (idx < 0) return [ref, ""];
  return [ref.slice(0, idx), ref.slice(idx + 2)];
}

/**
 * 工作目录选择块：自动跟随开关 + （手工目录输入 / 活跃项目显示）。
 *
 * 抽成组件是因为**文件检索**与**工具调用**都需要它：两者各自的开关都会用到工作目录，
 * 而它只能有一份（改的是同一个 config.workDir / autoFollowActive）。渲染在哪一块由调用方
 * 决定，同一时刻只渲染一处，避免两个控件改同一字段。
 */
function WorkDirBlock({
  t,
  config,
  update,
}: {
  t: TFunc;
  config: BrainConfig;
  update: (patch: Partial<BrainConfig>) => void;
}) {
  return (
    <>
      <ToggleRow
        title={t("brain.autoFollowTitle")}
        desc={t("brain.autoFollowDesc")}
        checked={config.autoFollowActive ?? false}
        onChange={(v) => update({ autoFollowActive: v })}
      />
      {config.autoFollowActive ? (
        <ActiveProjectDisplay t={t} />
      ) : (
        <Field label={t("brain.workDir")}>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label={t("brain.workDir")}
              className="sr-control h-9 min-w-0 flex-1 px-2.5 font-mono text-xs"
              value={config.workDir ?? ""}
              placeholder={t("brain.workDirPlaceholder")}
              onChange={(e) => update({ workDir: e.target.value || undefined })}
            />
            <RecentWorkdirsMenu t={t} onPick={(dir) => update({ workDir: dir })} />
            <Button
              variant="outline"
              onClick={async () => {
                const dir = await api.pickDirectory();
                if (dir) update({ workDir: dir });
              }}
            >
              <FolderOpen size={14} aria-hidden />{t("settings.logBrowse")}
            </Button>
          </div>
        </Field>
      )}
    </>
  );
}

/** 显示当前检测到的活跃项目（每 30s 刷新）。auto_follow 模式下取代 workDir 字段。 */
function ActiveProjectDisplay({ t }: { t: TFunc }) {
  const [active, setActive] = useState<RecentWorkdir | null>(null);

  // 拉长到 30s（UX#5）。这条尤其值得——它每次都要起一次子进程级的工作目录探测，
  // 是全应用最贵的一个定时任务。**后端无从推送**：活跃项目的判据是外部文件系统状态
  // （别的进程刚动过哪个目录），SynaRoute 不知道它何时变，所以这里只能是轮询。
  // 30s 的代价是「用户切了项目目录后最多等 30s 才显示」——而用户在大脑页通常是在配置，
  // 不是在盯这个数字变化，这个延迟换掉 6 倍的探测开销是划算的。
  // 窗口不可见时停表（见 usePolling）。
  usePolling(() => {
    void (async () => {
      try {
        const list = await api.detectRecentWorkdirs();
        setActive(list[0] ?? null);
      } catch {
        setActive(null);
      }
    })();
  }, FALLBACK_POLL_MS);

  const formatAge = (ts?: number) => {
    if (!ts) return "";
    const diff = Date.now() - ts;
    if (diff < 60_000) return t("brain.activeJustNow");
    if (diff < 3600_000) return t("brain.activeMinutesAgo", { n: Math.floor(diff / 60_000) });
    if (diff < 86400_000) return t("brain.activeHoursAgo", { n: Math.floor(diff / 3600_000) });
    return t("brain.activeDaysAgo", { n: Math.floor(diff / 86400_000) });
  };

  if (!active) return <p className="text-xs text-text-secondary">{t("brain.noActiveProject")}</p>;
  return (
    <div className="text-xs">
      <div className="flex flex-wrap gap-x-4 text-text-secondary">
        <span>{t("brain.activeProject")}</span>
        <span>{active.source}</span>
        <span>{formatAge(active.lastUsed)}</span>
      </div>
      <div className="truncate font-mono" title={active.path}>{active.path}</div>
    </div>
  );
}

function RecentWorkdirsMenu({ onPick, t }: { onPick: (path: string) => void; t: TFunc }) {
  const menu = usePopover();
  const [items, setItems] = useState<RecentWorkdir[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const list = await api.detectRecentWorkdirs();
      setItems(list);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  const toggle = () => {
    if (!menu.open) void load();
    menu.toggle();
  };

  // 一周以内走共享的相对时间（走 i18n），更久则退回绝对日期 ——
  // 「37 天前」对用户没有信息量，具体日期才有。
  // 注意：这里原本自带一份硬编码中文的相对时间实现，与 utils 里那份是同一个缺陷的两处实例。
  const formatTime = (ts?: number) => {
    if (!ts) return "";
    if (Date.now() - ts >= 7 * 86400_000) return new Date(ts).toLocaleDateString();
    return formatRelativeTime(ts, t);
  };

  return (
    <div className="relative">
      <Button
        ref={menu.trigger}
        variant="outline"
        onClick={toggle}
        title={t("brain.recentWorkdirs")}
        aria-label={t("brain.recentWorkdirs")}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        className="px-2.5"
      >
        <History size={15} aria-hidden />
      </Button>
      {menu.open && (
        <PopoverPanel popover={menu} role="menu" label={t("brain.recentWorkdirs")} className="right-0 max-h-80 w-[420px] overflow-y-auto">
          <div className="border-b border-border px-3 py-2 text-xs text-text-secondary" aria-hidden="true">
            {t("brain.recentWorkdirs")}
          </div>
          {loading ? (
            <div className="px-3 py-3 text-xs text-text-secondary">{t("common.loading")}</div>
          ) : items.length === 0 ? (
            <div className="px-3 py-3 text-xs text-text-secondary">{t("brain.noRecentWorkdirs")}</div>
          ) : (
            <div className="sr-rows">
              {items.map((it, i) => (
                <button
                  key={`${it.path}-${i}`}
                  type="button"
                  role="menuitem"
                  title={it.path}
                  onClick={() => {
                    menu.close();
                    onPick(it.path);
                  }}
                  className="block w-full px-3 py-2 text-left text-xs hover:bg-surface-hover focus:bg-surface-hover focus:outline-none"
                >
                  <span className="block truncate font-mono">{it.path}</span>
                  <span className="flex gap-3 text-text-secondary">
                    <span>{it.source}</span>
                    {it.lastUsed && <span>{formatTime(it.lastUsed)}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
        </PopoverPanel>
      )}
    </div>
  );
}

function NumberField({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <SettingRow title={label} desc={hint}>
      {(control) => (
        <input
          {...control}
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
          className="sr-control h-8 w-28 shrink-0 px-2.5 text-xs tabular-nums"
        />
      )}
    </SettingRow>
  );
}
