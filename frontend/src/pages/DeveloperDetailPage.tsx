import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Mail, Pencil, Search, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useFilters } from "@/context/FilterContext";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import {
  useAnalyticsCommitInsights,
  useAnalyticsDaily,
  useAnalyticsFiles,
  useAnalyticsSummary,
  useAnalyticsTimeDistribution,
} from "@/hooks/useAnalytics";
import { useCommits, type CommitSortColumn } from "@/hooks/useCommits";
import { isDateRangeAtLeastDays, shiftIsoDate } from "@/lib/dates";
import type { CommitListItem } from "@/types/api";
import { FilterBar } from "@/components/filters/FilterBar";
import { KpiGrid } from "@/components/reports/KpiGrid";
import { DeveloperAvatar } from "@/components/reports/DeveloperAvatar";
import { ActivityMatrixChart } from "@/components/charts/ActivityMatrixChart";
import { DailyActivityChart } from "@/components/charts/DailyActivityChart";
import { BucketedActivityChart } from "@/components/charts/BucketedActivityChart";
import {
  mapHourBuckets,
  mapWeekdayBuckets,
  mapWeeklyBuckets,
} from "@/components/charts/timeBuckets";
import {
  ContributionList,
  type ContributionListItem,
} from "@/components/reports/ContributionList";
import { CommitTable } from "@/components/reports/CommitTable";
import { CommitDetailModal } from "@/components/reports/CommitDetailModal";
import { EditDeveloperDialog } from "@/components/reports/DeveloperManagementModals";
import { ExportCsvButton } from "@/components/reports/ExportCsvButton";
import { LanguageBreakdownCard } from "@/components/reports/LanguageBreakdownCard";
import { CommitInsightsCard } from "@/components/reports/CommitInsightsCard";
import type { SortDirection } from "@/components/reports/SortableTableHead";
import type { StackedSeriesMeta } from "@/components/charts/StackedCategoryChart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Developer detail route locked to one engineer with daily project chart, project distribution, and commits.
 *
 * @returns Developer detail layout or not-found fallback.
 */
export function DeveloperDetailPage() {
  const navigate = useNavigate();
  const { developerId } = useParams<{ developerId: string }>();
  const { isAdmin } = useAuth();
  const { buildParams, setDateRange } = useFilters();
  const developersQuery = useDevelopers(true);
  const projectsQuery = useProjects();

  const developers = useMemo(() => developersQuery.data ?? [], [developersQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const developer = useMemo(
    () => developers.find((item) => item.id === developerId) ?? null,
    [developers, developerId],
  );

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<CommitSortColumn>("committed_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectedCommit, setSelectedCommit] = useState<CommitListItem | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filterParams = useMemo(
    () =>
      buildParams({
        allDeveloperIds: developers.map((d) => d.id),
        allProjectIds: projects.map((p) => p.id),
        fixedDeveloperId: developerId,
      }),
    [buildParams, developers, projects, developerId],
  );

  useEffect(() => {
    setPage(1);
  }, [
    filterParams.from,
    filterParams.to,
    filterParams.project_ids,
    filterParams.max_commit_lines,
    developerId,
    debouncedQuery,
    sortBy,
    sortDir,
  ]);

  function handleSortChange(column: CommitSortColumn) {
    if (sortBy === column) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir(
        column === "commit" || column === "project" || column === "developer" ? "asc" : "desc",
      );
    }
  }

  const [matrixAnchorEnd, setMatrixAnchorEnd] = useState(filterParams.to);
  const lastClickedDayRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      lastClickedDayRef.current &&
      filterParams.from === lastClickedDayRef.current &&
      filterParams.to === lastClickedDayRef.current
    ) {
      return;
    }
    lastClickedDayRef.current = null;
    setMatrixAnchorEnd(filterParams.to);
  }, [filterParams.from, filterParams.to]);

  const matrixParams = useMemo(
    () => ({
      ...filterParams,
      from: shiftIsoDate(matrixAnchorEnd, -364),
      to: matrixAnchorEnd,
    }),
    [filterParams, matrixAnchorEnd],
  );

  function handleSelectMatrixDay(isoDate: string) {
    lastClickedDayRef.current = isoDate;
    setDateRange({ from: isoDate, to: isoDate });
  }

  const summaryQuery = useAnalyticsSummary(filterParams, Boolean(developerId));
  const dailyQuery = useAnalyticsDaily(filterParams, "project", Boolean(developerId));
  const matrixQuery = useAnalyticsDaily(matrixParams, "developer", Boolean(developerId));
  const timeDistQuery = useAnalyticsTimeDistribution(filterParams, "project", Boolean(developerId));
  const filesQuery = useAnalyticsFiles(filterParams, 15, Boolean(developerId));
  const commitInsightsQuery = useAnalyticsCommitInsights(filterParams, Boolean(developerId));
  const commitsQuery = useCommits(
    {
      ...filterParams,
      q: debouncedQuery || undefined,
      page,
      page_size: 12,
      sort_by: sortBy,
      sort_dir: sortDir,
    },
    Boolean(developerId),
  );

  const projectsById = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  );
  const developersById = useMemo(
    () => Object.fromEntries(developers.map((d) => [d.id, d])),
    [developers],
  );

  const projectSeries = useMemo<StackedSeriesMeta[]>(
    () =>
      projects.map((proj) => ({
        id: proj.id,
        name: proj.name,
        color: proj.color,
      })),
    [projects],
  );

  const showWeekly = useMemo(
    () => isDateRangeAtLeastDays(filterParams.from, filterParams.to, 14),
    [filterParams.from, filterParams.to],
  );
  const weeklyBuckets = useMemo(
    () => (showWeekly ? mapWeeklyBuckets(dailyQuery.data?.days ?? []) : []),
    [showWeekly, dailyQuery.data?.days],
  );
  const weekdayBuckets = useMemo(
    () => mapWeekdayBuckets(timeDistQuery.data?.weekdays ?? []),
    [timeDistQuery.data?.weekdays],
  );
  const hourBuckets = useMemo(
    () => mapHourBuckets(timeDistQuery.data?.hours ?? []),
    [timeDistQuery.data?.hours],
  );

  const projectDistribution = useMemo<ContributionListItem[]>(() => {
    const totalLines = summaryQuery.data?.totals.total_lines ?? 0;
    const deltaByProj = new Map(
      (summaryQuery.data?.comparison?.projects ?? []).map((item) => [item.id, item]),
    );
    return (summaryQuery.data?.projects ?? [])
      .map((entry) => {
        const proj = projectsById[entry.project_id];
        if (!proj || entry.commits <= 0) {
          return null;
        }
        const delta = deltaByProj.get(proj.id);
        return {
          id: proj.id,
          name: proj.name,
          subtitle: proj.repository_path,
          color: proj.color,
          added: entry.added,
          removed: entry.removed,
          totalLines: entry.total_lines,
          commits: entry.commits,
          sharePercent: totalLines > 0 ? (entry.total_lines / totalLines) * 100 : 0,
          deltaDiff: delta?.total_lines_diff,
          deltaPercent: delta?.total_lines_delta_percent,
          previousTotalLines: delta?.previous_total_lines,
          to: `/projects/${proj.id}`,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.totalLines - a.totalLines);
  }, [summaryQuery.data, projectsById]);

  if (!developersQuery.isLoading && !developer) {
    return (
      <div className="surface-card space-y-3 p-8 text-center">
        <h1 className="text-xl font-bold text-[#191c21]">Developer not found</h1>
        <p className="text-sm text-[#5e5f6a]">
          The requested developer profile does not exist in this workspace.
        </p>
        <Link
          to="/developers"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4d15c9] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Developers
        </Link>
      </div>
    );
  }

  const activeProjects = summaryQuery.data?.totals.active_projects ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/developers"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4d15c9] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All developers
          </Link>

          <div className="flex items-center gap-3">
            {developer && (
              <DeveloperAvatar
                name={developer.display_name}
                initials={developer.initials}
                color={developer.color}
                avatarUrl={developer.avatar_url}
                className="h-11 w-11 text-sm"
              />
            )}
            <div>
              <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">
                {developer?.display_name ?? "Loading developer…"}
              </h1>
              {developer && (
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#5e5f6a]">
                  <span className="font-medium">{developer.role}</span>
                  {developer.identities.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#777886]">
                        <Mail className="h-3 w-3" aria-hidden="true" />
                        {developer.identities.map((id) => id.email_normalized).join(", ")}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && developer && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditOpen(true)}
              className="h-9 gap-1.5 px-3 text-xs font-semibold"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit developer
            </Button>
          )}
          <ExportCsvButton
            params={{
              from: filterParams.from,
              to: filterParams.to,
              developer_ids: filterParams.developer_ids,
              project_ids: filterParams.project_ids,
              max_commit_lines: filterParams.max_commit_lines,
              q: debouncedQuery || undefined,
              sort_by: sortBy,
              sort_dir: sortDir,
            }}
            fallbackFilename={`${developer?.display_name ?? "developer"}-commits.csv`}
          />
        </div>
      </div>

      <FilterBar
        developers={developers.filter((d) => d.is_active)}
        projects={projects}
        lockedDeveloperName={developer?.display_name ?? "Selected developer"}
        dataAsOf={summaryQuery.data?.data_as_of}
      />

      <ActivityMatrixChart
        windowFrom={matrixParams.from}
        windowTo={matrixParams.to}
        days={matrixQuery.data?.days ?? []}
        selectedFrom={filterParams.from}
        selectedTo={filterParams.to}
        isLoading={matrixQuery.isLoading}
        onSelectDay={handleSelectMatrixDay}
      />

      <KpiGrid
        totals={summaryQuery.data?.totals}
        comparison={summaryQuery.data?.comparison}
        isLoading={summaryQuery.isLoading}
        commitsCaption={`Across ${activeProjects} active ${activeProjects === 1 ? "project" : "projects"}`}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] xl:items-start">
        <DailyActivityChart
          title="Code activity (Daily)"
          subtitle="Lines changed by this developer each day, stacked by repository"
          from={filterParams.from}
          to={filterParams.to}
          days={dailyQuery.data?.days ?? []}
          series={projectSeries}
          isLoading={dailyQuery.isLoading}
        />

        <ContributionList
          title="Project distribution"
          subtitle="Share of this developer's code volume across repositories"
          items={projectDistribution}
          isLoading={summaryQuery.isLoading}
          searchable
          searchPlaceholder="Search repositories…"
          pageSize={4}
          itemLabel={{ singular: "repo", plural: "repos" }}
        />
      </div>

      {showWeekly && (
        <BucketedActivityChart
          title="Code activity (Weekly)"
          subtitle="Lines changed by this developer each week, stacked by repository"
          buckets={weeklyBuckets}
          series={projectSeries}
          isLoading={dailyQuery.isLoading}
          emptyMessage="No weekly activity recorded for the selected filters."
          emptyBucketMessage="No commits recorded in this week."
          compactBarLabels={weeklyBuckets.length > 12}
          minScrollWidth={weeklyBuckets.length > 12 ? weeklyBuckets.length * 64 : undefined}
        />
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
        <BucketedActivityChart
          title="Code activity (Weekday)"
          subtitle="Lines changed by this developer by day of week, stacked by repository"
          buckets={weekdayBuckets}
          series={projectSeries}
          isLoading={timeDistQuery.isLoading}
          emptyMessage="No weekday activity recorded for the selected filters."
          emptyBucketMessage="No commits recorded on this weekday."
        />

        <BucketedActivityChart
          title="Code activity (Hour)"
          subtitle="Lines changed by this developer by hour of day, stacked by repository"
          buckets={hourBuckets}
          series={projectSeries}
          badge={timeDistQuery.data?.timezone}
          isLoading={timeDistQuery.isLoading}
          emptyMessage="No hourly activity recorded for the selected filters."
          emptyBucketMessage="No commits recorded during this hour."
          compactBarLabels
          minScrollWidth={740}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <LanguageBreakdownCard data={filesQuery.data} isLoading={filesQuery.isLoading} />
        <CommitInsightsCard
          data={commitInsightsQuery.data}
          isLoading={commitInsightsQuery.isLoading}
        />
      </div>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
              Recent commits
            </h2>
            <p className="mt-0.5 text-xs text-[#5e5f6a]">
              Search by commit message, SHA, branch, or project, or click any row for details
            </p>
          </div>

          <div className="relative w-full sm:w-[320px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search commits"
              placeholder="Search commits, SHA, project, branch…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pr-9 pl-9"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchInput("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <CommitTable
          commits={commitsQuery.data?.items ?? []}
          projectsById={projectsById}
          developersById={developersById}
          isLoading={commitsQuery.isLoading}
          showDeveloper={false}
          page={commitsQuery.data?.page ?? page}
          pageSize={commitsQuery.data?.page_size ?? 12}
          total={commitsQuery.data?.total ?? 0}
          onPageChange={setPage}
          onSelectCommit={setSelectedCommit}
          sortBy={sortBy}
          sortDir={sortDir}
          onSortChange={handleSortChange}
        />
      </section>

      <CommitDetailModal
        projectId={selectedCommit?.project_id ?? null}
        sha={selectedCommit?.sha ?? null}
        onClose={() => setSelectedCommit(null)}
      />

      {isAdmin && (
        <EditDeveloperDialog
          developer={editOpen ? developer : null}
          onClose={() => setEditOpen(false)}
          onDeleted={() => navigate("/developers", { replace: true })}
        />
      )}
    </div>
  );
}
