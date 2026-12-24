import { Choices } from "@/components/ui/Choices";
import { Section } from "@/components/ui/Section";
import { LANGS } from "@/lib/i18n";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";

const THEMES = ["light", "dark", "system"] as const;

export function AppearanceSettings() {
  const t = useT();
  const theme = useStore((state) => state.theme);
  const setTheme = useStore((state) => state.setTheme);
  const lang = useStore((state) => state.lang);
  const setLang = useStore((state) => state.setLang);
  return (
    <Section id="settings-appearance" title={t("settings.preferences")} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <span>{t("settings.appearance")}</span>
        <Choices
          label={t("settings.appearance")}
          value={theme}
          items={THEMES.map((value) => ({ value, label: t(`settings.theme.${value}`) }))}
          onChange={setTheme}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <span>{t("settings.language")}</span>
        <Choices label={t("settings.language")} value={lang} items={LANGS} onChange={setLang} />
      </div>
    </Section>
  );
}
