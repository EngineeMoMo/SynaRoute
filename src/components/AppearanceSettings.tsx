import { Monitor, Moon, Sun } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/Card";
import { LANGS } from "@/lib/i18n";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";

const themes = [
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
  return <Card id="settings-appearance" tabIndex={-1}>
    <CardHeader><CardTitle>{t("settings.preferences")}</CardTitle></CardHeader>
    <CardContent className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-text-secondary">{t("settings.appearance")}</span>
        <div role="group" aria-label={t("settings.appearance")} className="flex flex-wrap gap-1.5">
          {themes.map(({ value, icon: Icon }) => <button key={value} type="button" aria-pressed={theme === value} onClick={() => setTheme(value)}
            className={`inline-flex min-h-8 items-center gap-2 rounded-control border px-3 text-xs transition-colors ${theme === value ? "border-route bg-route/12 text-route" : "border-border text-text-secondary hover:bg-surface-hover"}`}>
            <Icon size={14} aria-hidden="true" />{t(`settings.theme.${value}`)}
          </button>)}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <span className="text-sm text-text-secondary">{t("settings.language")}</span>
        <div role="group" aria-label={t("settings.language")} className="flex flex-wrap gap-1.5">
          {LANGS.map(({ value, label }) => <button key={value} type="button" aria-pressed={lang === value} onClick={() => setLang(value)}
            className={`min-h-8 rounded-control border px-3 text-xs transition-colors ${lang === value ? "border-route bg-route/12 text-route" : "border-border text-text-secondary hover:bg-surface-hover"}`}>{label}</button>)}
        </div>
      </div>
    </CardContent>
  </Card>;
}
