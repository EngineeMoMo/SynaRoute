import { useT } from "@/lib/useT";

const sections = [
  ["about", "settings.about"],
  ["appearance", "settings.preferences"],
  ["security", "settings.security"],
  ["mcp", "settings.mcpTitle"],
  ["ports", "settings.proxyPortTitle"],
  ["debug", "settings.debug"],
  ["startup", "settings.startup"],
  ["logs", "settings.logTitle"],
  ["shared", "share.title"],
  ["backup", "settings.backup"],
] as const;

export function SettingsJumpMenu() {
  const t = useT();
  return <select value="" aria-label={t("settings.jumpTo")} className="sr-control max-w-full px-3 py-1.5 text-xs"
    onChange={(event) => {
      const section = document.getElementById(`settings-${event.target.value}`);
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: "start" });
    }}>
    <option value="" disabled>{t("settings.jumpTo")}</option>
    {sections.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
  </select>;
}
