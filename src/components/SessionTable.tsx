// Codex 会话那张表。整个列表是一张表，分组是表里的一段：表头只有一行，滚动时贴在页面顶上。
//
// 🔴 **标题这一列是本轮借鉴 CodexPlusPlus 时补的最大缺口。** 在它之前这张表只有时间、
// provider、工作目录 —— 用户面对的是一串时间戳和同一个目录，压根认不出哪条是哪条对话。
// 标题的取值顺序在后端（`codex_session_view.rs`）：会话库的 `name`（Codex 自己生成的短标题）
// → `title` / `first_user_message` → 从正文读第一条用户消息。
//
// `forked` / `threadSource` 两个标注**只标注、不隐藏**：CodexPlusPlus 的列表直接读 sqlite，
// 于是本机 5 个会话文件里它只列出 3 条（fork 出来的分支在库里没有记录）。隐藏用户的数据比
// 多显示一行更糟，而不标注的话「我明明只开了几个对话，这里怎么多出两条」无从解释。

import { Fragment } from "react";
import type { CodexSessionRow } from "@/types";
import { Archive, ArchiveRestore, ChevronDown, Download, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { Meta } from "@/components/ui/Meta";
import { useT } from "@/lib/useT";
import { formatRelativeTime } from "@/lib/utils";

export interface SessionTableGroup {
  key: string;
  label: string;
  /** 这一组的全部条数；`rows` 只是落在当前页里的那些。 */
  total: number;
  rows: CodexSessionRow[];
  /** 勾选整组时会选中的路径。 */
  selectable: string[];
}

export function SessionTable({
  groups,
  pagePaths,
  currentProvider,
  picked,
  collapsed,
  showCwd,
  onToggleGroup,
  onSelect,
  onExport,
  onDetails,
  onArchive,
  onDelete,
  disabled = false,
}: {
  groups: SessionTableGroup[];
  /** 表头那个勾选框管的范围：当前页能勾选的路径。 */
  pagePaths: string[];
  currentProvider: string;
  picked: Set<string>;
  collapsed: Set<string>;
  /** 按项目分组时，目录已经写在组名上了。 */
  showCwd: boolean;
  onToggleGroup: (key: string) => void;
  onSelect: (paths: string[], selected: boolean) => void;
  onExport: (row: CodexSessionRow) => void;
  onDetails: (row: CodexSessionRow) => void;
  onArchive: (row: CodexSessionRow) => void;
  onDelete: (row: CodexSessionRow) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const selectAll = (paths: string[], label: string) => (
    <SelectAll paths={paths} picked={picked} label={label} disabled={disabled} onSelect={onSelect} />
  );
  return (
    // 🔴 **外面不能再套 `overflow` 容器。** 表头靠 `position: sticky` 贴在滚动区顶上，
    // 而任何 `overflow-x/y: auto` 都会让那一层变成 sticky 的参照：它自己不滚，表头就跟着
    // 内容一起滚走 —— `getComputedStyle` 照样报 `sticky`，类名在、行为是空的（2026-09-10 实测）。
    <table className="sr-table">
      <thead className="sticky top-0 z-10 bg-background">
        <tr>
          <th scope="col" className="w-9">{selectAll(pagePaths, t("sessions.selectPage"))}</th>
          <th scope="col">{t("sessions.colTitle")}</th>
          <th scope="col">{t("sessions.colProvider")}</th>
          <th scope="col">{t("sessions.colModel")}</th>
          <th scope="col">{t("sessions.updatedAt")}</th>
          <th scope="col"><span className="sr-only">{t("sessions.colOps")}</span></th>
        </tr>
      </thead>
      {groups.map((group, index) => {
        const region = `session-group-${index}`;
        const expanded = !collapsed.has(group.key);
        return <Fragment key={group.key}>
          <tbody>
            <tr>
              <td className="pt-5">{selectAll(group.selectable, `${t("sessions.selectGroup")} ${group.label}`)}</td>
              <td colSpan={5} className="pt-5">
                <button type="button" className="flex max-w-full items-start gap-1.5 text-left" aria-expanded={expanded} aria-controls={region} onClick={() => onToggleGroup(group.key)}>
                  <span className="min-w-0 break-all font-bold">{group.label}</span>
                  <span className="shrink-0 text-text-secondary">{group.total}</span>
                  <ChevronDown size={15} aria-hidden className={`mt-0.5 shrink-0 text-text-secondary transition-transform ${expanded ? "" : "-rotate-90"}`} />
                </button>
              </td>
            </tr>
          </tbody>
          <tbody id={region} hidden={!expanded}>
            {expanded && group.rows.map((r) => {
              const bad = !!currentProvider && r.provider !== currentProvider;
              const locked = disabled || r.databaseOnly;
              const updated = r.updatedAt || r.timestamp;
              const updatedMs = Date.parse(updated);
              return (
                <tr key={r.relPath}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={t("sessions.selectSession", { title: r.title || r.threadId || r.relPath })}
                      disabled={locked}
                      checked={picked.has(r.relPath)}
                      onChange={() => onSelect([r.relPath], !picked.has(r.relPath))}
                    />
                  </td>
                  <td className="w-full max-w-0">
                    <button type="button" onClick={() => onDetails(r)} className="block max-w-full truncate text-left hover:text-primary hover:underline" title={r.title || r.relPath}>
                      {r.title || t("sessions.noTitle")}
                    </button>
                    {/* `user` 是绝大多数，只标注例外 —— 每行都写一个「user」是纯噪音。
                        项目归属：空 = 未归入任何项目，那正是「这条对话为什么不在我的项目侧栏里」的答案。 */}
                    <Meta items={[
                      r.archived && t("sessions.archived"),
                      r.databaseOnly && t("sessions.databaseOnly"),
                      r.forked && t("sessions.forked"),
                      r.threadSource !== "" && r.threadSource !== "user" && t("sessions.derived"),
                      showCwd && r.cwd,
                      r.project ? t("sessions.project", { name: r.project }) : t("sessions.noProject"),
                    ]} />
                  </td>
                  <td className="whitespace-nowrap">
                    <span className={bad ? "text-danger" : undefined}>{r.provider || "—"}</span>
                    {bad && <p className="text-danger">{t("sessions.mismatch")}</p>}
                  </td>
                  <td>
                    {/* 宽度写在里层：标题那一列占满剩余宽度，不写死的话模型名会被挤成一字一行。 */}
                    <div className="w-36 break-words">
                      <p className={r.modelUnserviceable ? "text-danger" : undefined}>{r.model || "—"}{r.effort && ` (${r.effort})`}</p>
                      {/* 🔴 只有代理侧能给的那一位：provider 是对的、打开却仍然不对，成因在这 */}
                      {r.modelUnserviceable && <p className="text-danger">{t("sessions.modelGone")}</p>}
                      {r.tokens > 0 && <p className="text-text-secondary">{formatTokens(r.tokens)} token</p>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    <time dateTime={updated || undefined} title={formatTime(updated)}>{Number.isFinite(updatedMs) ? formatRelativeTime(updatedMs, t) : "—"}</time>
                    <p className="text-text-secondary">{formatBytes(r.bytes)}</p>
                  </td>
                  <td>
                    <div className="-my-1 flex">
                      <IconButton variant="ghost" disabled={locked} label={t("sessions.export")} title={t("sessions.export")} icon={<Download size={15} />} onClick={() => onExport(r)} />
                      <IconButton variant="ghost" disabled={locked} label={t(r.archived ? "sessions.restore" : "sessions.archive")} title={t(r.archived ? "sessions.restore" : "sessions.archive")} icon={r.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />} onClick={() => onArchive(r)} />
                      <IconButton variant="ghost" disabled={locked} label={t("sessions.delete")} title={t("sessions.delete")} icon={<Trash2 size={15} />} onClick={() => onDelete(r)} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Fragment>;
      })}
    </table>
  );
}

/** 一次勾上 / 取消一批；只勾了其中一部分时显示成半选。 */
function SelectAll({ paths, picked, label, disabled, onSelect }: {
  paths: string[];
  picked: Set<string>;
  label: string;
  disabled: boolean;
  onSelect: (paths: string[], selected: boolean) => void;
}) {
  const count = paths.filter((path) => picked.has(path)).length;
  const all = paths.length > 0 && count === paths.length;
  return (
    <input
      type="checkbox"
      aria-label={label}
      title={label}
      disabled={disabled || paths.length === 0}
      checked={all}
      ref={(node) => { if (node) node.indeterminate = count > 0 && !all; }}
      onChange={() => onSelect(paths, !all)}
    />
  );
}

function formatTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** token 数动辄上百万（本机实测一条会话 2 283 034），原样打印读不出量级。 */
function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}K`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}
