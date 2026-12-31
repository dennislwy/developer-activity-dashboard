import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Info,
  RefreshCw,
  ScrollText,
  Search,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useSystemLogs } from "@/hooks/useSystemLogs";
import type { DateRange } from "@/lib/dates";
import { cn, formatNumber, formatTimestampParts, getBrowserTimeZone } from "@/lib/utils";
import type {
  SystemLogCategory,
  SystemLogItem,
  SystemLogLevel,
  SystemLogSource,
} from "@/types/api";
import { DateRangePicker } from "@/components/filters/DateRangePicker";
import { ExportCsvButton } from "@/components/reports/ExportCsvButton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

type LevelFilter = "ALL" | SystemLogLevel;

const CATEGORY_LABELS: Record<SystemLogCategory, string> = {
  auth: "Auth",
  users: "Users",
  sync: "Sync",
  integrations: "Integrations",
  system: "System",
};

const SOURCE_LABELS: Record<SystemLogSource, string> = {
  api: "API",
  worker: "Worker",
};

function renderLevelBadge(level: SystemLogLevel) {
  if (level === "ERROR") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#ffdad6] px-2.5 py-0.5 text-[11px] font-semibold text-[#93000a]">
        <AlertCircle className="h-3 w-3" aria-hidden="true" />
        ERROR
      </span>
    );
  }
  if (level === "WARNING") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4e5] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a5700]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        WARNING
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#4d15c9]">
      <Info className="h-3 w-3" aria-hidden="true" />
      INFO
    </span>
  );
}

/**
 * Admin-only system log viewer with search, severity/category/source/date filters,
 * server-side pagination, and structured detail inspection.
 *
 * @returns System logs page wired to `GET /api/v1/system/logs`.
 */
export function SystemLogsPage() {
  const { isAdmin } = useAuth();
  const browserTz = getBrowserTimeZone();

  const [levelFilter, setLevelFilter] = useState<LevelFilter>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<"" | SystemLogCategory>("");
  const [sourceFilter, setSourceFilter] = useState<"" | SystemLogSource>("");
  const [dateRange, setDateRange] = useState<DateRange | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedLog, setSelectedLog] = useState<SystemLogItem | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [levelFilter, categoryFilter, sourceFilter, dateRange?.from, dateRange?.to, debouncedQuery, pageSize]);

  const logsQuery = useSystemLogs(
    {
      q: debouncedQuery || undefined,
      level: levelFilter === "ALL" ? undefined : levelFilter,
      category: categoryFilter || undefined,
      source: sourceFilter || undefined,
      from: dateRange?.from,
      to: dateRange?.to,
      tz: dateRange ? browserTz : undefined,
      page,
      page_size: pageSize,
    },
    isAdmin,
  );

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const data = logsQuery.data;
  const items = data?.items ?? [];
  const counts = data?.counts ?? { total: 0, info: 0, warning: 0, error: 0 };
  const total = data?.total ?? 0;
  const totalPages = data?.total_pages ?? 1;
  const startIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(total, page * pageSize);

  const hasActiveFilters = Boolean(
    levelFilter !== "ALL" || categoryFilter || sourceFilter || dateRange || searchInput.trim(),
  );

  function clearAllFilters() {
    setLevelFilter("ALL");
    setCategoryFilter("");
    setSourceFilter("");
    setDateRange(null);
    setSearchInput("");
    setDebouncedQuery("");
    setPage(1);
  }

  const summaryCards: Array<{
    key: LevelFilter;
    label: string;
    value: number;
    caption: string;
    accentClass: string;
    iconBgClass: string;
    Icon: typeof ScrollText;
  }> = [
    {
      key: "ALL",
      label: "Total events",
      value: counts.total,
      caption: "Matching active filters",
      accentClass: "text-[#191c21]",
      iconBgClass: "bg-[#f2f3ff] text-[#4d15c9]",
      Icon: ScrollText,
    },
    {
      key: "ERROR",
      label: "Errors",
      value: counts.error,
      caption: "Failed syncs & server errors",
      accentClass: "text-[#93000a]",
      iconBgClass: "bg-[#ffdad6] text-[#93000a]",
      Icon: AlertCircle,
    },
    {
      key: "WARNING",
      label: "Warnings",
      value: counts.warning,
      caption: "Failed logins, resets & deletes",
      accentClass: "text-[#9a5700]",
      iconBgClass: "bg-[#fff4e5] text-[#9a5700]",
      Icon: AlertTriangle,
    },
    {
      key: "INFO",
      label: "Info",
      value: counts.info,
      caption: "Logins, actions & triggers",
      accentClass: "text-[#4d15c9]",
      iconBgClass: "bg-[#f2f3ff] text-[#4d15c9]",
      Icon: Info,
    },
  ];

  const levelTabs: Array<{ key: LevelFilter; label: string; count: number }> = [
    { key: "ALL", label: "All", count: counts.total },
    { key: "ERROR", label: "Errors", count: counts.error },
    { key: "WARNING", label: "Warnings", count: counts.warning },
    { key: "INFO", label: "Info", count: counts.info },
  ];

  const selectedTimestamp = selectedLog ? formatTimestampParts(selectedLog.created_at) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">System logs</h1>
          <p className="mt-1 text-sm text-[#5e5f6a]">
            Inspect authentication activity, administrative actions, sync worker warnings, and server
            errors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportCsvButton
            endpoint="/system/logs/export.csv"
            label="Export CSV"
            params={{
              q: debouncedQuery || undefined,
              level: levelFilter === "ALL" ? undefined : levelFilter,
              category: categoryFilter || undefined,
              source: sourceFilter || undefined,
              from: dateRange?.from,
              to: dateRange?.to,
              tz: browserTz,
            }}
            fallbackFilename="system-logs.csv"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => void logsQuery.refetch()}
            disabled={logsQuery.isFetching}
            className="h-9 gap-1.5 text-xs font-semibold"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", logsQuery.isFetching && "animate-spin")}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map(({ key, label, value, caption, accentClass, iconBgClass, Icon }) => {
          const isSelected = levelFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setLevelFilter(key)}
              aria-pressed={isSelected}
              className={cn(
                "surface-card flex flex-col justify-between p-4 text-left transition-colors hover:border-[#d9d2f7]",
                isSelected && "border-[#4d15c9] ring-1 ring-[#4d15c9]/20",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                  {label}
                </span>
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                    iconBgClass,
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className={cn("mt-2 text-2xl font-bold tabular-nums", accentClass)}>
                {formatNumber(value)}
              </div>
              <p className="mt-1 text-xs text-[#5e5f6a]">{caption}</p>
            </button>
          );
        })}
      </div>

      <section className="surface-card overflow-hidden">
        <div className="space-y-4 border-b border-[#eceef7] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Filter logs by severity" className="flex flex-wrap gap-1.5">
              {levelTabs.map((tab) => {
                const active = levelFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setLevelFilter(tab.key)}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                      active
                        ? "bg-[#dfe0ff] text-[#4d15c9]"
                        : "bg-[#f8f8fd] text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#191c21]",
                    )}
                  >
                    {tab.label} ({formatNumber(tab.count)})
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <Button type="button" variant="secondary" size="sm" onClick={clearAllFilters}>
                Clear filters
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(220px,1.4fr)_160px_140px_auto]">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search message, event, actor, or path..."
                aria-label="Search system logs"
                className="h-9 pr-8 pl-9 text-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#191c21]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <Select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as "" | SystemLogCategory)}
            >
              <option value="">All categories</option>
              <option value="auth">Auth</option>
              <option value="users">Users</option>
              <option value="sync">Sync</option>
              <option value="integrations">Integrations</option>
              <option value="system">System</option>
            </Select>

            <Select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as "" | SystemLogSource)}
            >
              <option value="">All sources</option>
              <option value="api">API</option>
              <option value="worker">Worker</option>
            </Select>

            <DateRangePicker
              from={dateRange?.from}
              to={dateRange?.to}
              onChange={(range) => setDateRange(range)}
              onClear={() => setDateRange(null)}
              placeholder="All dates"
              ariaLabel="Filter logs by date range"
            />
          </div>
        </div>

        {logsQuery.isError && (
          <div
            role="alert"
            className="m-4 flex items-center gap-2 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {logsQuery.error instanceof Error
                ? logsQuery.error.message
                : "Could not load system logs."}
            </span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">Category / Source</th>
                <th className="px-4 py-3">Event &amp; Message</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f1f8]">
              {logsQuery.isLoading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-16 rounded-full" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-24" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-64" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-4 py-3 text-right"><Skeleton className="ml-auto h-7 w-16" /></td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <ScrollText className="mx-auto h-8 w-8 text-[#777886]/60" aria-hidden="true" />
                    <p className="mt-2 text-sm font-medium text-[#191c21]">No system logs found</p>
                    <p className="mt-1 text-xs text-[#5e5f6a]">
                      {hasActiveFilters
                        ? "Try adjusting your search or filter criteria."
                        : "Events will appear here as users sign in and jobs execute."}
                    </p>
                  </td>
                </tr>
              ) : (
                items.map((entry) => {
                  const ts = formatTimestampParts(entry.created_at);
                  return (
                    <tr key={entry.id} className="transition-colors hover:bg-[#f8f8fd]">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-[#5e5f6a] tabular-nums">
                        <div className="font-medium text-[#191c21]">{ts.date}</div>
                        <div className="text-[11px] text-[#777886]">{ts.time}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{renderLevelBadge(entry.level)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <div className="font-medium text-[#191c21]">
                          {CATEGORY_LABELS[entry.category] ?? entry.category}
                        </div>
                        <div className="text-[11px] text-[#777886]">
                          {SOURCE_LABELS[entry.source] ?? entry.source}
                        </div>
                      </td>
                      <td className="max-w-[380px] px-4 py-3">
                        <div className="truncate font-mono text-[11px] text-[#777886]">
                          {entry.event}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-xs text-[#191c21]">
                          {entry.message}
                        </div>
                      </td>
                      <td className="max-w-[200px] px-4 py-3 text-xs">
                        <div className="truncate text-[#191c21]">{entry.actor_label ?? "System"}</div>
                        {entry.ip_address && (
                          <div className="font-mono text-[11px] text-[#777886]">
                            {entry.ip_address}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setSelectedLog(entry)}
                        >
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eceef7] px-4 py-3 text-xs text-[#5e5f6a] sm:px-5">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Showing <span className="font-semibold text-[#191c21]">{startIndex}</span>–
              <span className="font-semibold text-[#191c21]">{endIndex}</span> of{" "}
              <span className="font-semibold text-[#191c21]">{formatNumber(total)}</span> events
            </span>
            <Select
              aria-label="Rows per page"
              value={String(pageSize)}
              onChange={(e) => setPageSize(Number(e.target.value))}
              containerClassName="w-[110px]"
            >
              <option value="25">25 / page</option>
              <option value="50">50 / page</option>
              <option value="100">100 / page</option>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              disabled={page <= 1 || logsQuery.isFetching}
              className="gap-1"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </Button>
            <span className="min-w-[84px] text-center tabular-nums">
              Page <span className="font-semibold text-[#191c21]">{page}</span> of{" "}
              <span className="font-semibold text-[#191c21]">{totalPages}</span>
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
              disabled={page >= totalPages || logsQuery.isFetching}
              className="gap-1"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>

      <Dialog open={selectedLog !== null} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedLog && renderLevelBadge(selectedLog.level)}
              <span className="truncate font-mono text-sm">{selectedLog?.event}</span>
            </DialogTitle>
            <DialogDescription>
              {selectedTimestamp
                ? `${selectedTimestamp.date} at ${selectedTimestamp.time}`
                : "Structured event details"}
            </DialogDescription>
          </DialogHeader>

          {selectedLog && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#eceef7] bg-[#f8f8fd] p-3 text-xs leading-relaxed text-[#191c21]">
                {selectedLog.message}
              </div>

              <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-xs">
                <dt className="font-medium text-[#5e5f6a]">Category</dt>
                <dd className="text-[#191c21]">
                  {CATEGORY_LABELS[selectedLog.category] ?? selectedLog.category}
                </dd>
                <dt className="font-medium text-[#5e5f6a]">Source</dt>
                <dd className="text-[#191c21]">
                  {SOURCE_LABELS[selectedLog.source] ?? selectedLog.source}
                </dd>
                <dt className="font-medium text-[#5e5f6a]">Actor</dt>
                <dd className="text-[#191c21]">{selectedLog.actor_label ?? "System"}</dd>
                <dt className="font-medium text-[#5e5f6a]">IP address</dt>
                <dd className="font-mono text-[#191c21]">{selectedLog.ip_address ?? "—"}</dd>
                <dt className="font-medium text-[#5e5f6a]">HTTP request</dt>
                <dd className="font-mono text-[#191c21]">
                  {selectedLog.request_method || selectedLog.request_path
                    ? `${selectedLog.request_method ?? ""} ${selectedLog.request_path ?? ""}${selectedLog.status_code ? ` (${selectedLog.status_code})` : ""}`
                    : "—"}
                </dd>
              </dl>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                  Metadata
                </div>
                <pre className="max-h-60 overflow-auto rounded-xl border border-[#eceef7] bg-[#f8f8fd] p-3 font-mono text-[11px] text-[#191c21]">
                  {Object.keys(selectedLog.details).length > 0
                    ? JSON.stringify(selectedLog.details, null, 2)
                    : "{}"}
                </pre>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setSelectedLog(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
