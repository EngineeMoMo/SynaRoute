import { useState } from "react";
import { X, Copy, Trash2, Download, Archive, ArchiveRestore } from "lucide-react";
import type { CodexSessionRow } from "@/types";
import { useT } from "@/lib/useT";
import { Button, IconButton } from "@/components/ui/Button";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader, dialogTitle } from "@/components/ui/DialogFrame";

export function SessionDetailDialog({ row, disabled, onClose, onExport, onArchive, onDelete }: {
  row: CodexSessionRow;
  disabled: boolean;
  onClose: () => void;
  onExport: (row: CodexSessionRow) => void;
  onArchive: (row: CodexSessionRow) => void;
  onDelete: (row: CodexSessionRow) => void;
}) {
  const t = useT();
  const [notice, setNotice] = useState("");
  const validId = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(row.threadId);
  const command = validId ? `codex resume ${row.threadId}` : "";
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setNotice(t("sessions.copied")); }
    catch { setNotice(t("sessions.copyFailed")); }
  };
  const formatTime = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : "—";
  const entries = [
    [t("sessions.sessionId"), row.threadId],
    [t("sessions.colCwd"), row.cwd],
    [t("sessions.projectLabel"), row.project],
    [t("sessions.colProvider"), row.provider],
    [t("sessions.colModel"), row.model && row.effort ? `${row.model} (${row.effort})` : row.model || row.effort],
    [t("sessions.createdAt"), formatTime(row.timestamp)],
    [t("sessions.updatedAt"), formatTime(row.updatedAt || row.timestamp)],
    [t("sessions.archiveFilter"), t(row.archived ? "sessions.archived" : "sessions.activeOnly")],
    [t("sessions.rolloutPath"), row.relPath],
  ];
  return <DialogFrame size="xl" ariaLabelledBy="session-detail-title" onClose={onClose}>
    <DialogHeader>
      <h2 id="session-detail-title" className={`${dialogTitle} min-w-0 break-words`}>{row.title || t("sessions.noTitle")}</h2>
      <IconButton variant="ghost" label={t("sessions.close")} onClick={onClose} icon={<X size={18} />} />
    </DialogHeader>
    <DialogBody className="space-y-4">
      {row.databaseOnly && <p className="text-text-secondary">{t("sessions.databaseOnlyHint")}</p>}
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-[8rem_1fr]">
        {entries.map(([label, value]) => <div key={label} className="contents"><dt className="text-text-secondary">{label}</dt><dd className="min-w-0 break-words">{value || "—"}</dd></div>)}
      </dl>
      {command && <div className="space-y-2 border-t border-border pt-4">
        <p className="text-xs text-text-secondary">{t("sessions.resumeHint")}</p>
        <code className="sr-code block break-all text-xs">{command}</code>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void copy(command)}><Copy size={14} aria-hidden />{t("sessions.copyResume")}</Button>
          <Button variant="outline" size="sm" onClick={() => void copy(row.threadId)}><Copy size={14} aria-hidden />{t("sessions.copyId")}</Button>
          {notice && <p role="status" className="text-xs text-text-secondary">{notice}</p>}
        </div>
      </div>}
    </DialogBody>
    <DialogFooter className="flex-wrap">
      <Button variant="danger-outline" size="sm" className="mr-auto" disabled={disabled || row.databaseOnly} onClick={() => onDelete(row)}><Trash2 size={14} aria-hidden />{t("sessions.delete")}</Button>
      <Button variant="outline" size="sm" disabled={disabled || row.databaseOnly} onClick={() => onArchive(row)}>{row.archived ? <ArchiveRestore size={14} aria-hidden /> : <Archive size={14} aria-hidden />}{t(row.archived ? "sessions.restore" : "sessions.archive")}</Button>
      <Button variant="outline" size="sm" disabled={disabled || row.databaseOnly} onClick={() => onExport(row)}><Download size={14} aria-hidden />{t("sessions.export")}</Button>
    </DialogFooter>
  </DialogFrame>;
}
