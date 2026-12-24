import { useEffect, useRef, useState } from "react";
import { FolderOpen, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Section } from "@/components/ui/Section";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ToggleRow } from "@/components/ToggleRow";
import { api } from "@/lib/bridge";
import { openLogDir } from "@/lib/openLogDir";
import type { UserPrefs } from "@/lib/prefs";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import type { AppSettings } from "@/types";

/** 日志写在哪、额外记录哪些内容、导出诊断报告。 */
export function LogSettings({
  settings,
  update,
}: {
  settings: AppSettings | null;
  update: (patch: Partial<UserPrefs>) => void;
}) {
  const t = useT();
  const showToast = useStore((s) => s.showToast);
  const [defaultLogDir, setDefaultLogDir] = useState("");
  /**
   * 目录输入框的**本地草稿**：输入时只改草稿，失焦（或按 Enter）才落盘 ——
   * 逐字符落盘会让乱序返回的 saveSettings 把已输入的字符回退掉。
   *
   * `null` = 没在编辑，显示 `settings` 里的值。空串是合法草稿（用户清空路径），
   * 故必须用 `null` 而非 `""` 表达「无草稿」。
   */
  const [logDirDraft, setLogDirDraft] = useState<string | null>(null);
  /**
   * 「本次失焦是 Esc 放弃编辑」的同步标记。
   *
   * 为什么不能只 `setLogDirDraft(null)` 就 blur：state 更新是**异步**的，而 `blur()` 会
   * **同步**触发 `onBlur`，那里读到的仍是本次渲染闭包里的旧草稿 → Esc 反而把草稿存了下去，
   * 与「放弃」语义正好相反。ref 是同步的，`onBlur` 能立刻看到。
   */
  const abortDraftRef = useRef(false);

  useEffect(() => {
    void api.getDefaultLogDir().then(setDefaultLogDir);
  }, []);

  // **实际生效**的日志目录：用户配了就是用户的，否则是默认目录。
  // 直接推导而非另开一个 IPC + state：这样改完目录立刻同步，不会出现「显示的还是旧路径」。
  // 显示它是必需的——MSIX 虚拟化下「按钮打开的目录」可能是包内私有副本，
  // 用户得能核对自己看的是哪一份（CLAUDE.md 平行宇宙惨案的复发防线）。
  const effectiveLogDir = settings?.logDir?.trim() || defaultLogDir;
  const recordsContent =
    settings?.requestLogEnabled || settings?.logDownstreamRawEnabled || settings?.aggregateTraceEnabled;

  const pickLogDir = async () => {
    const dir = await api.pickDirectory();
    if (dir) {
      // 清掉草稿：否则用户先手打了一半、再用「浏览」选目录时，输入框仍显示那半截草稿
      // （草稿优先于 settings），看着像「选了没生效」。
      setLogDirDraft(null);
      update({ logDir: dir });
    }
  };

  /**
   * 打开日志目录（UX#13）。实现在 `lib/openLogDir`，与命令面板共用一条 ——
   * 两份拷贝会漂移，而漂移在这里是隐形的（详见该文件注释）。
   */
  const openDir = async () => {
    try {
      // 回显实际打开的绝对路径：MSIX 虚拟化下打开的可能是包内私有副本，
      // 用户必须能核对自己看的是哪一份（CLAUDE.md 平行宇宙惨案的复发防线）。
      const dir = await openLogDir();
      showToast("success", t("settings.logOpened", { dir }));
    } catch (e) {
      showToast("error", String((e as Error)?.message ?? e));
    }
  };

  /** 导出诊断报告（UX#12）。用户取消保存对话框时后端返回 null，不提示错误。 */
  const exportDiagnostics = async () => {
    try {
      const path = await api.exportDiagnostics();
      if (path) showToast("success", t("settings.diagSaved", { path }));
    } catch (e) {
      showToast("error", String((e as Error)?.message ?? e));
    }
  };

  return (
    <Section id="settings-logs" title={t("settings.logTitle")}>
      <div className="sr-setting"><div className="min-w-0 flex-1">
        <label htmlFor="settings-log-dir" className="block">
          {t("settings.logDirLabel")}
        </label>
        <p id="settings-log-dir-desc" className="text-xs text-text-secondary">{t("settings.logDesc")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            id="settings-log-dir"
            aria-describedby="settings-log-dir-desc"
            type="text"
            spellCheck={false}
            className="sr-control min-w-0 flex-1 basis-64 px-2.5 py-1.5 text-xs placeholder:text-text-muted"
            value={logDirDraft ?? settings?.logDir ?? ""}
            placeholder={defaultLogDir || t("settings.logDirDefault")}
            onChange={(e) => setLogDirDraft(e.target.value)}
            onBlur={() => {
              // Esc 放弃：ref 是同步的，能挡住这次由 blur() 触发的提交
              // （state 更新异步，此处闭包里的 logDirDraft 仍是旧草稿）。
              if (abortDraftRef.current) {
                abortDraftRef.current = false;
                setLogDirDraft(null);
                return;
              }
              if (logDirDraft === null) return;
              const next = logDirDraft.trim() || undefined;
              setLogDirDraft(null);
              if (next === (settings?.logDir ?? undefined)) return; // 没变就不写盘
              update({ logDir: next });
            }}
            onKeyDown={(e) => {
              // Enter 立即提交（触发 blur 走同一条路径，不复制逻辑）；Esc 放弃编辑。
              if (e.key === "Enter") e.currentTarget.blur();
              else if (e.key === "Escape") {
                // **两件事都要做，且不依赖 onBlur 一定触发**：
                // ① 直接清草稿（输入框立刻回落到已保存值）；
                // ② 置 ref 抑制随后那次 blur 的提交 —— state 更新是异步的，
                //    `blur()` 同步触发的 onBlur 仍会读到闭包里的旧草稿。
                abortDraftRef.current = true;
                setLogDirDraft(null);
                e.currentTarget.blur();
              }
            }}
          />
          <Button size="sm" variant="outline" onClick={() => void pickLogDir()}><FolderOpen size={14} aria-hidden />{t("settings.logBrowse")}</Button>
          {settings?.logDir && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                // 同 pickLogDir：先清草稿，否则「重置」后输入框仍显示手打的草稿。
                setLogDirDraft(null);
                update({ logDir: undefined });
              }}
            >
              {t("settings.logReset")}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => void openDir()}>
            <FolderOpen size={14} aria-hidden="true" /> {t("settings.logOpenDir")}
          </Button>
        </div>
        {/* 实际路径全文常驻显示（原因见 effectiveLogDir）。 */}
        <p className="mt-1.5 break-all text-xs text-text-secondary">
          {t("settings.logDirNow", { path: effectiveLogDir || "—" })}
        </p>
      </div></div>

      <div className="sr-setting flex-wrap">
        <div className="min-w-0 flex-1 basis-72">
          <p>{t("settings.diagTitle")}</p>
          <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">
            {t("settings.diagDesc")}
            {/* 「不含密钥」这句单独加粗：它决定用户敢不敢把报告发出去。
                不能写成 Markdown `**…**`——本页没有 Markdown 渲染器，会显示成字面星号。 */}
            <span className="font-bold"> {t("settings.diagDescNoSecrets")}</span>
            {t("settings.diagDescTail")}
          </p>
        </div>
        <Button size="sm" variant="outline" className="shrink-0" onClick={() => void exportDiagnostics()}>
          <ScrollText size={14} aria-hidden="true" /> {t("settings.diagExport")}
        </Button>
      </div>

      <ToggleRow
        title={t("settings.reqLogTitle")}
        desc={t("settings.reqLogDesc")}
        checked={settings?.requestLogEnabled ?? false}
        onChange={(v) => update({ requestLogEnabled: v })}
      />
      <ToggleRow
        title={t("settings.rawLogTitle")}
        desc={t("settings.rawLogDesc")}
        checked={settings?.logDownstreamRawEnabled ?? false}
        onChange={(v) => update({ logDownstreamRawEnabled: v })}
      />
      <ToggleRow
        title={t("settings.aggTraceTitle")}
        desc={t("settings.aggTraceDesc")}
        checked={settings?.aggregateTraceEnabled ?? false}
        onChange={(v) => update({ aggregateTraceEnabled: v })}
      />
      {/* 这三个开关任一开着时常驻警告：日志含完整请求体（可能有源码、密钥片段、业务数据）。
          用户为排一次障打开后极易忘关，而日志文件是会被拷走 / 截图的。
          只在真的开着时显示 —— 常驻无条件警告会被当背景噪音忽略。 */}
      {recordsContent && <InlineAlert tone="warning">{t("settings.traceOnWarning")}</InlineAlert>}
    </Section>
  );
}
