import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Section } from "@/components/ui/Section";
import { api } from "@/lib/bridge";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";

/** 版本号、检查更新、下载并安装。 */
export function UpdateSettings() {
  const t = useT();
  const showToast = useStore((s) => s.showToast);
  const updateCheck = useStore((s) => s.updateCheck);
  const updateChecking = useStore((s) => s.updateChecking);
  const checkForUpdates = useStore((s) => s.checkForUpdates);
  const [version, setVersion] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const available = updateCheck?.status === "available" ? updateCheck : null;

  useEffect(() => {
    void api.getAppVersion().then(setVersion);
  }, []);

  const check = async () => {
    setMessage(null);
    const result = await checkForUpdates({ silent: true });
    if (!result) return;
    if (result.status === "available") {
      setMessage(null); // 新版本号在标题那一行里，不再重复一遍
    } else if (result.status === "up_to_date") {
      setMessage(t("settings.upToDate"));
    } else {
      setMessage(t("settings.updateError", { err: result.error ?? "unknown" }));
    }
  };

  const install = async () => {
    setInstalling(true);
    setMessage(null);
    try {
      const done = await api.installUpdate();
      setMessage(done);
      showToast("success", done);
    } catch (e) {
      const err = String((e as Error)?.message ?? e);
      setMessage(t("settings.updateInstallError", { err }));
      showToast("error", err);
    } finally {
      setInstalling(false);
    }
  };

  const text = message ?? updateCheck?.error;
  return (
    <Section id="settings-about" title={t("settings.about")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-label text-base font-semibold">SynaRoute v{version}</span>
            {available && (
              <span className="font-bold text-primary">
                {t("settings.updateAvailable", { version: available.version ?? "?" })}
              </span>
            )}
          </p>
          {text && (
            <p
              role="status"
              className={`mt-1 whitespace-pre-wrap text-xs ${
                updateCheck?.status === "error" ? "text-danger" : "text-text-secondary"
              }`}
            >
              {text}
            </p>
          )}
          {available?.notes && (
            <div
              tabIndex={0}
              role="group"
              aria-label={t("settings.updateNotes")}
              className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-text-secondary"
            >
              {available.notes}
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void check()} disabled={updateChecking || installing}>
            <RefreshCw size={14} className={updateChecking ? "animate-spin" : ""} aria-hidden="true" />
            {t("settings.checkUpdate")}
          </Button>
          {available && (
            <Button size="sm" onClick={() => void install()} disabled={installing || updateChecking}>
              {t("settings.installUpdate")}
            </Button>
          )}
        </div>
      </div>
    </Section>
  );
}
