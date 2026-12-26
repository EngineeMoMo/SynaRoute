import { isDesktopCopy, type ManagedApp } from "@/lib/apps";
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
  const label = (path: string, index: number) => {
    const text = index === 0 ? t("apps.defaultInstallation", { path }) : path;
    // 写在路径前面：路径很长，写在后面会被截掉。
    return app.kind === "cli" && isDesktopCopy(app, path) ? t("apps.desktopInstallation", { path: text }) : text;
  };
  return (
    <label className="flex min-w-0 items-center gap-2 text-xs text-text-secondary">
      <span className="shrink-0">{t("apps.installationLabel")}</span>
      <select
        aria-label={t("apps.selectInstallation", { name: app.name })}
        className="sr-control min-w-0 flex-1 px-2 py-1 text-xs"
        value={value ?? ""}
        disabled={disabled}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value);
        }}
      >
        {app.installations.map((path, index) => (
          <option key={path} value={path}>{label(path, index)}</option>
        ))}
      </select>
    </label>
  );
}
