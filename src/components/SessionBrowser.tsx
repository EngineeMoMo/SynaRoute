import { useEffect, useMemo, useState } from "react";
import { Archive, ArchiveRestore, Trash2, ChevronLeft, ChevronRight } from "lucide-react";
import type { CodexSessionList, CodexSessionRow } from "@/types";
import { withShortcut } from "@/lib/shortcuts";
import { useT } from "@/lib/useT";
import { defaultSessionFilters, filterSessions, groupSessions, type SessionFilters, type SessionGrouping, type SessionPageQuery } from "@/lib/codexSessionBrowser";
import { Button } from "@/components/ui/Button";
import { Choices } from "@/components/ui/Choices";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { SessionTable } from "@/components/SessionTable";

const control = "sr-control h-9 px-2 text-xs";

export function SessionBrowser({ data, picked, disabled, onSelect, onDetails, onExport, onDelete, onArchive, onQuery }: {
  data: CodexSessionList;
  picked: Set<string>;
  disabled: boolean;
  onSelect: (paths: string[], selected: boolean) => void;
  onDetails: (row: CodexSessionRow) => void;
  onExport: (row: CodexSessionRow) => void;
  onDelete: (paths: string[]) => void;
  onArchive: (paths: string[], archived: boolean) => void;
  onQuery?: (query: SessionPageQuery) => void;
}) {
  const t = useT();
  const [filters, setFilters] = useState<SessionFilters>(defaultSessionFilters);
  const [mode, setMode] = useState<SessionGrouping>("project");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  useEffect(() => {
    const timer = setTimeout(() => onQuery?.({ ...filters, grouping: mode, page, pageSize }), 180);
    return () => clearTimeout(timer);
  }, [filters, mode, page, pageSize, onQuery]);
  const updateFilter = <Key extends keyof SessionFilters>(key: Key, value: SessionFilters[Key]) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setPage(0);
  };
  const filtered = useMemo(() => data.page ? data.rows : filterSessions(data.rows, filters, data.currentProvider), [data, filters]);
  const groups = useMemo(() => groupSessions(filtered, mode), [filtered, mode]);
  const ordered = useMemo(() => groups.flatMap((group) => group.rows), [groups]);
  const filteredTotal = data.page?.filteredTotal ?? filtered.length;
  const pageCount = Math.max(1, Math.ceil(filteredTotal / pageSize));
  const currentPage = data.page?.page ?? Math.min(page, pageCount - 1);
  const pageRows = data.page ? data.rows : ordered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const pageGroups = groupSessions(pageRows, mode);
  const pagePaths = pageRows.filter((row) => !row.databaseOnly).map((row) => row.relPath);
  const visiblePaths = new Set(pageRows.map((row) => row.relPath));
  const hiddenSelected = [...picked].filter((path) => !visiblePaths.has(path)).length;

  return <section className="space-y-3" aria-label={t("sessions.browser")}>
    {data.stats.indexingChanged && <InlineAlert tone="warning" role="status">{t("sessions.indexingChanged")}</InlineAlert>}
    {!!data.stats.metadataFailures && <InlineAlert tone="warning" role="status">{t("sessions.metadataFailures", { n: data.stats.metadataFailures })}</InlineAlert>}
    <div className="flex flex-wrap items-center gap-2">
      <input data-page-search type="search" title={withShortcut(t("sessions.filter"), "F")} aria-keyshortcuts="Control+f Meta+f" value={filters.query} onChange={(event) => updateFilter("query", event.target.value)}
        placeholder={t("sessions.filterPlaceholder")} aria-label={t("sessions.filter")}
        className="sr-control h-9 min-w-0 flex-1 basis-64 px-2.5" />
      <select aria-label={t("sessions.archiveFilter")} value={filters.archive} className={control}
        onChange={(event) => updateFilter("archive", event.target.value as SessionFilters["archive"])}>
        <option value="active">{t("sessions.activeOnly")}</option>
        <option value="archived">{t("sessions.archivedOnly")}</option>
        <option value="all">{t("sessions.allStates")}</option>
      </select>
      <select aria-label={t("sessions.sourceFilter")} value={filters.source} className={control}
        onChange={(event) => updateFilter("source", event.target.value as SessionFilters["source"])}>
        <option value="user">{t("sessions.userOnly")}</option>
        <option value="internal">{t("sessions.internalOnly")}</option>
        <option value="all">{t("sessions.allSources")}</option>
      </select>
      <select aria-label={t("sessions.sort")} value={filters.sort} className={control}
        onChange={(event) => updateFilter("sort", event.target.value as SessionFilters["sort"])}>
        <option value="updated">{t("sessions.sortUpdated")}</option>
        <option value="created">{t("sessions.sortCreated")}</option>
        <option value="title">{t("sessions.sortTitle")}</option>
      </select>
    </div>
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 pb-2 text-xs">
      <Choices<SessionGrouping>
        label={t("sessions.grouping")}
        value={mode}
        items={(["project", "time"] as const).map((grouping) => ({ value: grouping, label: t(`sessions.group.${grouping}`) }))}
        onChange={(grouping) => { setMode(grouping); setPage(0); setCollapsed(new Set()); }}
      />
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={filters.onlyMismatched} onChange={(event) => updateFilter("onlyMismatched", event.target.checked)} />
        {t("sessions.onlyMismatched")}
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={filters.onlyModelGone} onChange={(event) => updateFilter("onlyModelGone", event.target.checked)} />
        {t("sessions.onlyModelGone")}
      </label>
      <span className="ml-auto text-text-secondary" role="status">{t("sessions.filtered", { n: filteredTotal, total: data.stats.total })}</span>
    </div>
    {pageGroups.length === 0 ? <div className="sr-group space-y-3 px-4 py-3.5">
      <p>{t("sessions.noMatches")}</p>
      <Button variant="outline" size="sm" onClick={() => { setFilters({ ...defaultSessionFilters, archive: "all", source: "all" }); setPage(0); }}>
        {t("sessions.resetFilters")}
      </Button>
    </div> : <SessionTable
      groups={pageGroups.map((group) => {
        const allRows = groups.find((candidate) => candidate.key === group.key)?.rows ?? group.rows;
        return {
          key: group.key,
          label: mode === "time" ? t(`sessions.time.${group.key}`) : group.label || t("sessions.unknownProject"),
          total: allRows.length,
          rows: group.rows,
          selectable: allRows.filter((row) => !row.databaseOnly).map((row) => row.relPath),
        };
      })}
      pagePaths={pagePaths}
      currentProvider={data.currentProvider}
      picked={picked}
      collapsed={collapsed}
      showCwd={mode === "time"}
      disabled={disabled}
      onToggleGroup={(key) => setCollapsed((previous) => {
        const next = new Set(previous);
        if (!next.delete(key)) next.add(key);
        return next;
      })}
      onSelect={onSelect}
      onExport={onExport}
      onDetails={onDetails}
      onArchive={(row) => onArchive([row.relPath], !row.archived)}
      onDelete={(row) => onDelete([row.relPath])}
    />}
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
      <span className="text-xs text-text-secondary">{t("sessions.page", { page: currentPage + 1, pages: pageCount, total: filteredTotal })}</span>
      <div className="flex items-center gap-2">
        <select aria-label={t("sessions.pageSize")} value={pageSize} className="sr-control h-8 px-2 text-xs"
          onChange={(event) => { setPageSize(Number(event.target.value)); setPage(0); }}>
          {[25, 50, 100].map((size) => <option key={size} value={size}>{t("sessions.perPage", { n: size })}</option>)}
        </select>
        <Button variant="outline" size="sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={14} aria-hidden />{t("sessions.previous")}</Button>
        <Button variant="outline" size="sm" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>{t("sessions.next")}<ChevronRight size={14} aria-hidden /></Button>
      </div>
    </div>
    {/* 勾了才出现，贴在底部：列表很长时，勾完最后一条也不用滚回去找按钮。 */}
    {picked.size > 0 && <div className="sr-dock">
      <span className="ml-1 mr-1 font-bold">{t("sessions.selected", { n: picked.size })}</span>
      <Button variant="outline" size="sm" disabled={disabled} onClick={() => onArchive([...picked], true)}><Archive size={14} aria-hidden />{t("sessions.archiveSelected")}</Button>
      <Button variant="outline" size="sm" disabled={disabled} onClick={() => onArchive([...picked], false)}><ArchiveRestore size={14} aria-hidden />{t("sessions.restoreSelected")}</Button>
      <Button variant="danger-outline" size="sm" disabled={disabled} onClick={() => onDelete([...picked])}><Trash2 size={14} aria-hidden />{t("sessions.deleteSelected")}</Button>
      <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onSelect([...picked], false)}>{t("sessions.clearSelection")}</Button>
      {hiddenSelected > 0 && <span className="w-full text-xs text-warning">{t("sessions.pickedHidden", { n: hiddenSelected })}</span>}
    </div>}
  </section>;
}
