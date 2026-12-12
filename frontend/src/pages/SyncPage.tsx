import { useMemo, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  FolderGit2,
  Loader2,
  Play,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useSyncRun, useSyncStatus, useTriggerSyncRun } from "@/hooks/useIntegrations";
import { ApiError } from "@/lib/api";
import { cn, formatNumber, formatTimestampParts } from "@/lib/utils";
import type { ProjectSyncStatusItem } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePicker } from "@/components/filters/DateRangePicker";
import { FileExclusionRulesCard } from "@/components/sync/FileExclusionRulesCard";
import { SortableTableHead, type SortDirection } from "@/components/reports/SortableTableHead";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

type StatusFilter = "all" | "synced" | "active" | "failed" | "pending";
type SyncSortColumn = "repository" | "latestRun" | "lastSynced" | "watermark" | "latestError";

function getRunStatusRank(item: ProjectSyncStatusItem): number {
  const status = item.latest_run_status?.toLowerCase() ?? "";
  if (status === "running") return 0;
  if (status === "queued") return 1;
  if (status === "failed" || Boolean(item.latest_error)) return 2;
  if (status === "succeeded" || status === "completed") return 3;
  return 4;
}

function classifySyncState(item: ProjectSyncStatusItem): Exclude<StatusFilter, "all"> {
  const runStatus = item.latest_run_status?.toLowerCase() ?? "";
  if (runStatus === "queued" || runStatus === "running") {
    return "active";
  }
  if (runStatus === "failed" || Boolean(item.latest_error)) {
    return "failed";
  }
  if (item.last_success_at) {
    return "synced";
  }
  return "pending";
}

function renderRunStatusBadge(status: string | null | undefined, hasError: boolean) {
  const normalized = status?.toLowerCase() ?? "";
  if (normalized === "running") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#dfe0ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#4d15c9]">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        Running
      </span>
    );
  }
  if (normalized === "queued") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#4d15c9]">
        <Clock className="h-3 w-3" aria-hidden="true" />
        Queued
      </span>
    );
  }
  if (normalized === "failed" || hasError) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#ffdad6] px-2.5 py-0.5 text-[11px] font-semibold text-[#93000a]">
        <AlertCircle className="h-3 w-3" aria-hidden="true" />
        Failed
      </span>
    );
  }
  if (normalized === "succeeded" || normalized === "completed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f5ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#0e6746]">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Succeeded
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#f1f2f9] px-2.5 py-0.5 text-[11px] font-semibold text-[#5e5f6a]">
      <Clock className="h-3 w-3" aria-hidden="true" />
      {status ? status : "Never run"}
    </span>
  );
}

/**
 * Admin-only System Sync page for monitoring repository sync health, queuing manual/backfill runs, and inspecting run details.
 *
 * @returns Sync operations dashboard or redirect to `/dashboard` for non-admin accounts.
 */
export function SyncPage() {
  const { isAdmin } = useAuth();

  // Auto-refresh every 5 seconds while any repository has a queued or running job.
  const syncStatusQuery = useSyncStatus(isAdmin, (items) => {
    const hasInFlight = (items ?? []).some((item) => {
      const s = item.latest_run_status?.toLowerCase();
      return s === "queued" || s === "running";
    });
    return hasInFlight ? 5000 : false;
  });

  const triggerSync = useTriggerSyncRun();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortColumn, setSortColumn] = useState<SyncSortColumn>("repository");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [triggerType, setTriggerType] = useState<"manual" | "backfill">("manual");
  const [windowFrom, setWindowFrom] = useState("");
  const [windowTo, setWindowTo] = useState("");
  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [inspectedRunId, setInspectedRunId] = useState<string | null>(null);

  const runDetailQuery = useSyncRun(inspectedRunId);

  const items = useMemo(() => syncStatusQuery.data ?? [], [syncStatusQuery.data]);

  const counts = useMemo(() => {
    let synced = 0;
    let active = 0;
    let failed = 0;
    let pending = 0;
    for (const item of items) {
      const state = classifySyncState(item);
      if (state === "synced") synced += 1;
      else if (state === "active") active += 1;
      else if (state === "failed") failed += 1;
      else pending += 1;
    }
    return { total: items.length, synced, active, failed, pending };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (statusFilter !== "all" && classifySyncState(item) !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.project_name.toLowerCase().includes(q) ||
        item.repository_path.toLowerCase().includes(q)
      );
    });

    const directionFactor = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortColumn) {
        case "repository":
          cmp = a.project_name.localeCompare(b.project_name);
          break;
        case "latestRun":
          cmp = getRunStatusRank(a) - getRunStatusRank(b);
          break;
        case "lastSynced": {
          const aTime = a.last_success_at ? Date.parse(a.last_success_at) : -1;
          const bTime = b.last_success_at ? Date.parse(b.last_success_at) : -1;
          cmp = aTime - bTime;
          break;
        }
        case "watermark": {
          const aTime = a.watermark_at ? Date.parse(a.watermark_at) : -1;
          const bTime = b.watermark_at ? Date.parse(b.watermark_at) : -1;
          cmp = aTime - bTime;
          break;
        }
        case "latestError": {
          const aHasErr = Boolean(a.latest_error);
          const bHasErr = Boolean(b.latest_error);
          if (aHasErr !== bHasErr) {
            cmp = aHasErr ? 1 : -1;
          } else {
            cmp = (a.latest_error ?? "").localeCompare(b.latest_error ?? "");
          }
          break;
        }
      }
      if (cmp !== 0) {
        return cmp * directionFactor;
      }
      return a.project_name.localeCompare(b.project_name);
    });
  }, [items, searchQuery, statusFilter, sortColumn, sortDirection]);

  function handleSortColumn(column: SyncSortColumn) {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(column);
      setSortDirection(column === "repository" || column === "latestRun" ? "asc" : "desc");
    }
  }

  const selectedSet = useMemo(() => new Set(selectedProjectIds), [selectedProjectIds]);
  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every((item) => selectedSet.has(item.project_id));
  const someVisibleSelected =
    filteredItems.some((item) => selectedSet.has(item.project_id)) && !allVisibleSelected;

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  function toggleVisibleSelection() {
    if (allVisibleSelected) {
      const visibleIds = new Set(filteredItems.map((i) => i.project_id));
      setSelectedProjectIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const merged = new Set(selectedProjectIds);
      for (const item of filteredItems) {
        merged.add(item.project_id);
      }
      setSelectedProjectIds(Array.from(merged));
    }
  }

  function toggleProject(projectId: string) {
    setSelectedProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId],
    );
  }

  async function queueRuns(options: {
    projectIds?: string[];
    trigger: "manual" | "backfill";
    fromDate?: string;
    toDate?: string;
  }) {
    setBanner(null);
    if (options.fromDate && options.toDate && options.fromDate > options.toDate) {
      setBanner({
        tone: "error",
        text: "Backfill start date must be on or before the end date.",
      });
      return;
    }

    try {
      const response = await triggerSync.mutateAsync({
        project_ids:
          options.projectIds && options.projectIds.length > 0 ? options.projectIds : undefined,
        trigger: options.trigger,
        window_from: options.fromDate ? `${options.fromDate}T00:00:00Z` : undefined,
        window_to: options.toDate ? `${options.toDate}T23:59:59Z` : undefined,
      });
      setBanner({
        tone: "success",
        text: `Queued ${response.runs.length} ${options.trigger} sync ${response.runs.length === 1 ? "run" : "runs"}. The background sync worker will process them shortly.`,
      });
      if (response.runs.length === 1) {
        setInspectedRunId(response.runs[0].id);
      }
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not queue sync run.",
      });
    }
  }

  function handleCustomSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void queueRuns({
      projectIds: selectedProjectIds.length > 0 ? selectedProjectIds : undefined,
      trigger: triggerType,
      fromDate: windowFrom || undefined,
      toDate: windowTo || undefined,
    });
  }

  const runDetail = runDetailQuery.data;
  const runProjectName = runDetail
    ? items.find((i) => i.project_id === runDetail.project_id)?.project_name ?? runDetail.project_id
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Sync</h1>
          <p className="mt-1 text-sm text-[#5e5f6a]">
            Monitor repository sync health, inspect background runs, and queue manual or backfill
            synchronization.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={syncStatusQuery.isFetching}
            onClick={() => void syncStatusQuery.refetch()}
            className="h-10 gap-2"
          >
            <RefreshCw
              className={cn("h-4 w-4", syncStatusQuery.isFetching && "animate-spin")}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button
            type="button"
            disabled={triggerSync.isPending || items.length === 0}
            onClick={() => void queueRuns({ trigger: "manual" })}
            className="h-10 gap-2"
          >
            {triggerSync.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            Sync all projects
          </Button>
        </div>
      </div>

      {banner && (
        <div
          role={banner.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm",
            banner.tone === "success"
              ? "border-[#b6e4cf] bg-[#e6f5ee] text-[#0e6746]"
              : "border-[#f5c2be] bg-[#ffdad6]/70 text-[#93000a]",
          )}
        >
          {banner.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {syncStatusQuery.error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Failed to load sync status: {syncStatusQuery.error.message}</span>
        </div>
      )}

      <section aria-label="Sync health summary" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
              Tracked repositories
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f2f3ff] text-[#4d15c9]">
              <FolderGit2 className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#191c21] tabular-nums">
            {formatNumber(counts.total)}
          </div>
          <p className="mt-1 text-xs text-[#777886]">Active repositories monitored by the worker</p>
        </article>

        <article className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
              Synced
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e6f5ee] text-[#0e6746]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#0e6746] tabular-nums">
            {formatNumber(counts.synced)}
          </div>
          <p className="mt-1 text-xs text-[#777886]">Up to date with no active sync errors</p>
        </article>

        <article className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
              In progress
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#dfe0ff] text-[#4d15c9]">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#4d15c9] tabular-nums">
            {formatNumber(counts.active)}
          </div>
          <p className="mt-1 text-xs text-[#777886]">
            {counts.active > 0 ? "Auto-refreshing every 5 seconds" : "No queued or running jobs"}
          </p>
        </article>

        <article className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
              Attention needed
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ffdad6]/70 text-[#93000a]">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#93000a] tabular-nums">
            {formatNumber(counts.failed)}
          </div>
          <p className="mt-1 text-xs text-[#777886]">
            {counts.pending > 0
              ? `${counts.pending} pending first sync`
              : "Repositories with failed latest run"}
          </p>
        </article>
      </section>

      <section aria-label="Trigger custom sync" className="surface-card p-5">
        <div className="mb-3">
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
            Queue manual or backfill sync
          </h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">
            Select repositories in the table below to target a subset, or leave unchecked to queue
            all active repositories.
          </p>
        </div>

        <form
          onSubmit={handleCustomSubmit}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[210px_minmax(280px,1fr)_auto] lg:items-end"
        >
          <div className="space-y-1">
            <label
              htmlFor="sync-trigger-type"
              className="block text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase"
            >
              Trigger type
            </label>
            <select
              id="sync-trigger-type"
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as "manual" | "backfill")}
              className="h-10 w-full rounded-lg border border-[#d6d7e4] bg-white px-3 text-sm text-[#191c21] focus:border-[#4d15c9] focus:outline-none"
            >
              <option value="manual">Manual (incremental)</option>
              <option value="backfill">Backfill (window)</option>
            </select>
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
              Sync window (from – to, optional)
            </span>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <DateRangePicker
                  from={windowFrom || undefined}
                  to={windowTo || undefined}
                  placeholder="Incremental from latest watermark (optional)"
                  ariaLabel="Select sync window date range"
                  onChange={(range) => {
                    setWindowFrom(range.from);
                    setWindowTo(range.to);
                  }}
                  onClear={() => {
                    setWindowFrom("");
                    setWindowTo("");
                  }}
                />
              </div>
              {(windowFrom || windowTo) && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label="Clear sync window"
                  onClick={() => {
                    setWindowFrom("");
                    setWindowTo("");
                  }}
                  className="h-10 shrink-0 px-3 text-xs"
                >
                  Clear
                </Button>
              )}
            </div>
          </div>

          <Button
            type="submit"
            disabled={triggerSync.isPending || items.length === 0}
            className="h-10 gap-2"
          >
            {triggerSync.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            {selectedProjectIds.length > 0
              ? `Queue ${selectedProjectIds.length} selected`
              : "Queue all projects"}
          </Button>
        </form>
      </section>

      <FileExclusionRulesCard />

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] px-5 py-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", `All (${counts.total})`],
                ["synced", `Synced (${counts.synced})`],
                ["active", `In progress (${counts.active})`],
                ["failed", `Failed (${counts.failed})`],
                ["pending", `Pending (${counts.pending})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                  statusFilter === key
                    ? "bg-[#dfe0ff] text-[#4d15c9]"
                    : "text-[#5e5f6a] hover:bg-[#f2f3ff]",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-[280px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Filter repositories"
              placeholder="Filter repositories…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pr-9 pl-9"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear repository filter"
                onClick={() => setSearchQuery("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {syncStatusQuery.isLoading ? (
          <div className="space-y-2.5 p-5">
            {Array.from({ length: 5 }, (_, idx) => (
              <Skeleton key={idx} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#5e5f6a]">
            {items.length === 0 ? (
              <span>
                No tracked repositories found. Configure GitLab on the{" "}
                <Link to="/integrations" className="font-semibold text-[#4d15c9] hover:underline">
                  Integrations
                </Link>{" "}
                page first.
              </span>
            ) : (
              "No repositories match the current filter."
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] table-fixed border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                  <th className="w-11 py-3 pr-1.5 pl-5">
                    <Checkbox
                      aria-label="Select all visible repositories"
                      checked={
                        allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false
                      }
                      onCheckedChange={toggleVisibleSelection}
                    />
                  </th>
                  <SortableTableHead
                    column="repository"
                    label="Repository"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    align="left"
                    className="px-2.5 py-3"
                  />
                  <SortableTableHead
                    column="latestRun"
                    label="Latest run"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    align="left"
                    className="w-[112px] px-2.5 py-3 whitespace-nowrap"
                  />
                  <SortableTableHead
                    column="lastSynced"
                    label="Last synced"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    align="left"
                    className="w-[132px] px-2.5 py-3 whitespace-nowrap"
                  />
                  <SortableTableHead
                    column="watermark"
                    label="Watermark"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    align="left"
                    className="w-[132px] px-2.5 py-3 whitespace-nowrap"
                  />
                  <SortableTableHead
                    column="latestError"
                    label="Latest error"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    align="left"
                    className="w-[128px] px-2.5 py-3 whitespace-nowrap xl:w-[170px]"
                  />
                  <th className="w-[216px] py-3 pr-5 pl-2.5 text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f1f8]">
                {filteredItems.map((item) => {
                  const lastTs = formatTimestampParts(item.last_success_at);
                  const watermarkTs = formatTimestampParts(item.watermark_at);
                  const isSelected = selectedSet.has(item.project_id);

                  return (
                    <tr key={item.project_id} className="hover:bg-[#f8f8fd]">
                      <td className="py-3.5 pr-1.5 pl-5">
                        <Checkbox
                          aria-label={`Select ${item.project_name}`}
                          checked={isSelected}
                          onCheckedChange={() => toggleProject(item.project_id)}
                        />
                      </td>
                      <td className="min-w-0 px-2.5 py-3.5">
                        <Link
                          to={`/projects/${item.project_id}`}
                          title={item.project_name}
                          className="block truncate font-semibold text-[#191c21] hover:text-[#4d15c9] hover:underline"
                        >
                          {item.project_name}
                        </Link>
                        <div
                          title={item.repository_path}
                          className="truncate font-mono text-[11px] text-[#777886]"
                        >
                          {item.repository_path}
                        </div>
                      </td>
                      <td className="px-2.5 py-3.5 whitespace-nowrap">
                        {renderRunStatusBadge(item.latest_run_status, Boolean(item.latest_error))}
                      </td>
                      <td className="px-2.5 py-3.5 text-xs whitespace-nowrap text-[#5e5f6a] tabular-nums">
                        {item.last_success_at ? `${lastTs.date} · ${lastTs.time}` : "Never"}
                      </td>
                      <td className="px-2.5 py-3.5 text-xs whitespace-nowrap text-[#5e5f6a] tabular-nums">
                        {item.watermark_at ? `${watermarkTs.date} · ${watermarkTs.time}` : "—"}
                      </td>
                      <td
                        title={item.latest_error ?? undefined}
                        className="truncate px-2.5 py-3.5 text-xs text-[#93000a]"
                      >
                        {item.latest_error ?? "—"}
                      </td>
                      <td className="py-3.5 pr-5 pl-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {item.latest_run_id && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setInspectedRunId(item.latest_run_id)}
                              className="h-8 px-2 text-xs"
                            >
                              Inspect run
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={triggerSync.isPending}
                            onClick={() =>
                              void queueRuns({
                                projectIds: [item.project_id],
                                trigger: "manual",
                              })
                            }
                            className="h-8 gap-1.5 px-2.5 text-xs"
                          >
                            <RefreshCw className="h-3 w-3" aria-hidden="true" />
                            Sync now
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        open={Boolean(inspectedRunId)}
        onOpenChange={(nextOpen) => !nextOpen && setInspectedRunId(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Sync run details</DialogTitle>
            <DialogDescription>
              {runProjectName ? `Repository: ${runProjectName}` : "Loading sync run telemetry…"}
            </DialogDescription>
          </DialogHeader>

          {runDetailQuery.isLoading ? (
            <div className="space-y-3 py-2">
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
          ) : runDetailQuery.error ? (
            <div className="rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 p-3.5 text-xs text-[#93000a]">
              Could not load sync run details: {runDetailQuery.error.message}
            </div>
          ) : runDetail ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#eceef7] bg-[#f8f8fd] px-3.5 py-2.5">
                <div>
                  <div className="text-[11px] font-semibold text-[#777886] uppercase">Run ID</div>
                  <div className="font-mono text-xs text-[#191c21]">{runDetail.id}</div>
                </div>
                {renderRunStatusBadge(runDetail.status, Boolean(runDetail.error_message))}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-[#eceef7] bg-white p-3 text-center">
                  <div className="text-[11px] font-semibold text-[#777886] uppercase">Imported</div>
                  <div className="mt-1 text-lg font-bold text-[#0e6746] tabular-nums">
                    {formatNumber(runDetail.commits_imported)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#eceef7] bg-white p-3 text-center">
                  <div className="text-[11px] font-semibold text-[#777886] uppercase">Updated</div>
                  <div className="mt-1 text-lg font-bold text-[#4d15c9] tabular-nums">
                    {formatNumber(runDetail.commits_updated)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#eceef7] bg-white p-3 text-center">
                  <div className="text-[11px] font-semibold text-[#777886] uppercase">Unmapped</div>
                  <div className="mt-1 text-lg font-bold text-[#5e5f6a] tabular-nums">
                    {formatNumber(runDetail.commits_unmapped)}
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl border border-[#eceef7] bg-white p-4 text-xs">
                <div>
                  <dt className="font-semibold text-[#777886]">Trigger</dt>
                  <dd className="mt-0.5 capitalize text-[#191c21]">{runDetail.trigger}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#777886]">Attempt</dt>
                  <dd className="mt-0.5 text-[#191c21] tabular-nums">
                    {runDetail.attempt} of {runDetail.max_attempts}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#777886]">Worker</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-[#191c21]">
                    {runDetail.claimed_by ?? "Unclaimed"}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#777886]">Requested</dt>
                  <dd className="mt-0.5 text-[#191c21] tabular-nums">
                    {`${formatTimestampParts(runDetail.requested_at).date} · ${formatTimestampParts(runDetail.requested_at).time}`}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#777886]">Started</dt>
                  <dd className="mt-0.5 text-[#191c21] tabular-nums">
                    {runDetail.started_at
                      ? `${formatTimestampParts(runDetail.started_at).date} · ${formatTimestampParts(runDetail.started_at).time}`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#777886]">Finished</dt>
                  <dd className="mt-0.5 text-[#191c21] tabular-nums">
                    {runDetail.finished_at
                      ? `${formatTimestampParts(runDetail.finished_at).date} · ${formatTimestampParts(runDetail.finished_at).time}`
                      : "—"}
                  </dd>
                </div>
              </dl>

              {runDetail.error_message && (
                <div className="rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 p-3.5 text-xs text-[#93000a]">
                  <div className="font-semibold">Error message</div>
                  <p className="mt-1">{runDetail.error_message}</p>
                </div>
              )}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setInspectedRunId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
