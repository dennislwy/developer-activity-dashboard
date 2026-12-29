import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  MailWarning,
  PauseCircle,
  Pencil,
  PlayCircle,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useFilters } from "@/context/FilterContext";
import { ApiError } from "@/lib/api";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import {
  useAddDeveloperIdentity,
  useUnmappedAuthors,
  useUpdateDeveloper,
} from "@/hooks/useDevelopersAdmin";
import { useAnalyticsBreakdown, useAnalyticsSummary } from "@/hooks/useAnalytics";
import { formatNumber, formatPercent, formatTimestampParts } from "@/lib/utils";
import type { Developer } from "@/types/api";
import { FilterBar } from "@/components/filters/FilterBar";
import { KpiGrid } from "@/components/reports/KpiGrid";
import { ExportCsvButton } from "@/components/reports/ExportCsvButton";
import { DeveloperAvatar } from "@/components/reports/DeveloperAvatar";
import { SortableTableHead, type SortDirection } from "@/components/reports/SortableTableHead";
import {
  CreateDeveloperDialog,
  DeleteDeveloperDialog,
  EditDeveloperDialog,
} from "@/components/reports/DeveloperManagementModals";
import {
  StackedCategoryChart,
  type StackedCategoryRow,
  type StackedSegmentMetrics,
  type StackedSeriesMeta,
} from "@/components/charts/StackedCategoryChart";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

type DeveloperSortColumn =
  | "name"
  | "contributionPercent"
  | "activeProjects"
  | "commits"
  | "added"
  | "removed"
  | "totalLines";

/**
 * Developers overview route with developer cards, project-stacked contribution chart, and comparison table.
 *
 * @returns Developers page wired to `/developers`, `/analytics/summary`, and `/analytics/breakdown`.
 */
export function DevelopersPage() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { buildParams, getEffectiveDeveloperIds } = useFilters();
  const developersQuery = useDevelopers(isAdmin);
  const projectsQuery = useProjects();
  const unmappedAuthorsQuery = useUnmappedAuthors(isAdmin);
  const updateDeveloperMutation = useUpdateDeveloper();
  const addIdentityMutation = useAddDeveloperIdentity();

  const [sortColumn, setSortColumn] = useState<DeveloperSortColumn>("totalLines");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [showInactive, setShowInactive] = useState(false);
  const [unmappedExpanded, setUnmappedExpanded] = useState(false);
  const [assignTargetByEmail, setAssignTargetByEmail] = useState<Record<string, string>>({});
  const [mappingEmail, setMappingEmail] = useState<string | null>(null);
  const [togglingDevId, setTogglingDevId] = useState<string | null>(null);
  const [actionBannerError, setActionBannerError] = useState<string | null>(null);

  const [createModalState, setCreateModalState] = useState<{
    open: boolean;
    initialName?: string;
    initialEmail?: string;
  }>({ open: false });
  const [editingDeveloperId, setEditingDeveloperId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Developer | null>(null);

  const allDevelopers = useMemo(() => developersQuery.data ?? [], [developersQuery.data]);
  const activeDevelopers = useMemo(
    () => allDevelopers.filter((d) => d.is_active),
    [allDevelopers],
  );
  const inactiveCount = allDevelopers.length - activeDevelopers.length;
  const visibleCatalogDevelopers = useMemo(
    () => (isAdmin && showInactive ? allDevelopers : activeDevelopers),
    [isAdmin, showInactive, allDevelopers, activeDevelopers],
  );
  const editingDeveloper = useMemo(
    () => allDevelopers.find((d) => d.id === editingDeveloperId) ?? null,
    [allDevelopers, editingDeveloperId],
  );
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const unmappedAuthors = useMemo(
    () => unmappedAuthorsQuery.data ?? [],
    [unmappedAuthorsQuery.data],
  );

  const filterParams = useMemo(
    () =>
      buildParams({
        allDeveloperIds: activeDevelopers.map((d) => d.id),
        allProjectIds: projects.map((p) => p.id),
      }),
    [buildParams, activeDevelopers, projects],
  );

  const summaryQuery = useAnalyticsSummary(filterParams);
  const breakdownQuery = useAnalyticsBreakdown(filterParams);

  const selectedDeveloperIds = useMemo(
    () => new Set(getEffectiveDeveloperIds(activeDevelopers.map((d) => d.id))),
    [getEffectiveDeveloperIds, activeDevelopers],
  );

  const developerRows = useMemo(() => {
    const summaryById = new Map(
      (summaryQuery.data?.developers ?? []).map((item) => [item.developer_id, item]),
    );

    return visibleCatalogDevelopers
      .filter((dev) => !dev.is_active || selectedDeveloperIds.has(dev.id))
      .map((dev) => {
        const stats = summaryById.get(dev.id);
        return {
          developer: dev,
          added: stats?.added ?? 0,
          removed: stats?.removed ?? 0,
          totalLines: stats?.total_lines ?? 0,
          commits: stats?.commits ?? 0,
          activeProjects: stats?.active_projects ?? 0,
          contributionPercent: stats?.contribution_percent ?? 0,
        };
      })
      .filter((row) => (!row.developer.is_active && isAdmin && showInactive) || row.commits > 0)
      .sort(
        (a, b) =>
          Number(b.developer.is_active) - Number(a.developer.is_active) ||
          b.totalLines - a.totalLines ||
          a.developer.display_name.localeCompare(b.developer.display_name),
      );
  }, [visibleCatalogDevelopers, selectedDeveloperIds, summaryQuery.data, isAdmin, showInactive]);

  const cardDeveloperRows = useMemo(
    () => developerRows.filter((row) => row.commits > 0),
    [developerRows],
  );

  const sortedDeveloperRows = useMemo(() => {
    const directionFactor = sortDirection === "asc" ? 1 : -1;
    return [...developerRows].sort((a, b) => {
      let cmp = 0;
      switch (sortColumn) {
        case "name":
          cmp = a.developer.display_name.localeCompare(b.developer.display_name);
          break;
        case "contributionPercent":
          cmp = a.contributionPercent - b.contributionPercent;
          break;
        case "activeProjects":
          cmp = a.activeProjects - b.activeProjects;
          break;
        case "commits":
          cmp = a.commits - b.commits;
          break;
        case "added":
          cmp = a.added - b.added;
          break;
        case "removed":
          cmp = a.removed - b.removed;
          break;
        case "totalLines":
          cmp = a.totalLines - b.totalLines;
          break;
      }
      if (cmp !== 0) {
        return cmp * directionFactor;
      }
      return a.developer.display_name.localeCompare(b.developer.display_name);
    });
  }, [developerRows, sortColumn, sortDirection]);

  function handleSortColumn(column: DeveloperSortColumn) {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(column);
      setSortDirection(column === "name" ? "asc" : "desc");
    }
  }

  const projectSeries = useMemo<StackedSeriesMeta[]>(
    () =>
      projects.map((proj) => ({
        id: proj.id,
        name: proj.name,
        color: proj.color,
      })),
    [projects],
  );

  const developerStackedRows = useMemo<StackedCategoryRow[]>(() => {
    const devMap = new Map(allDevelopers.map((d) => [d.id, d]));
    const rowsByDev = new Map<string, StackedCategoryRow>();

    for (const item of breakdownQuery.data?.items ?? []) {
      const dev = devMap.get(item.developer_id);
      if (!dev) {
        continue;
      }
      let row = rowsByDev.get(item.developer_id);
      if (!row) {
        row = {
          id: dev.id,
          label: dev.display_name,
          totalLines: 0,
          segments: {},
        };
        rowsByDev.set(item.developer_id, row);
      }
      const existing: StackedSegmentMetrics = row.segments[item.project_id] ?? {
        added: 0,
        removed: 0,
        totalLines: 0,
        commits: 0,
      };
      row.segments[item.project_id] = {
        added: existing.added + item.added,
        removed: existing.removed + item.removed,
        totalLines: existing.totalLines + item.total_lines,
        commits: existing.commits + item.commits,
      };
      row.totalLines += item.total_lines;
    }

    return Array.from(rowsByDev.values()).sort((a, b) => b.totalLines - a.totalLines);
  }, [breakdownQuery.data, allDevelopers]);

  async function handleToggleActive(developer: Developer) {
    setActionBannerError(null);
    setTogglingDevId(developer.id);
    try {
      await updateDeveloperMutation.mutateAsync({
        id: developer.id,
        payload: { is_active: !developer.is_active },
      });
    } catch (err) {
      setActionBannerError(
        err instanceof ApiError ? err.message : "Could not update developer status.",
      );
    } finally {
      setTogglingDevId(null);
    }
  }

  async function handleAssignUnmapped(email: string) {
    const targetDeveloperId = assignTargetByEmail[email] || activeDevelopers[0]?.id;
    if (!targetDeveloperId) {
      setActionBannerError("Create a developer first before assigning an unmapped author.");
      return;
    }
    setActionBannerError(null);
    setMappingEmail(email);
    try {
      await addIdentityMutation.mutateAsync({
        developerId: targetDeveloperId,
        payload: { email },
      });
    } catch (err) {
      setActionBannerError(
        err instanceof ApiError ? err.message : "Could not map author email to developer.",
      );
    } finally {
      setMappingEmail(null);
    }
  }

  const loadError = developersQuery.error ?? summaryQuery.error ?? breakdownQuery.error;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Developers</h1>
          <p className="mt-1 text-sm text-[#5e5f6a]">
            Compare individual engineering output, project focus, and contribution share.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportCsvButton
            endpoint="/analytics/summary/export.csv"
            label="Export summary CSV"
            params={{
              from: filterParams.from,
              to: filterParams.to,
              developer_ids: filterParams.developer_ids,
              project_ids: filterParams.project_ids,
              max_commit_lines: filterParams.max_commit_lines,
              group_by: "developer",
            }}
            fallbackFilename={`developers-summary-${filterParams.from}-to-${filterParams.to}.csv`}
          />
          {isAdmin && (
            <>
              {inactiveCount > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowInactive((prev) => !prev)}
                  className="h-9 gap-1.5 px-3 text-xs font-semibold"
                >
                  {showInactive ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {showInactive ? "Hide inactive" : `Show inactive (${inactiveCount})`}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={() => setCreateModalState({ open: true })}
                className="h-9 gap-1.5 px-3.5 text-xs font-semibold"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Add developer
              </Button>
            </>
          )}
        </div>
      </div>

      <FilterBar
        developers={activeDevelopers}
        projects={projects}
        dataAsOf={summaryQuery.data?.data_as_of}
      />

      {loadError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Failed to load developer metrics: {loadError.message}</span>
        </div>
      )}

      {actionBannerError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionBannerError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBannerError(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {isAdmin && unmappedAuthors.length > 0 && (
        <section
          aria-label="Unmapped Git authors"
          className="surface-card overflow-hidden border-[#f0d8a8]"
        >
          <div
            className={
              unmappedExpanded
                ? "flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] bg-[#fffaf0] px-5 py-3.5"
                : "flex flex-wrap items-center justify-between gap-3 bg-[#fffaf0] px-5 py-3.5"
            }
          >
            <button
              type="button"
              onClick={() => setUnmappedExpanded((prev) => !prev)}
              aria-expanded={unmappedExpanded}
              className="flex items-center gap-2.5 text-left"
            >
              {unmappedExpanded ? (
                <ChevronDown className="h-4 w-4 text-[#8c5200]" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[#8c5200]" aria-hidden="true" />
              )}
              <MailWarning className="h-4 w-4 shrink-0 text-[#b86b00]" aria-hidden="true" />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[#191c21]">Unmapped Git authors</h2>
                  <span className="rounded-full bg-[#ffebc2] px-2 py-0.5 text-[11px] font-bold text-[#8c5200] tabular-nums">
                    {unmappedAuthors.length}
                  </span>
                </div>
                <p className="text-xs text-[#5e5f6a]">
                  Map these Git author emails to an existing developer or create a new profile to
                  include their commits in analytics.
                </p>
              </div>
            </button>
          </div>

          {unmappedExpanded && (
            <div className="divide-y divide-[#f0f1f8]">
              {unmappedAuthors.map((author) => {
                const selectedDevId =
                  assignTargetByEmail[author.author_email] ?? activeDevelopers[0]?.id ?? "";
                const isMapping = mappingEmail === author.author_email;
                const lastTs = formatTimestampParts(author.last_committed_at);

                return (
                  <div
                    key={author.author_email}
                    className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#191c21]">{author.author_name}</span>
                        <span className="truncate font-mono text-xs text-[#5e5f6a]">
                          {author.author_email}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#777886] tabular-nums">
                        {formatNumber(author.commit_count)}{" "}
                        {author.commit_count === 1 ? "commit" : "commits"} · Last commit{" "}
                        {lastTs.date}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {activeDevelopers.length > 0 && (
                        <>
                          <Select
                            aria-label={`Assign ${author.author_email} to developer`}
                            value={selectedDevId}
                            onChange={(e) =>
                              setAssignTargetByEmail((prev) => ({
                                ...prev,
                                [author.author_email]: e.target.value,
                              }))
                            }
                            className="h-8 pr-8 pl-2.5"
                            chevronClassName="right-2.5 h-3.5 w-3.5"
                          >
                            {activeDevelopers.map((dev) => (
                              <option key={dev.id} value={dev.id}>
                                {dev.display_name}
                              </option>
                            ))}
                          </Select>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isMapping}
                            onClick={() => void handleAssignUnmapped(author.author_email)}
                            className="h-8 gap-1 px-2.5 text-xs"
                          >
                            {isMapping && (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            )}
                            Map
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setCreateModalState({
                            open: true,
                            initialName: author.author_name,
                            initialEmail: author.author_email,
                          })
                        }
                        className="h-8 gap-1 px-2.5 text-xs text-[#4d15c9] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                      >
                        <UserPlus className="h-3 w-3" aria-hidden="true" />
                        Create
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <KpiGrid
        totals={summaryQuery.data?.totals}
        comparison={summaryQuery.data?.comparison}
        isLoading={summaryQuery.isLoading}
      />

      <section aria-label="Developer summary cards">
        {developersQuery.isLoading || summaryQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <div key={idx} className="surface-card p-5">
                <Skeleton className="h-10 w-44" />
                <Skeleton className="mt-5 h-12 w-full rounded-lg" />
              </div>
            ))}
          </div>
        ) : cardDeveloperRows.length === 0 ? (
          <div className="surface-card px-6 py-14 text-center text-sm text-[#5e5f6a]">
            {developerRows.length === 0
              ? "No developers match the current filter selection."
              : "No developers have commits in the selected date range."}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {cardDeveloperRows.map((row) => {
              const pct = formatPercent(row.contributionPercent);
              const isToggling = togglingDevId === row.developer.id;
              return (
                <article
                  key={row.developer.id}
                  className="surface-card group flex flex-col justify-between transition-all hover:border-[#b9b2e6] hover:shadow-[0_8px_24px_rgba(77,21,201,0.08)]"
                >
                  <Link
                    to={`/developers/${row.developer.id}`}
                    className="flex flex-1 flex-col justify-between p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <DeveloperAvatar
                          name={row.developer.display_name}
                          initials={row.developer.initials}
                          color={row.developer.color}
                          avatarUrl={row.developer.avatar_url}
                          className="h-10 w-10 text-sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="truncate text-[15px] font-bold text-[#191c21] group-hover:text-[#4d15c9]">
                              {row.developer.display_name}
                            </h2>
                            {!row.developer.is_active && (
                              <span className="shrink-0 rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a]">
                                Inactive
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-[#777886]">{row.developer.role}</p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <span className="rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-xs font-bold text-[#4d15c9] tabular-nums">
                          {pct}%
                        </span>
                        <ChevronRight
                          className="h-4 w-4 text-[#777886] transition-transform group-hover:translate-x-0.5 group-hover:text-[#4d15c9]"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div className="mt-4 border-t border-[#f0f1f8] pt-3.5">
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <div>
                          <span className="text-xl font-bold text-[#191c21]">
                            {formatNumber(row.totalLines)}
                          </span>
                          <span className="ml-1.5 text-xs text-[#777886]">lines</span>
                        </div>
                        <div className="space-x-2 text-xs font-semibold">
                          <span className="text-[#0e6746]">+{formatNumber(row.added)}</span>
                          <span className="text-[#93000a]">−{formatNumber(row.removed)}</span>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px] text-[#5e5f6a]">
                        <span>
                          {formatNumber(row.commits)} {row.commits === 1 ? "commit" : "commits"}
                        </span>
                        <span>
                          {row.activeProjects} active{" "}
                          {row.activeProjects === 1 ? "project" : "projects"}
                        </span>
                      </div>
                    </div>
                  </Link>

                  {isAdmin && (
                    <div className="flex items-center justify-end gap-1 rounded-b-2xl border-t border-[#f0f1f8] bg-[#fafafe] px-4 py-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${row.developer.display_name}`}
                        onClick={() => setEditingDeveloperId(row.developer.id)}
                        className="h-7 gap-1 px-2 text-xs text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isToggling}
                        aria-label={`${row.developer.is_active ? "Pause" : "Activate"} ${row.developer.display_name}`}
                        onClick={() => void handleToggleActive(row.developer)}
                        className="h-7 gap-1 px-2 text-xs text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                      >
                        {isToggling ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : row.developer.is_active ? (
                          <PauseCircle className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <PlayCircle className="h-3 w-3" aria-hidden="true" />
                        )}
                        {row.developer.is_active ? "Pause" : "Activate"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete ${row.developer.display_name}`}
                        onClick={() => setPendingDelete(row.developer)}
                        className="h-7 px-2 text-xs text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <StackedCategoryChart
        title="Developer contributions"
        subtitle="Total lines changed per developer, stacked by repository"
        rows={developerStackedRows}
        series={projectSeries}
        isLoading={breakdownQuery.isLoading}
        onCategoryClick={(developerId) => navigate(`/developers/${developerId}`)}
      />

      <section className="surface-card overflow-hidden">
        <div className="border-b border-[#eceef7] px-5 py-4">
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
            Developer comparison
          </h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">
            Click any developer row to inspect project distribution and commit history
          </p>
        </div>

        {developerRows.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#5e5f6a]">
            No developers with commits in the selected date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                  <SortableTableHead
                    column="name"
                    label="Developer"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    align="left"
                    className="py-3 pr-3 pl-5"
                  />
                  <SortableTableHead
                    column="contributionPercent"
                    label="Contribution"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="activeProjects"
                    label="Projects"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="commits"
                    label="Commits"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="added"
                    label="Added"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="removed"
                    label="Removed"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="totalLines"
                    label="Total lines"
                    activeColumn={sortColumn}
                    direction={sortDirection}
                    onSort={handleSortColumn}
                    className={isAdmin ? "px-3 py-3" : "py-3 pr-5 pl-3"}
                  />
                  {isAdmin && <th className="py-3 pr-5 pl-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f1f8]">
                {sortedDeveloperRows.map((row) => {
                  const pct = formatPercent(row.contributionPercent);
                  const isToggling = togglingDevId === row.developer.id;
                  return (
                    <tr
                      key={row.developer.id}
                      onClick={() => navigate(`/developers/${row.developer.id}`)}
                      className="cursor-pointer transition-colors hover:bg-[#f8f8fd]"
                    >
                      <td className="py-3.5 pr-3 pl-5">
                        <div className="flex items-center gap-2.5">
                          <DeveloperAvatar
                            name={row.developer.display_name}
                            initials={row.developer.initials}
                            color={row.developer.color}
                            avatarUrl={row.developer.avatar_url}
                            className="h-7 w-7 text-[11px]"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 font-semibold text-[#191c21]">
                              <span>{row.developer.display_name}</span>
                              {!row.developer.is_active && (
                                <span className="rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a]">
                                  Inactive
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#777886]">{row.developer.role}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-right font-bold text-[#4d15c9] tabular-nums">
                        {pct}%
                      </td>
                      <td className="px-3 py-3.5 text-right text-[#191c21] tabular-nums">
                        {formatNumber(row.activeProjects)}
                      </td>
                      <td className="px-3 py-3.5 text-right text-[#191c21] tabular-nums">
                        {formatNumber(row.commits)}
                      </td>
                      <td className="px-3 py-3.5 text-right font-semibold text-[#0e6746] tabular-nums">
                        +{formatNumber(row.added)}
                      </td>
                      <td className="px-3 py-3.5 text-right font-semibold text-[#93000a] tabular-nums">
                        −{formatNumber(row.removed)}
                      </td>
                      <td
                        className={
                          isAdmin
                            ? "px-3 py-3.5 text-right font-bold text-[#191c21] tabular-nums"
                            : "py-3.5 pr-5 pl-3 text-right font-bold text-[#191c21] tabular-nums"
                        }
                      >
                        {formatNumber(row.totalLines)}
                      </td>
                      {isAdmin && (
                        <td
                          className="py-3.5 pr-5 pl-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Manage ${row.developer.display_name}`}
                              onClick={() => setEditingDeveloperId(row.developer.id)}
                              className="h-7 px-2 text-xs text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isToggling}
                              aria-label={`${row.developer.is_active ? "Deactivate" : "Reactivate"} ${row.developer.display_name}`}
                              onClick={() => void handleToggleActive(row.developer)}
                              className="h-7 px-2 text-xs text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                            >
                              {isToggling ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : row.developer.is_active ? (
                                <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Remove ${row.developer.display_name}`}
                              onClick={() => setPendingDelete(row.developer)}
                              className="h-7 px-2 text-xs text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isAdmin && (
        <>
          <CreateDeveloperDialog
            open={createModalState.open}
            initialName={createModalState.initialName}
            initialEmail={createModalState.initialEmail}
            onClose={() => setCreateModalState({ open: false })}
          />
          <EditDeveloperDialog
            developer={editingDeveloper}
            onClose={() => setEditingDeveloperId(null)}
          />
          <DeleteDeveloperDialog
            developer={pendingDelete}
            onClose={() => setPendingDelete(null)}
          />
        </>
      )}
    </div>
  );
}
