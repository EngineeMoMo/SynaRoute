import { useId, type ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader, DialogTitle, type DialogSize } from "@/components/ui/DialogFrame";

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  tone = "danger",
  size = "sm",
}: {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  /** "danger" for destructive or irreversible actions (the default); "primary" for an ordinary confirmation. */
  tone?: "danger" | "primary";
  /** 说明里有表格时才需要放宽。 */
  size?: DialogSize;
}) {
  const titleId = useId();
  const descriptionId = useId();

  return (
    <DialogFrame
      size={size}
      role="alertdialog"
      ariaLabelledBy={titleId}
      ariaDescribedBy={descriptionId}
      onClose={busy ? undefined : onCancel}
    >
      <DialogHeader>
        <DialogTitle id={titleId} icon={tone === "danger" ? AlertTriangle : Info} tone={tone}>{title}</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <div id={descriptionId} className="leading-relaxed text-text-secondary">{description}</div>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={onCancel} disabled={busy} autoFocus>
          {cancelLabel}
        </Button>
        <Button variant={tone} onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </DialogFrame>
  );
}
