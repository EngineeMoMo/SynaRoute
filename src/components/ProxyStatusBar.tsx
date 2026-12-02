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
import { Play, Square, Copy, Waypoints, ArrowRight, AlertTriangle, LogOut } from "lucide-react";
import { ToolConfigPreviewButton } from "@/components/ToolConfigPreview";

/** 顶部代理状态条：显示端点、运行状态，提供启停（FR-008/FR-019）+ 主 Key / Codex 模型快切（UX#6/#8） */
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
  const refreshCodexModel = React.useCallback(() => {
    if (activeCategory !== "codex") {
      setCodexModel(null);
      return;
    }
    // 失败即当「读不到」：这是纯展示，弹错会为一格回显打扰用户。
    void api.getCodexConfigModel().then(setCodexModel).catch(() => setCodexModel(null));
  }, [activeCategory]);
  React.useEffect(refreshCodexModel, [refreshCodexModel, proxy?.status]);
  usePolling(refreshCodexModel, 5000, activeCategory === "codex");

  /**
   * Codex 自己在用的模型与应用内那个兜底**不一致** —— 也就是「下拉里那个不生效」。
   *
   * 抽成一个名字而不是内联两次条件：下拉的 label 与旁边那格必须**同进同退**，
   * 各写一遍就会出现「标了未生效却没有那一格」或反过来，而那比不标更让人困惑。
   */
  const codexOverrides = Boolean(codexModel && codexModel !== activeModel);

  const enabledKeys = keys.filter((k) => k.enabled);
  const enabledCount = enabledKeys.length;
  const running = proxy?.status === "running";
  const endpoint = proxy?.port ? `http://127.0.0.1:${proxy.port}` : "—";
  const isCodex = activeCategory === "codex";

  // 当前主 Key：**首个启用 Key**（非 priority===0），与后端路由和托盘同口径，详见 routingPrimaryKey。
  const primary = routingPrimaryKey(keys);
  // 候选模型集与分类页、与后端 /v1/models 同口径（共用 modelSets.ts，避免两份实现漂移）。
  const discoverable = isCodex ? discoverableModels(enabledKeys) : [];

  // 健康度聚合：此前状态条只看 enabled 数，全部 Key 探测为 down 时仍显示绿点「运行中/N」,
  // 用户必须点进列表才知道一个都用不了。数据本来就在 keys[].health.status，只是没被用。
  //
  // 口径说明：只把**明确 down** 计为不可用。unknown（未探测过）/checking 不算——
  // 探测与路由是刻意分离的（见 health::is_candidate：真实流量才是可用性裁判），
  // 把未探测算成故障会造成刚加完 Key 就报红的误导。
  const downCount = enabledKeys.filter((k) => k.health.status === "down").length;
  const allDown = enabledCount > 0 && downCount === enabledCount;
  const someDown = downCount > 0 && !allDown;

  const routeModeLabel =
    enabledCount <= 1 ? t("proxy.directMode") : t("proxy.failoverMode", { n: enabledCount });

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
    // 🔴 **两区布局，不是一个大 flex-wrap**（2026-09-19 用户实报「挤压错位」）。
    //
    // 旧版把状态指示 + 4 个下拉 + 动作按钮全塞进一个 `flex-wrap` 容器，按钮靠 `ml-auto`
    // 顶到最右。窄窗口（应用最小宽度 900，而 Codex 分类的控件最多）放不下时整条换行，
    // 而 `ml-auto` 在换行后**仍把按钮推到那一行的最右**，于是「推理强度」和按钮之间
    // 裂开一道大空隙 —— 那就是截图里的错位。
    //
    // 改成：外层 `items-start` 不换行；左区 `flex-1` 自己 wrap 装所有状态/下拉，
    // 右区 `shrink-0` 装按钮、钉在右上角。左区超宽时在自己内部换行、按钮岿然不动，
    // 与第一行顶部对齐，没有空隙。
    <div className="sr-proxy-bar relative mx-6 mt-3 flex items-start gap-3 rounded-card border border-border bg-surface/85 px-4 py-3 shadow-card backdrop-blur-md">
      {/* 「链路活着」的流动线：一道极淡的品牌色光沿底边扫过，只在代理**确实运行**且
          Key 没有全挂时出现。它回答的是一个用户真会问的问题（「它还在转吗」）——
          代理停止或全部 Key 不可用时不渲染，界面回到完全静止，静止本身就是信息。
          动的是 background-position（合成属性），不触发布局。 */}
      {running && !allDown && (
        <span aria-hidden className="sr-flow pointer-events-none absolute inset-x-0 bottom-0 h-px" />
      )}
      {/* 左区：状态 + 下拉，`min-w-0` 让它在必要时才 wrap，不撑破右区。 */}
      <div className="sr-proxy-bar__controls flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-2">
        {/* 🔴 脉冲光晕用 `currentColor`（见 styles.css 的 synaroute-status-pulse），
            所以这里必须**同时**给文字色 —— 只给 bg-* 的话 currentColor 会取到继承来的
            深灰，光晕颜色与圆点不一致。稳定态（已停止）不加 status-pulse：一直在动的
            界面会把注意力从真正要看的地方拽走。 */}
        <span
          className={`inline-block h-2 w-2 rounded-full ${
            allDown
              ? "bg-danger text-danger status-shake"
              : running
                ? "bg-primary text-primary status-pulse"
                : "bg-text-muted text-text-muted"
          }`}
        />
        <span className="text-sm font-medium text-text-primary">
          {t(`sidebar.proxy.${proxy?.restorePending ? "restorePending" : proxy?.status ?? "unknown"}`)}
        </span>
      </div>

      {/* 健康度告警：全部/部分 Key 明确不可用时，在状态条上直接可见，而不是只有点进列表才能发现。
          提示补的是**文字本身答不了的那个问题**：「不可用」是探测结论，而路由的裁判是真实流量，
          所以它不等于「一定转发不了」——没有这句，用户会以为代理已经彻底废了。 */}
      {allDown && (
        <Tooltip content={t("proxy.allKeysDownTip")} side="bottom">
          <span className="flex items-center gap-1 rounded-control bg-danger/10 px-1.5 py-1 text-xs font-medium text-danger">
            <AlertTriangle size={13} />
            {t("proxy.allKeysDown", { n: enabledCount })}
          </span>
        </Tooltip>
      )}
      {someDown && (
        <Tooltip content={t("proxy.someKeysDownTip")} side="bottom">
          <span className="flex items-center gap-1 rounded-control bg-warning/10 px-1.5 py-1 text-xs font-medium text-warning">
            <AlertTriangle size={13} />
            {t("proxy.someKeysDown", { down: downCount, total: enabledCount })}
          </span>
        </Tooltip>
      )}

      {/* 路由模式徽标。这是整条状态条上最晦涩的元素——只有一个图标加一个光秃秃的数字，
          此前全靠原生 title 解释（1s 延迟、无样式）。数字含义、以及「直连/故障转移」
          两种模式的差别都得说清楚。 */}
      <Tooltip content={t("proxy.routeModeTip")} side="bottom">
        <span
          className={`flex items-center gap-1 rounded-control px-1.5 py-1 ${
            enabledCount > 1 ? "text-primary" : "text-text-muted"
          }`}
          aria-label={routeModeLabel}
        >
          {enabledCount > 1 ? <Waypoints size={15} /> : <ArrowRight size={15} />}
          <span className="text-xs font-medium tabular-nums">{enabledCount}</span>
        </span>
      </Tooltip>

      <div className="flex items-center gap-1.5 font-mono text-xs text-text-secondary">
        {/* 端点自身也值得一条：用户常问「这个地址要填到哪」 */}
        <Tooltip content={t("proxy.endpointTip")} side="bottom">
          <span>{endpoint}</span>
        </Tooltip>
        {proxy?.port && (
          <Tooltip content={t("proxy.copyEndpoint")} side="bottom">
            <IconButton
              variant="ghost"
              size="icon"
              label={t("proxy.copyEndpoint")}
              onClick={copyEndpoint}
              className="h-7 w-7"
              icon={<Copy size={12} />}
            />
          </Tooltip>
        )}
      </div>

      {/* 主 Key 快切（UX#6）：此前只有托盘有，主窗口要进列表找卡片才能改。
          **必须走 store.setPrimaryKey → 后端 Store::set_primary_key**：重排规则收归后端是
          修过的历史问题——前端自己算优先级会与托盘漂移，表现为「从托盘设的主」和
          「从界面设的主」结果不一致。 */}
      <div className="h-4 w-px bg-border" />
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

      {/* Codex 的「当前模型」「推理强度」（UX#8）：原先埋在分类页中部卡片里，
          与它们影响的东西（转发行为）离得很远。提到状态条后，分类页那张卡片已整块删除——
          同一个状态留两处可改，迟早出现「在这边改了、那边还显示旧值」。 */}
      {isCodex && (
        <>
          <div className="h-4 w-px bg-border" />
          <StatusBarPicker
            label={
              // ⚠ 前缀（纯符号，不新增文案键）：两值分歧时下拉里那个**不生效**，
              // 而用户的心智是「下拉 = 当前模型」—— 2026-08-31 用户实报「Codex 换了模型、
              // 软件里还显示旧的」，根因就是这个主次颠倒：下拉醒目而实际值挤在旁边 11px 灰字里。
              codexOverrides ? `⚠ ${t("category.activeModel")}` : t("category.activeModel")
            }
            title={t("category.activeModelHint")}
            value={activeModel}
            placeholder={t("category.activeModelAuto")}
            emptyHint={t("category.activeModelEmpty")}
            options={[
              { value: "", label: t("category.activeModelAuto") },
              ...discoverable.map((m) => ({ value: m, label: m })),
            ]}
            onChange={onPickModel}
          />
          {/* Codex 自己那个（只读）。刻意只在**与兜底不同**时才出现：相同时多一格纯噪音，
              而不同时它就是「谁在生效」的答案 —— pick 对 Codex 优先尊重客户端发来的名字。
              🔴 样式必须醒目（warning badge）：第一版是 11px 灰字，用户完全没看到它，
              仍然按下拉的值判断「当前模型」并报成刷新缺陷。透明度只能用标度内的值
              （8 / 12 / 40 都在 tailwind.config.js 里），写 /15 会一条 CSS 都不生成。 */}
          {codexOverrides && (
            <Tooltip content={t("category.activeModelHint")} side="bottom">
              <div className="flex shrink-0 items-center gap-1 rounded-control border border-warning/40 bg-warning/12 px-2 py-0.5 text-[11px] text-warning">
                <span>{t("category.codexCurrentModel")}</span>
                <span className="font-mono font-medium">{codexModel}</span>
              </div>
            </Tooltip>
          )}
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

      {/* 右区：动作按钮，钉在右上角、永不 wrap（`shrink-0`）。之前靠 `ml-auto` 顶右，
          换行后会与左区裂开空隙 —— 现在它是外层的独立子项，与左区第一行顶部对齐。 */}
      <div className="sr-proxy-bar__actions flex shrink-0 items-center gap-2">
        <ToolConfigPreviewButton />
        {proxy?.restorePending ? (
          <Button size="sm" variant="outline" onClick={() => void stopProxy(activeCategory)}>{t("proxy.retryRestore")}</Button>
        ) : running ? (
          <>
            <Tooltip content={t("proxy.switchToOfficialHint")} side="bottom">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void switchToOfficial()}
                className="text-text-muted hover:text-text-primary"
              >
                <LogOut size={14} /> {t("proxy.switchToOfficial")}
              </Button>
            </Tooltip>
            <Tooltip content={t("proxy.stopTip")} side="bottom">
              <Button size="sm" variant="outline" onClick={() => void stopProxy(activeCategory)}>
                <Square size={14} /> {t("proxy.stop")}
              </Button>
            </Tooltip>
          </>
        ) : (
          // 启动是本页的主操作，保持与全局主按钮一致。
          // 停止按钮维持 outline 中性样式——破坏性/退出类操作不该比启动更抢眼。
          <Button
            size="sm"
            disabled={!proxy || proxy.status === "stale"}
            onClick={() => void startProxy({ category: activeCategory })}
            className="bg-primary"
          >
            <Play size={14} /> {t("proxy.start")}
          </Button>
        )}
      </div>
    </div>
  );
}
