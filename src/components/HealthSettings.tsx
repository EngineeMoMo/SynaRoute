import { useState } from "react";
import { Section } from "@/components/ui/Section";
import { SettingRow } from "@/components/ui/SettingRow";
import { ToggleRow } from "@/components/ToggleRow";
import type { UserPrefs } from "@/lib/prefs";
import { useT } from "@/lib/useT";
import type { AppSettings } from "@/types";

/** 健康检查和故障转移：什么时候检查 Key、一次请求最多花多久换 Key。 */
export function HealthSettings({
  settings,
  update,
}: {
  settings: AppSettings | null;
  update: (patch: Partial<UserPrefs>) => void;
}) {
  const t = useT();
  // 本地草稿：编辑期间不受 update() 的异步回填影响，失焦才落盘。null = 没在编辑。
  const [messageDraft, setMessageDraft] = useState<string | null>(null);

  const commitMessages = () => {
    if (messageDraft === null) return;
    // 逐行 trim 并丢掉空行：空探测消息发给上游没有意义，
    // 而用户按回车换行时很容易留下尾部空行。
    const lines = messageDraft
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    setMessageDraft(null);
    const current = settings?.healthProbeTestMessages ?? [];
    // 值没变就不落盘（避免「点进点出」也写一次盘）
    if (lines.length === current.length && lines.every((line, i) => line === current[i])) return;
    update({ healthProbeTestMessages: lines });
  };

  return (
    <Section id="settings-health" title={t("settings.healthSection")}>
      <SettingRow title={t("settings.healthTitle")} desc={t("settings.healthDesc")}>
        {(control) => (
          <select
            {...control}
            className="sr-control shrink-0 px-2.5 py-1.5 text-xs"
            value={settings?.healthCheckIntervalSecs ?? 60}
            onChange={(e) => update({ healthCheckIntervalSecs: Number(e.target.value) })}
          >
            {[0, 30, 60, 120, 300].map((s) => (
              <option key={s} value={s}>{t(`settings.health.${s}`)}</option>
            ))}
          </select>
        )}
      </SettingRow>
      <ToggleRow
        title={t("settings.realProbeTitle")}
        desc={t("settings.realProbeDesc")}
        checked={settings?.healthProbeRealCompletion ?? false}
        onChange={(v) => update({ healthProbeRealCompletion: v })}
      />
      {settings?.healthProbeRealCompletion && (
        <div className="space-y-1.5">
          <label htmlFor="settings-probe-messages" className="block">
            {t("settings.probeMsgTitle")}
          </label>
          <p id="settings-probe-messages-desc" className="text-xs text-text-secondary">{t("settings.probeMsgDesc")}</p>
          <textarea
            id="settings-probe-messages"
            aria-describedby="settings-probe-messages-desc"
            className="sr-control min-h-[80px] w-full resize-y px-2.5 py-1.5 text-xs"
            placeholder={t("settings.probeMsgPlaceholder")}
            value={messageDraft ?? (settings?.healthProbeTestMessages ?? []).join("\n")}
            onChange={(e) => setMessageDraft(e.target.value)}
            onBlur={commitMessages}
          />
        </div>
      )}
      {/* 故障转移总预算（P1-1）：没有它时最坏耗时 = 候选数 × per-Key 超时
          （6 Key × 30s = 180s），而客户端早已超时重发，代理侧仍在逐个打上游烧额度。 */}
      <SettingRow title={t("settings.failoverBudgetTitle")} desc={t("settings.failoverBudgetDesc")}>
        {(control) => (
          <select
            {...control}
            className="sr-control shrink-0 px-2.5 py-1.5 text-xs"
            value={settings?.failoverTotalBudgetMs ?? 90000}
            onChange={(e) => update({ failoverTotalBudgetMs: Number(e.target.value) })}
          >
            {[0, 30000, 60000, 90000, 180000].map((ms) => (
              <option key={ms} value={ms}>{t(`settings.failoverBudget.${ms}`)}</option>
            ))}
          </select>
        )}
      </SettingRow>
    </Section>
  );
}
