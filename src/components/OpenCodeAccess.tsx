import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/bridge";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";

export function OpenCodeAccess() {
  const t = useT();
  const showToast = useStore((state) => state.showToast);
  const [port, setPort] = useState<number | null>(null);
  const [profile, setProfile] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);

  async function load(action: "status" | "start" | "stop") {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setProfile("");
    try {
      const bound = await api.openCodeListener(action);
      setPort(bound);
      if (bound) setProfile(JSON.stringify(await api.openCodeProfile(), null, 2));
    } catch (cause) {
      setError(String(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(profile);
      showToast("success", t("opencode.copied"));
    } catch (cause) {
      setError(String(cause));
    }
  }

  return (
    <details className="rounded-control border border-border bg-surface px-3 py-2 text-xs" onToggle={(event) => {
      if (event.currentTarget.open) void load("status");
    }}>
      <summary className="cursor-pointer font-medium text-text-primary">{t("opencode.title")}</summary>
      <div className="mt-2 space-y-2">
        <p className="text-text-secondary">{t("opencode.hint")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void load(port ? "stop" : "start")}>
            {t(port ? "proxy.stop" : "proxy.start")}
          </Button>
          {port && <><code>127.0.0.1:{port}</code><Button size="sm" variant="ghost" disabled={busy} onClick={() => void load("status")}>{t("common.refresh")}</Button></>}
        </div>
        {error && <p role="alert" className="text-danger">{error}</p>}
        {profile && <>
          <p className="text-text-secondary">{t("opencode.instructions")}</p>
          <pre className="max-h-40 overflow-auto rounded-control bg-surface-elevated p-2">{profile}</pre>
          <Button size="sm" variant="outline" onClick={() => void copy()}>{t("opencode.copy")}</Button>
        </>}
      </div>
    </details>
  );
}
