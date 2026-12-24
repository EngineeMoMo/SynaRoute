import { useState } from "react";
import { Section } from "@/components/ui/Section";
import { api } from "@/lib/bridge";
import { DEFAULT_PORTS, isAgentCategory, ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import type { CategoryType } from "@/types";

/** 每个客户端各自的代理端口。改后自动重启那个客户端的代理并重写它的配置。 */
export function PortSettings({
  ports,
  onSaved,
}: {
  ports: Record<string, number> | undefined;
  onSaved: (category: CategoryType, port: number) => void;
}) {
  const t = useT();
  const showToast = useStore((s) => s.showToast);
  // 受控草稿：失焦 / 回车时才提交（落盘 + 重启代理 + 重写客户端配置）。
  const [drafts, setDrafts] = useState<Partial<Record<CategoryType, string>>>({});
  const [saving, setSaving] = useState<CategoryType | null>(null);
  const portOf = (category: CategoryType) => ports?.[category] ?? DEFAULT_PORTS[category];

  const commit = (category: CategoryType, raw: string) => {
    const port = Number(raw);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      showToast("error", t("settings.proxyPortInvalid"));
      setDrafts((d) => ({ ...d, [category]: String(portOf(category)) }));
      return;
    }
    if (port === portOf(category)) return; // 未变，跳过
    setSaving(category);
    void api
      .setProxyPort(category, port)
      .then((st) => {
        const bound = st.port ?? port;
        onSaved(category, bound);
        setDrafts((d) => ({ ...d, [category]: String(bound) }));
        // 文案按**实际运行态**分流：后端对未运行的分类只落盘、不启动、不碰客户端配置
        // （service::set_proxy_port 的 was_running=false 分支），此时回报 status="stopped"。
        // 若不分流、一律说「已重写客户端配置，客户端需重启生效」，用户会去重启 claude/codex
        // 期待生效——而配置一个字节没动、代理也没跑，重启毫无效果，且他不知道还得回来点「启动」。
        // 这正是后端注释极力避免的「界面说 A、实际 B」，不能被这句 toast 重新引入。
        const running = st.status === "running";
        showToast(
          "success",
          running
            ? t(isAgentCategory(category) ? "agents.portSaved" : "settings.proxyPortSaved", { port: String(bound) })
            : t("settings.proxyPortSavedStopped", { port: String(bound) }),
        );
      })
      .catch((e) => {
        console.error("setProxyPort failed", e);
        showToast("error", String((e as Error)?.message ?? e));
      })
      .finally(() => setSaving(null));
  };

  return (
    <Section id="settings-ports" title={t("settings.proxyPortTitle")}>
      <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("settings.proxyPortDesc")}</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-8 gap-y-1.5">
        {ROUTING_CATEGORIES.map((category) => (
          <label key={category} className="flex min-h-9 items-center justify-between gap-3">
            <span className="min-w-0 truncate" title={t(`nav.${category}`)}>{t(`nav.${category}`)}</span>
            <input
              type="number"
              min={1024}
              max={65535}
              className="sr-control w-24 shrink-0 px-2.5 py-1 font-label text-sm tabular-nums"
              value={drafts[category] ?? String(portOf(category))}
              disabled={saving === category}
              onChange={(e) => setDrafts((d) => ({ ...d, [category]: e.target.value }))}
              onBlur={(e) => commit(category, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
          </label>
        ))}
      </div>
    </Section>
  );
}
