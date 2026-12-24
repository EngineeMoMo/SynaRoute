import * as React from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { StatusBarPicker } from "@/components/ui/StatusBarPicker";
import { Tooltip } from "@/components/ui/Tooltip";
import type { ProxySnapshot } from "@/lib/proxyStates";
import { api } from "@/lib/bridge";
import { useStore } from "@/store";
import { useT } from "@/lib/useT";
import { usePolling } from "@/lib/usePolling";
import { discoverableModels, routingPrimaryKey } from "@/lib/modelSets";
import { cn } from "@/lib/utils";
import { Copy, Play } from "lucide-react";
import { ToolConfigPreviewButton } from "@/components/ToolConfigPreview";
import { isAgentCategory } from "@/lib/clientCategories";
import { PROXY_DOT } from "@/components/Sidebar";

/** 客户端页头的第二行：状态、本机地址、先用哪条 Key、哪个模型，右边是启停（FR-008/FR-019、UX#6/#8）。 */
export function ProxyStatusBar({ proxy }: { proxy: ProxySnapshot | null }) {
  // 细粒度订阅：整店解构（`useStore()`）会订阅**所有**字段，而 LogsPage 每 2s 就
  // `set({ events })` 一次 —— 那会让本组件（以及所有整店解构的组件）每 2s 全量重渲染，
  // 哪怕用户根本不在日志页。actions 是稳定引用，单独取不会引入额外渲染。
  const startProxy = useStore((s) => s.startProxy);
  const stopProxy = useStore((s) => s.stopProxy);
  const switchToOfficial = useStore((s) => s.switchToOfficial);
  const keys = useStore((s) => s.keys);
  const activeCategory = useStore((s) => s.activeCategory);
  const setPrimaryKey = useStore((s) => s.setPrimaryKey);
  const setActiveModel = useStore((s) => s.setActiveModel);
  const setActiveEffort = useStore((s) => s.setActiveEffort);
  const showToast = useStore((s) => s.showToast);
  // 这两个刻意取到**基本类型**而不是订阅整个 settings 对象：`persistOneSetting` 每次落盘都
  // `setState({ settings: next })` 换一个新对象引用，订阅整个对象会让状态条跟着主题、语言、
  // 端口、日志目录的任何一次改动一起重渲染。
  const activeModel = useStore((s) => s.settings?.activeModels?.[s.activeCategory] ?? "");
  const activeEffort = useStore((s) => s.settings?.activeEfforts?.[s.activeCategory] ?? "");
  const t = useT();

  /**
   * Codex 自己 `config.toml` 里那个模型（只读回显）。
   *
   * 为什么要它：上面那个下拉是**兜底**（`activeModels`），而 Codex 会把用户在 `/model` 里的
   * 选择写回 config.toml，且 `model_choice::pick` 对 Codex **优先尊重客户端发来的可服务名字**。
   * 于是「在这里选了 b、在 Codex 里改成 a」之后下拉一直显示 b 而每条请求走的是 a ——
   * 界面用权威口吻说了一个不生效的值。把真实值并列摆出来，用户一眼看出谁在生效。
   *
   * 只在 Codex 分类拉；`null` = 没接入 / 不是我们接入的 config，此时那一格不渲染。
   *
   * 🔴 **必须轮询，不能只在挂载/切分类时读一次**（2026-08-31 用户实报）：用户在 Codex 里
   * 用 `/model` 换了模型 → Codex 把新值写回 `config.toml` → 而我们**无从知道**，那一格就
   * 一直显示旧值。而这一格存在的全部理由就是「让用户一眼看出谁在生效」，显示陈旧值等于
   * 把它要消除的那个问题换了个方向重现。
   *
   * `usePolling` 在窗口不可见时停表，故代价只有「用户正看着这一格时每 5s 读一次本地文件」。
   */
  const [codexModel, setCodexModel] = React.useState<string | null>(null);
  const modelRead = React.useRef(0);
  const refreshCodexModel = React.useCallback(() => {
    if (activeCategory !== "codex") return;
    const request = ++modelRead.current;
    // 失败即当「读不到」：这是纯展示，弹错会为一格回显打扰用户。
    void api.getCodexConfigModel().catch(() => null).then((model) => {
      if (request === modelRead.current) setCodexModel(model);
    });
  }, [activeCategory]);
  usePolling(refreshCodexModel, 5000, activeCategory === "codex", proxy?.status);

  /**
   * Codex 自己在用的模型与应用内那个兜底**不一致** —— 也就是「下拉里那个不生效」。
   *
   * 抽成一个名字而不是内联两次条件：下拉的 label 与旁边那格必须**同进同退**，
   * 各写一遍就会出现「标了未生效却没有那一格」或反过来，而那比不标更让人困惑。
   */
  const codexOverrides = Boolean(codexModel && codexModel !== activeModel);

  const enabledKeys = keys.filter((k) => k.enabled);
  const running = proxy?.status === "running";
  const endpoint = proxy?.port ? `http://127.0.0.1:${proxy.port}` : "—";
  const isCodex = activeCategory === "codex";
  const explicit = isAgentCategory(activeCategory);

  // 当前主 Key：**首个启用 Key**（非 priority===0），与后端路由和托盘同口径，详见 routingPrimaryKey。
  const primary = routingPrimaryKey(keys);
  // 候选模型集与分类页、与后端 /v1/models 同口径（共用 modelSets.ts，避免两份实现漂移）。
  const discoverable = isCodex ? discoverableModels(enabledKeys) : [];

  const state = proxy?.restorePending ? "restorePending" : proxy?.status ?? "unknown";

  const copyEndpoint = () => {
    if (proxy?.port) void navigator.clipboard?.writeText(endpoint);
  };

  // 成功 toast 一律靠 action 的返回值来发：这三个 action 内部失败时**自己已经**弹了 error，
  // 这里再无条件弹 success 就会出现「失败了却提示已切换」（toast 是单值，后弹的顶掉先弹的）。
  const onPickPrimary = (id: string) => {
    const name = keys.find((k) => k.id === id)?.name ?? id;
    void setPrimaryKey(id).then((ok) => {
      if (ok) showToast("success", t("proxy.primaryKeySwitched", { name }));
    });
  };
  const onPickModel = (m: string) => {
    void setActiveModel(activeCategory, m).then((ok) => {
      if (!ok) return;
      // 切完重读一次 config.toml：`select_model` 会把它一起写进去，不重读的话旁边那格
      // 「Codex 当前」会停在旧值 —— 那正是这一格要消除的现象。
      void refreshCodexModel();
      showToast(
        "success",
        m ? t("proxy.modelSwitched", { name: m }) : t("proxy.modelSwitchedAuto"),
      );
    });
  };
  const onPickEffort = (e: string) => {
    void setActiveEffort(activeCategory, e).then((ok) => {
      if (!ok) return;
      showToast(
        "success",
        e ? t("proxy.effortSwitched", { name: t(`category.effort.${e}`) }) : t("proxy.effortSwitchedOff"),
      );
    });
  };

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-3">
      <div className="sr-facts">
        <div className="sr-fact">
          <span className="sr-fact__label">{t("proxy.state")}</span>
          <span role="status" className="sr-fact__value">
            <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", PROXY_DOT[state as keyof typeof PROXY_DOT] || "bg-border-strong/70")} />
            {t(`sidebar.proxy.${state}`)}
          </span>
        </div>
        {proxy?.port && (
          <div className="sr-fact">
            <span className="sr-fact__label">{t("proxy.endpoint")}</span>
            <span className="sr-fact__value">
              {/* 端点自身也值得一条：用户常问「这个地址要填到哪」 */}
              <Tooltip content={t("proxy.endpointTip")} side="bottom">
                <span className="tabular-nums">127.0.0.1:{proxy.port}</span>
              </Tooltip>
              <Tooltip content={t("proxy.copyEndpoint")} side="bottom">
                <IconButton variant="ghost" className="-ml-1 h-6 w-6" label={t("proxy.copyEndpoint")} onClick={copyEndpoint} icon={<Copy size={13} />} />
              </Tooltip>
            </span>
          </div>
        )}
        {/* 主 Key 快切（UX#6）：此前只有托盘有，主窗口要进列表找那一条才能改。
            **必须走 store.setPrimaryKey → 后端 Store::set_primary_key**：重排规则收归后端是
            修过的历史问题——前端自己算优先级会与托盘漂移，表现为「从托盘设的主」和
            「从界面设的主」结果不一致。 */}
        <StatusBarPicker
          label={t("proxy.primaryKey")}
          title={t("proxy.primaryKeyHint")}
          value={primary?.id ?? ""}
          placeholder={t("proxy.primaryKeyNone")}
          emptyHint={t("proxy.primaryKeyNone")}
          options={enabledKeys
            .slice()
            .sort((a, b) => a.priority - b.priority)
            .map((k) => ({
              value: k.id,
              label: k.name,
              hint: k.health.status === "down" ? t("proxy.someKeysDownHint") : undefined,
            }))}
          onChange={onPickPrimary}
        />

        {/* Codex 的「当前模型」「推理强度」（UX#8）只放在这里一处：同一个状态留两处可改，
            迟早出现「在这边改了、那边还显示旧值」。 */}
        {isCodex && (
          <>
            {/* Codex 自己选的模型（只读），只在**与下拉里的不同**时才出现：相同时多一格纯噪音，
                不同时它就是「谁在生效」的答案 —— pick 对 Codex 优先尊重客户端发来的名字。
                🔴 必须醒目，而且下拉同时改叫「兜底模型」：2026-08-31 用户实报「Codex 换了模型、
                软件里还显示旧的」，根因是下拉醒目地写着「当前模型」，真正在用的那个挤在旁边灰字里。 */}
            {codexOverrides && (
              <Tooltip content={t("category.activeModelHint")} side="bottom">
                <span className="sr-fact text-warning">
                  <span className="sr-fact__label text-warning">{t("category.codexCurrentModel")}</span>
                  <span className="sr-fact__value break-all">{codexModel}</span>
                </span>
              </Tooltip>
            )}
            <StatusBarPicker
              label={t(codexOverrides ? "category.fallbackModel" : "category.activeModel")}
              title={t("category.activeModelHint")}
              value={activeModel}
              placeholder={t("overview.followClient")}
              emptyHint={t("category.activeModelEmpty")}
              options={[
                { value: "", label: t("category.activeModelAuto") },
                ...discoverable.map((m) => ({ value: m, label: m })),
              ]}
              onChange={onPickModel}
            />
            <StatusBarPicker
              label={t("category.effortTitle")}
              title={t("category.effortHint")}
              value={activeEffort}
              placeholder={t("category.effort.off")}
              emptyHint={t("category.effort.off")}
              options={[
                { value: "", label: t("category.effort.off") },
                { value: "low", label: t("category.effort.low") },
                { value: "medium", label: t("category.effort.medium") },
                { value: "high", label: t("category.effort.high") },
                { value: "xhigh", label: t("category.effort.xhigh") },
              ]}
              onChange={onPickEffort}
            />
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!explicit && <ToolConfigPreviewButton />}
        {proxy?.restorePending ? (
          <Button size="sm" variant="outline" onClick={() => void stopProxy(activeCategory)}>{t("proxy.retryRestore")}</Button>
        ) : running ? (
          <>
            {!explicit && (
              <Tooltip content={t("proxy.switchToOfficialHint")} side="bottom">
                <Button size="sm" variant="outline" onClick={() => void switchToOfficial()}>{t("proxy.switchToOfficial")}</Button>
              </Tooltip>
            )}
            <Tooltip content={t(explicit ? "agents.stopTip" : "proxy.stopTip")} side="bottom">
              <Button size="sm" variant="outline" onClick={() => void stopProxy(activeCategory)}>{t("proxy.stop")}</Button>
            </Tooltip>
          </>
        ) : (
          // 停着的时候，启动是这一页的主操作。一条启用的 Key 都没有时先要加 Key，主操作让给页头那个按钮。
          <Button size="sm" variant={enabledKeys.length > 0 ? "primary" : "outline"} disabled={!proxy || proxy.status === "stale"} onClick={() => void startProxy({ category: activeCategory })}>
            <Play size={14} aria-hidden />
            {t("proxy.start")}
          </Button>
        )}
      </div>
    </div>
  );
}
