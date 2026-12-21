import type { ManagedApp } from "@/lib/apps";
import { useT } from "@/lib/useT";

export function AppInstallationPicker({
  app,
  value,
  disabled = false,
  onChange,
}: {
  app: ManagedApp;
  value: string | null;
  disabled?: boolean;
  onChange: (path: string) => void;
}) {
  const t = useT();
  if (app.installations.length <= 1) return null;
  return (
    <label className="flex min-w-0 items-center gap-2 text-[11px] text-text-secondary">
      <span className="shrink-0">{t("apps.installationLabel")}</span>
      <select
        aria-label={t("apps.selectInstallation", { name: app.name })}
        className="sr-control min-w-0 flex-1 px-2 py-1 font-mono text-[11px]"
        value={value ?? ""}
        disabled={disabled}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value);
        }}
      >
        {app.installations.map((path, index) => (
          <option key={path} value={path}>
            {index === 0 ? `${t("apps.defaultInstallation")} · ${path}` : path}
          </option>
        ))}
      </select>
    </label>
  );
}
