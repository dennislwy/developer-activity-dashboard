import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Loader2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Search,
  Trash2,
  X,
} from "lucide-react";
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
import { useUpdateProject } from "@/hooks/useIntegrations";
import { ApiError } from "@/lib/api";
import { isDateRangeAtLeastDays } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { CommitListItem, Project } from "@/types/api";
import { FilterBar } from "@/components/filters/FilterBar";
import { KpiGrid } from "@/components/reports/KpiGrid";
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
import { ExportCsvButton } from "@/components/reports/ExportCsvButton";
import { LanguageBreakdownCard } from "@/components/reports/LanguageBreakdownCard";
import { HotspotsCard } from "@/components/reports/HotspotsCard";
import { CommitInsightsCard } from "@/components/reports/CommitInsightsCard";
import type { SortDirection } from "@/components/reports/SortableTableHead";
import {
  ProjectDeleteDialog,
  ProjectEditDialog,
} from "@/components/projects/ProjectLifecycleDialogs";
import type { StackedSeriesMeta } from "@/components/charts/StackedCategoryChart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function getRepositoryLinkLabel(webUrl: string): string {
  const lower = webUrl.toLowerCase();
  if (lower.includes("github")) {
    return "Open in GitHub";
  }
  if (lower.includes("gitlab")) {
    return "Open in GitLab";
  }
  return "Open repository";
}

/**
 * Project detail route locked to one repository with daily developer chart, contributor ranking, commits, and admin actions.
 *
 * @returns Project detail layout or not-found fallback.
 */
export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { buildParams } = useFilters();
  const developersQuery = useDevelopers();
  const projectsQuery = useProjects(true);
  const updateProject = useUpdateProject();

  const developers = useMemo(() => developersQuery.data ?? [], [developersQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const project = useMemo(
    () => projects.find((item) => item.id === projectId) ?? null,
    [projects, projectId],
  );

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<CommitSortColumn>("committed_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectedCommit, setSelectedCommit] = useState<CommitListItem | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);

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
        fixedProjectId: projectId,
      }),
    [buildParams, developers, projects, projectId],
  );

  useEffect(() => {
    setPage(1);
  }, [
    filterParams.from,
    filterParams.to,
    filterParams.developer_ids,
    filterParams.max_commit_lines,
    projectId,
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

  const summaryQuery = useAnalyticsSummary(filterParams, Boolean(projectId));
  const dailyQuery = useAnalyticsDaily(filterParams, "developer", Boolean(projectId));
  const timeDistQuery = useAnalyticsTimeDistribution(filterParams, "developer", Boolean(projectId));
  const filesQuery = useAnalyticsFiles(filterParams, 15, Boolean(projectId));
  const commitInsightsQuery = useAnalyticsCommitInsights(filterParams, Boolean(projectId));
  const commitsQuery = useCommits(
    {
      ...filterParams,
      q: debouncedQuery || undefined,
      page,
      page_size: 12,
      sort_by: sortBy,
      sort_dir: sortDir,
    },
    Boolean(projectId),
  );

  const projectsById = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  );
  const developersById = useMemo(
    () => Object.fromEntries(developers.map((d) => [d.id, d])),
    [developers],
  );

  const developerSeries = useMemo<StackedSeriesMeta[]>(
    () =>
      developers.map((dev) => ({
        id: dev.id,
        name: dev.display_name,
        color: dev.color,
      })),
    [developers],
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

  const contributions = useMemo<ContributionListItem[]>(() => {
    const deltaByDev = new Map(
      (summaryQuery.data?.comparison?.developers ?? []).map((item) => [item.id, item]),
    );
    return (summaryQuery.data?.developers ?? [])
      .map((entry) => {
        const dev = developersById[entry.developer_id];
        if (!dev || entry.commits <= 0) {
          return null;
        }
        const delta = deltaByDev.get(dev.id);
        return {
          id: dev.id,
          name: dev.display_name,
          subtitle: dev.role,
          initials: dev.initials,
          avatarUrl: dev.avatar_url,
          color: dev.color,
          added: entry.added,
          removed: entry.removed,
          totalLines: entry.total_lines,
          commits: entry.commits,
          sharePercent: entry.contribution_percent,
          deltaDiff: delta?.total_lines_diff,
          deltaPercent: delta?.total_lines_delta_percent,
          previousTotalLines: delta?.previous_total_lines,
          to: `/developers/${dev.id}`,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.totalLines - a.totalLines);
  }, [summaryQuery.data, developersById]);

  async function handleToggleActive(target: Project) {
    setBanner(null);
    try {
      const updated = await updateProject.mutateAsync({
        id: target.id,
        payload: { is_active: !target.is_active },
      });
      setBanner({
        tone: "success",
        text: updated.is_active
          ? `Activated "${updated.name}". It is now included in filters and scheduled syncs.`
          : `Paused "${updated.name}". Scheduled syncs are paused and historical data is preserved.`,
      });
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not update project status.",
      });
    }
  }

  if (!projectsQuery.isLoading && !project) {
    return (
      <div className="surface-card space-y-3 p-8 text-center">
        <h1 className="text-xl font-bold text-[#191c21]">Project not found</h1>
        <p className="text-sm text-[#5e5f6a]">
          The requested repository does not exist or is no longer tracked.
        </p>
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4d15c9] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Projects
        </Link>
      </div>
    );
  }

  const activeDevs = summaryQuery.data?.totals.active_developers ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/projects"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4d15c9] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All projects
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            {project && (
              <span
                className="h-3.5 w-3.5 rounded-full"
                style={{ backgroundColor: project.color }}
              />
            )}
            <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">
              {project?.name ?? "Loading project…"}
            </h1>
            {project && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f2f3ff] px-2.5 py-0.5 font-mono text-xs font-medium text-[#4d15c9]">
                <GitBranch className="h-3 w-3" aria-hidden="true" />
                {project.default_branch}
              </span>
            )}
            {project && !project.is_active && (
              <span className="rounded-full bg-[#eceef7] px-2.5 py-0.5 text-xs font-semibold text-[#5e5f6a]">
                Paused
              </span>
            )}
          </div>
          {project && (
            <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-[#5e5f6a]">
              <span className="font-mono text-xs">{project.repository_path}</span>
              {project.web_url && (
                <a
                  href={project.web_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#4d15c9] hover:underline"
                >
                  {getRepositoryLinkLabel(project.web_url)}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && project && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setEditingProject(project)}
                className="h-9 gap-1.5 text-xs"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={updateProject.isPending}
                onClick={() => handleToggleActive(project)}
                className="h-9 gap-1.5 text-xs"
              >
                {updateProject.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : project.is_active ? (
                  <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {project.is_active ? "Pause" : "Activate"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Delete ${project.name}`}
                onClick={() => setPendingDelete(project)}
                className="h-9 gap-1.5 px-2.5 text-xs text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete
              </Button>
            </>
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
            fallbackFilename={`${project?.name ?? "project"}-commits.csv`}
          />
        </div>
      </div>

      {banner && (
        <div
          role={banner.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
            banner.tone === "success"
              ? "border-[#b6e4cf] bg-[#e6f5ee] text-[#0e6746]"
              : "border-[#f5c2be] bg-[#ffdad6]/70 text-[#93000a]",
          )}
        >
          <div className="flex items-center gap-2.5">
            {banner.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss notification"
            className="rounded-md p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <FilterBar
        developers={developers}
        projects={projects.filter((p) => p.is_active)}
        lockedProjectName={project?.name ?? "Selected project"}
        dataAsOf={summaryQuery.data?.data_as_of}
      />

      <KpiGrid
        totals={summaryQuery.data?.totals}
        comparison={summaryQuery.data?.comparison}
        isLoading={summaryQuery.isLoading}
        commitsCaption={`Across ${activeDevs} active ${activeDevs === 1 ? "developer" : "developers"}`}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <DailyActivityChart
          title="Code activity (Daily)"
          subtitle="Lines changed in this repository each day, stacked by developer"
          from={filterParams.from}
          to={filterParams.to}
          days={dailyQuery.data?.days ?? []}
          series={developerSeries}
          isLoading={dailyQuery.isLoading}
        />

        <ContributionList
          title="Developer contribution"
          subtitle="Contributors ranked by lines changed in this repository"
          items={contributions}
          isLoading={summaryQuery.isLoading}
        />
      </div>

      {showWeekly && (
        <BucketedActivityChart
          title="Code activity (Weekly)"
          subtitle="Lines changed in this repository each week, stacked by developer"
          buckets={weeklyBuckets}
          series={developerSeries}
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
          subtitle="Lines changed in this repository by day of week, stacked by developer"
          buckets={weekdayBuckets}
          series={developerSeries}
          isLoading={timeDistQuery.isLoading}
          emptyMessage="No weekday activity recorded for the selected filters."
          emptyBucketMessage="No commits recorded on this weekday."
        />

        <BucketedActivityChart
          title="Code activity (Hour)"
          subtitle="Lines changed in this repository by hour of day, stacked by developer"
          buckets={hourBuckets}
          series={developerSeries}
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

      <HotspotsCard
        data={filesQuery.data}
        developersById={developersById}
        isLoading={filesQuery.isLoading}
      />

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
              Recent commits
            </h2>
            <p className="mt-0.5 text-xs text-[#5e5f6a]">
              Search by commit message, SHA, branch, or developer, or click any row for details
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
              placeholder="Search commits, SHA, branch, developer…"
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
          showProject={false}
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

      <ProjectEditDialog
        project={editingProject}
        onClose={() => setEditingProject(null)}
        onSaved={(updated) => {
          setBanner({ tone: "success", text: `Saved changes to "${updated.name}".` });
        }}
      />

      <ProjectDeleteDialog
        project={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onDeleted={() => {
          navigate("/projects", { replace: true });
        }}
      />
    </div>
  );
}
