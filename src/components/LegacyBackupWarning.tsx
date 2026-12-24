import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import type { TFunc } from "@/lib/i18n";

export function LegacyBackupWarning({
  count,
  busy,
  onSanitize,
  t,
}: {
  count: number;
  busy: boolean;
  onSanitize: () => void;
  t: TFunc;
}) {
  if (!(count > 0)) return null;
  return (
    <InlineAlert tone="warning" role="alert">
      <p className="font-bold">{t("backup.legacyTokensTitle", { n: count })}</p>
      <p>{t("backup.legacyTokensWarning")}</p>
      <p className="mt-1">{t("backup.sanitizeHint")}</p>
      <Button type="button" variant="outline" size="sm" className="mt-2" disabled={busy} onClick={onSanitize}>
        {t("backup.sanitizeAction")}
      </Button>
    </InlineAlert>
  );
}
