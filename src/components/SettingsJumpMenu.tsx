import { useT } from "@/lib/useT";

/** 与 SettingsPage 里区块的顺序一致；id 是区块的 `settings-<id>`。 */
const sections = [
  ["appearance", "settings.preferences"],
  ["startup", "settings.startup"],
  ["security", "settings.security"],
  ["health", "settings.healthSection"],
  ["ports", "settings.proxyPortTitle"],
  ["mcp", "settings.mcpTitle"],
  ["logs", "settings.logTitle"],
  ["shared", "share.title"],
  ["backup", "settings.backup"],
  ["about", "settings.about"],
] as const;

/** 滚到某个设置区块并把焦点放上去。找不到（页面还没画出来）返回 false。 */
export function jumpToSetting(section: string): boolean {
  const target = document.getElementById(`settings-${section}`);
  if (!target) return false;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
  return true;
}

export function SettingsJumpMenu() {
  const t = useT();
  return <select value="" aria-label={t("settings.jumpTo")} className="sr-control h-8 max-w-full px-2 text-xs"
    onChange={(event) => jumpToSetting(event.target.value)}>
    <option value="" disabled>{t("settings.jumpTo")}</option>
    {sections.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
  </select>;
}
