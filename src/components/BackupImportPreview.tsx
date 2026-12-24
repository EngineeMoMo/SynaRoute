import { useState } from "react";
import { LegacyBackupWarning } from "@/components/LegacyBackupWarning";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { api } from "@/lib/bridge";
import type { TFunc } from "@/lib/i18n";
import type { ImportPreview, SanitizedBackupOutcome } from "@/types";

export function BackupImportPreview({
  path,
  preview,
  busy,
  onBusyChange,
  legacyConsent = false,
  onLegacyConsent,
  t,
}: {
  path: string;
  preview: ImportPreview;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  legacyConsent?: boolean;
  onLegacyConsent?: (allowed: boolean) => void;
  t: TFunc;
}) {
  const [sanitized, setSanitized] = useState<SanitizedBackupOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sanitize = async () => {
    if (busy) return;
    onBusyChange(true);
    setError(null);
    try {
      const outcome = await api.sanitizeLegacyBackup(path);
      if (outcome) setSanitized(outcome);
    } catch (error) {
      setError(String((error as Error)?.message ?? error));
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <>
      <div className="space-y-1 text-xs leading-relaxed text-text-secondary">
        <p className="break-all font-mono">{path}</p>
        <p>{preview.localConfig ? t("backup.localConfigInfo") : t("backup.fileInfo", { version: preview.appVersion, time: preview.exportedAt })}</p>
        <p className="text-sm text-text-primary">
          {t("backup.summary", {
            keys: preview.keyCount,
            vendors: preview.vendorCount,
            brain: preview.brainCount,
          })}
        </p>
        <p>{preview.hasSecrets ? t("backup.hasSecrets") : t("backup.noSecrets")}</p>
      </div>
      {preview.localConfig && <InlineAlert>{t("backup.localConfigHint")}</InlineAlert>}
      {preview.unauthenticatedSecrets && (
        <InlineAlert tone="warning" role="alert">
          <p>{t("backup.unauthenticatedWarning")}</p>
          <label className="mt-2 flex items-start gap-2 font-bold">
            <input type="checkbox" className="mt-[3px]" checked={legacyConsent} disabled={busy || !onLegacyConsent} onChange={(event) => onLegacyConsent?.(event.target.checked)} />
            {t("backup.legacyConsent")}
          </label>
        </InlineAlert>
      )}
      <LegacyBackupWarning
        count={preview.plaintextBalanceTokens}
        busy={busy}
        onSanitize={() => void sanitize()}
        t={t}
      />
      {sanitized && (
        <InlineAlert tone="success" role="status" className="break-all">
          {t("backup.sanitizedDone", { n: sanitized.removedTokens, path: sanitized.path })}
        </InlineAlert>
      )}
      {error && <InlineAlert tone="danger" role="alert" className="whitespace-pre-line">{error}</InlineAlert>}
    </>
  );
}
