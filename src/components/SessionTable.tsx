// 会话页那张表。从 CodexSessionsPage 抽出来的：那一页现在还要放统计卡、同步区、索引孤儿区，
// 表格本身又长了标题/模型两列 —— 两者混在一个文件里会让「改一列」变成在三百行里找。
//
// 🔴 **标题这一列是本轮借鉴 CodexPlusPlus 时补的最大缺口。** 在它之前这张表只有时间、
// provider、工作目录 —— 用户面对的是一串时间戳和同一个目录，压根认不出哪条是哪条对话。
// 标题的取值顺序在后端（`codex_session_view.rs`）：会话库的 `name`（Codex 自己生成的短标题）
// → `title` / `first_user_message` → 从正文读第一条用户消息。
//
// `forked` / `threadSource` 两个徽标**只标注、不隐藏**：CodexPlusPlus 的列表直接读 sqlite，
// 于是本机 5 个会话文件里它只列出 3 条（fork 出来的分支在库里没有记录）。隐藏用户的数据比
// 多显示一行更糟，而不标注的话「我明明只开了几个对话，这里怎么多出两条」无从解释。

import type { CodexSessionRow } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { Archive, ArchiveRestore, Download, Trash2 } from "lucide-react";
import { useT } from "@/lib/useT";

export function SessionTable({
  rows,
  currentProvider,
  picked,
  onToggle,
  onExport,
  onDetails,
  onArchive,
  onDelete,
  disabled = false,
}: {
  rows: CodexSessionRow[];
  currentProvider: string;
  picked: Set<string>;
  onToggle: (relPath: string) => void;
  onExport: (row: CodexSessionRow) => void;
  onDetails: (row: CodexSessionRow) => void;
  onArchive: (row: CodexSessionRow) => void;
  onDelete: (row: CodexSessionRow) => void;
  disabled?: boolean;
}) {
  const t = useT();
  return (
    // 🔴 **`max-h-[70vh]` 是 sticky 表头能生效的前提，不是装饰。**
    //
    // CSS 语义：`overflow-x: auto` 会让 `overflow-y` 一并计算成 `auto`，于是**本容器**
    // （而不是页面）成了 sticky 的 scrollport。而它此前没有任何高度约束 → 永远不竖滚 →
    // `position: sticky` 没有可贴的边，**一点作用都没有**。
    //
    // 实测（2026-09-10，40 行 / 1100×460）：加上限之前，表格顶部滚到视口上方 200px 时
    // `thead.top` 也是 **-200**（跟着内容滚走）；而 `getComputedStyle` 照样报 `sticky` ——
    // 类名在、计算值对、行为是空的，正是本仓最在意的那类「界面撒谎」。
    //
    // 上限取 70vh 而不是固定像素：会话少时表格是自然高度、整页一起滚（不产生嵌套滚动区）；
    // 会话多到超过它才在表内滚，而那恰好是表头钉住唯一有价值的时候。
    <div className="max-h-[70vh] overflow-auto rounded-control border border-border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 bg-surface text-left text-text-muted shadow-[0_1px_0_0] shadow-border">
          <tr>
            <th className="w-8 px-3 py-2" />
            <th className="px-3 py-2">{t("sessions.colTitle")}</th>
            <th className="px-3 py-2">{t("sessions.colProvider")}</th>
            <th className="px-3 py-2">{t("sessions.colModel")}</th>
            <th className="px-3 py-2">{t("sessions.updatedAt")}</th>
            <th className="px-3 py-2">{t("sessions.colCwd")}</th>
            <th className="px-3 py-2 text-right">{t("sessions.colSize")}</th>
            <th className="px-3 py-2 text-right">{t("sessions.colOps")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const bad = !!currentProvider && r.provider !== currentProvider;
            return (
              <tr key={r.relPath} className="border-t border-border align-top">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label={t("sessions.selectSession", { title: r.title || r.threadId || r.relPath })}
                    disabled={disabled || r.databaseOnly}
                    checked={picked.has(r.relPath)}
                    onChange={() => onToggle(r.relPath)}
                  />
                </td>
                <td className="max-w-[24rem] px-3 py-2">
                  <button type="button" onClick={() => onDetails(r)} className="block max-w-full truncate text-left text-text-primary hover:text-primary hover:underline" title={r.title || r.relPath}>
                    {r.title || t("sessions.noTitle")}
                  </button>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                    {r.archived && <Badge variant="neutral">{t("sessions.archived")}</Badge>}
                    {r.databaseOnly && <Badge variant="neutral">{t("sessions.databaseOnly")}</Badge>}
                    {r.forked && <Badge variant="neutral">{t("sessions.forked")}</Badge>}
                    {/* `user` 是绝大多数，只标注例外 —— 每行都挂一个「user」是纯噪音 */}
                    {r.threadSource !== "" && r.threadSource !== "user" && (
                      <Badge variant="neutral">{t("sessions.derived")}</Badge>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <code className={bad ? "text-danger" : "text-text-primary"}>{r.provider || "—"}</code>
                  {bad && (
                    <Badge variant="danger" className="ml-2">
                      {t("sessions.mismatch")}
                    </Badge>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-text-muted">
                  <span className={r.modelUnserviceable ? "text-danger" : undefined}>
                    {r.model || "—"}
                  </span>
                  {r.effort && <span className="ml-1 text-xs">({r.effort})</span>}
                  {/* 🔴 只有代理侧能给的那一位：provider 是绿的、打开却仍然不对，成因在这 */}
                  {r.modelUnserviceable && (
                    <Badge variant="danger" className="ml-1">
                      {t("sessions.modelGone")}
                    </Badge>
                  )}
                  {r.tokens > 0 && (
                    <div className="text-xs">{formatTokens(r.tokens)} tokens</div>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-text-primary">{formatTime(r.updatedAt || r.timestamp)}</td>
                <td className="max-w-[16rem] truncate px-3 py-2 text-text-muted" title={r.cwd}>
                  {r.cwd || "—"}
                  {/* Desktop 项目侧栏的归属。空 = 未归入任何项目，那正是「这条对话为什么
                      不在我的项目侧栏里」的答案 —— 与 provider 正交，那一列看不出来。 */}
                  <div className="text-xs">
                    {r.project ? (
                      <span className="opacity-80">{t("sessions.project", { name: r.project })}</span>
                    ) : (
                      <span className="opacity-60">{t("sessions.noProject")}</span>
                    )}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right text-text-muted">
                  {formatBytes(r.bytes)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button
                    type="button"
                    disabled={disabled || r.databaseOnly}
                    onClick={() => onExport(r)}
                    title={t("sessions.export")}
                    className="inline-flex items-center gap-1 rounded-control border border-border px-2 py-1 text-xs text-text-primary transition-colors hover:border-border-strong hover:bg-surface-hover"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t("sessions.export")}
                  </button>
                  <button type="button" disabled={disabled || r.databaseOnly} onClick={() => onArchive(r)}
                    aria-label={t(r.archived ? "sessions.restore" : "sessions.archive")} title={t(r.archived ? "sessions.restore" : "sessions.archive")}
                    className="ml-1 inline-flex rounded-control p-1.5 text-text-muted hover:bg-surface-hover hover:text-primary disabled:opacity-50">
                    {r.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                  </button>
                  <button type="button" disabled={disabled || r.databaseOnly} onClick={() => onDelete(r)} aria-label={t("sessions.delete")} title={t("sessions.delete")}
                    className="ml-1 inline-flex rounded-control p-1.5 text-text-muted hover:bg-danger/8 hover:text-danger disabled:opacity-50"><Trash2 size={15} /></button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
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
