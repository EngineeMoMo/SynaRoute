import { CheckCircle2 } from "lucide-react";
import { useStore } from "@/store";
import { useT } from "@/lib/useT";
import { Button } from "@/components/ui/Button";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader, DialogTitle } from "@/components/ui/DialogFrame";

export function ConfigAppliedDialog() {
  const configAppliedCategory = useStore((s) => s.configAppliedCategory);
  const clearConfigApplied = useStore((s) => s.clearConfigApplied);
  const t = useT();

  if (!configAppliedCategory) return null;

  const toolName = t(`nav.${configAppliedCategory}`);

  return (
    <DialogFrame size="sm" ariaLabelledBy="config-applied-title" ariaDescribedBy="config-applied-desc" onClose={clearConfigApplied}>
      <DialogHeader>
        <DialogTitle id="config-applied-title" icon={CheckCircle2} tone="success">{t("proxy.configAppliedTitle")}</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <p id="config-applied-desc" className="leading-relaxed">{t("proxy.configAppliedDesc", { tool: toolName })}</p>
      </DialogBody>
      <DialogFooter>
        <Button onClick={clearConfigApplied}>{t("common.ok")}</Button>
      </DialogFooter>
    </DialogFrame>
  );
}
