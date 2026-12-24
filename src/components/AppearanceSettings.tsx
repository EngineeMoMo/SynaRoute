import { Monitor, Moon, Sun } from "lucide-react";
import { Choices } from "@/components/ui/Choices";
import { Section } from "@/components/ui/Section";
import { LANGS } from "@/lib/i18n";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";

const THEMES = [
  { value: "light", icon: Sun },
  { value: "dark", icon: Moon },
  { value: "system", icon: Monitor },
] as const;

export function AppearanceSettings() {
  const t = useT();
  const theme = useStore((state) => state.theme);
  const setTheme = useStore((state) => state.setTheme);
  const lang = useStore((state) => state.lang);
  const setLang = useStore((state) => state.setLang);
  return (
    <Section id="settings-appearance" title={t("settings.preferences")} className="space-y-2.5">
      <div className="sr-setting flex-wrap">
        <span>{t("settings.appearance")}</span>
        <Choices
          label={t("settings.appearance")}
          value={theme}
          items={THEMES.map((item) => ({ ...item, label: t(`settings.theme.${item.value}`) }))}
          onChange={setTheme}
        />
      </div>
      <div className="sr-setting flex-wrap">
        <span>{t("settings.language")}</span>
        <Choices label={t("settings.language")} value={lang} items={LANGS} onChange={setLang} />
      </div>
    </Section>
  );
}
