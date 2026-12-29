import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, FolderGit2, Users } from "lucide-react";
import { useFilters } from "@/context/FilterContext";
import { useChartStackBy } from "@/hooks/useChartStackBy";
import { buildContributorsByProject } from "@/lib/contributors";
import { isDateRangeAtLeastDays } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import {
  useAnalyticsBreakdown,
  useAnalyticsCommitInsights,
  useAnalyticsDaily,
  useAnalyticsFiles,
  useAnalyticsSummary,
  useAnalyticsTimeDistribution,
} from "@/hooks/useAnalytics";
import { FilterBar } from "@/components/filters/FilterBar";
import { KpiGrid } from "@/components/reports/KpiGrid";
import { ExportCsvButton } from "@/components/reports/ExportCsvButton";
import { LanguageBreakdownCard } from "@/components/reports/LanguageBreakdownCard";
import { CommitInsightsCard } from "@/components/reports/CommitInsightsCard";
import {
  StackedCategoryChart,
  type StackedCategoryRow,
  type StackedSegmentMetrics,
  type StackedSeriesMeta,
} from "@/components/charts/StackedCategoryChart";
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

/**
 * Executive Dashboard route showing KPIs, project-by-developer stacked bars, ranked developer contribution, and daily activity.
 *
 * @returns Dashboard page layout wired to `/analytics/summary`, `/analytics/breakdown`, and `/analytics/daily`.
 */
export function DashboardPage() {
  const navigate = useNavigate();
  const { buildParams } = useFilters();
  const developersQuery = useDevelopers();
  const projectsQuery = useProjects();

  const developers = useMemo(() => developersQuery.data ?? [], [developersQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const filterParams = useMemo(
    () =>
      buildParams({
        allDeveloperIds: developers.map((d) => d.id),
        allProjectIds: projects.map((p) => p.id),
      }),
    [buildParams, developers, projects],
  );

  const [stackBy, setStackBy] = useChartStackBy("dad_dashboard_stack_by", "developer");

  const summaryQuery = useAnalyticsSummary(filterParams);
  const breakdownQuery = useAnalyticsBreakdown(filterParams);
  const dailyQuery = useAnalyticsDaily(filterParams, stackBy);
  const timeDistQuery = useAnalyticsTimeDistribution(filterParams, stackBy);
  const filesQuery = useAnalyticsFiles(filterParams);
  const commitInsightsQuery = useAnalyticsCommitInsights(filterParams);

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
    [timeDistQuery.data],
  );
  const hourBuckets = useMemo(
    () => mapHourBuckets(timeDistQuery.data?.hours ?? []),
    [timeDistQuery.data],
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

  const projectSeries = useMemo<StackedSeriesMeta[]>(
    () =>
      projects.map((proj) => ({
        id: proj.id,
        name: proj.name,
        color: proj.color,
      })),
    [projects],
  );

  const activeActivitySeries = stackBy === "project" ? projectSeries : developerSeries;

  const projectRows = useMemo<StackedCategoryRow[]>(() => {
    const projectMap = new Map(projects.map((p) => [p.id, p]));
    const rowsByProject = new Map<string, StackedCategoryRow>();

    for (const item of breakdownQuery.data?.items ?? []) {
      const project = projectMap.get(item.project_id);
      if (!project) {
        continue;
      }
      let row = rowsByProject.get(item.project_id);
      if (!row) {
        row = {
          id: project.id,
          label: project.name,
          totalLines: 0,
          segments: {},
        };
        rowsByProject.set(project.id, row);
      }
      const existing: StackedSegmentMetrics = row.segments[item.developer_id] ?? {
        added: 0,
        removed: 0,
        totalLines: 0,
        commits: 0,
      };
      row.segments[item.developer_id] = {
        added: existing.added + item.added,
        removed: existing.removed + item.removed,
        totalLines: existing.totalLines + item.total_lines,
        commits: existing.commits + item.commits,
      };
      row.totalLines += item.total_lines;
    }

    return Array.from(rowsByProject.values()).sort((a, b) => b.totalLines - a.totalLines);
  }, [breakdownQuery.data, projects]);

  const developerRows = useMemo<StackedCategoryRow[]>(() => {
    const devMap = new Map(developers.map((d) => [d.id, d]));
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
  }, [breakdownQuery.data, developers]);

  const developersById = useMemo(
    () => Object.fromEntries(developers.map((dev) => [dev.id, dev])),
    [developers],
  );

  const contributorsByProject = useMemo(
    () => buildContributorsByProject(breakdownQuery.data?.items ?? [], developersById),
    [breakdownQuery.data?.items, developersById],
  );

  const contributionItems = useMemo<ContributionListItem[]>(() => {
    const comparison = summaryQuery.data?.comparison;
    if (stackBy === "project") {
      const projectMap = new Map(projects.map((p) => [p.id, p]));
      const deltaByProj = new Map((comparison?.projects ?? []).map((item) => [item.id, item]));
      const totalLines = summaryQuery.data?.totals.total_lines ?? 0;
      return (summaryQuery.data?.projects ?? [])
        .map((entry) => {
          const proj = projectMap.get(entry.project_id);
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
            sharePercent: totalLines > 0 ? (100 * entry.total_lines) / totalLines : 0,
            deltaDiff: delta?.total_lines_diff,
            deltaPercent: delta?.total_lines_delta_percent,
            previousTotalLines: delta?.previous_total_lines,
            contributors: contributorsByProject.get(proj.id) ?? [],
            to: `/projects/${proj.id}`,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => b.totalLines - a.totalLines);
    }

    const devMap = new Map(developers.map((d) => [d.id, d]));
    const deltaByDev = new Map((comparison?.developers ?? []).map((item) => [item.id, item]));
    return (summaryQuery.data?.developers ?? [])
      .map((entry) => {
        const dev = devMap.get(entry.developer_id);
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
  }, [stackBy, summaryQuery.data, developers, projects, contributorsByProject]);

  const loadError =
    summaryQuery.error ?? breakdownQuery.error ?? dailyQuery.error ?? timeDistQuery.error;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Dashboard</h1>
          <p className="mt-1 text-sm text-[#5e5f6a]">
            Monitor code volume, team output, and daily commit trends across tracked repositories.
          </p>
        </div>

        <ExportCsvButton
          endpoint="/analytics/summary/export.csv"
          label="Export summary CSV"
          params={{
            from: filterParams.from,
            to: filterParams.to,
            developer_ids: filterParams.developer_ids,
            project_ids: filterParams.project_ids,
            max_commit_lines: filterParams.max_commit_lines,
            group_by: stackBy === "project" ? "project" : "developer",
          }}
          fallbackFilename={`summary-${stackBy}s-${filterParams.from}-to-${filterParams.to}.csv`}
        />
      </div>

      <FilterBar
        developers={developers}
        projects={projects}
        dataAsOf={summaryQuery.data?.data_as_of}
      />

      {loadError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Failed to load analytics data: {loadError.message}</span>
        </div>
      )}

      <KpiGrid
        totals={summaryQuery.data?.totals}
        comparison={summaryQuery.data?.comparison}
        isLoading={summaryQuery.isLoading}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-[#5e5f6a]">
          Stack charts by developer or by repository
        </p>
        <div
          role="group"
          aria-label="Chart stack dimension"
          className="inline-flex rounded-lg border border-[#d6d7e4] bg-white p-0.5"
        >
          <button
            type="button"
            aria-pressed={stackBy === "developer"}
            onClick={() => setStackBy("developer")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors",
              stackBy === "developer"
                ? "bg-[#f2f3ff] text-[#4d15c9]"
                : "text-[#5e5f6a] hover:text-[#191c21]",
            )}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            By developer
          </button>
          <button
            type="button"
            aria-pressed={stackBy === "project"}
            onClick={() => setStackBy("project")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors",
              stackBy === "project"
                ? "bg-[#f2f3ff] text-[#4d15c9]"
                : "text-[#5e5f6a] hover:text-[#191c21]",
            )}
          >
            <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
            By repository
          </button>
        </div>
      </div>

      {stackBy === "project" ? (
        <div className="space-y-5">
          <ContributionList
            title="Repository breakdown"
            subtitle="Ranked share of total lines changed across selected repositories"
            items={contributionItems}
            isLoading={summaryQuery.isLoading}
            layout="grid"
            searchable
            searchPlaceholder="Search repositories…"
            pageSize={9}
            itemLabel={{ singular: "repo", plural: "repos" }}
          />

          <StackedCategoryChart
            title="Lines changed"
            subtitle="Total lines added and removed per developer, stacked by repository"
            rows={developerRows}
            series={activeActivitySeries}
            isLoading={breakdownQuery.isLoading}
            onCategoryClick={(entityId) => navigate(`/developers/${entityId}`)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <StackedCategoryChart
            title="Lines changed"
            subtitle="Total lines added and removed per repository, stacked by developer"
            rows={projectRows}
            series={activeActivitySeries}
            isLoading={breakdownQuery.isLoading}
            onCategoryClick={(entityId) => navigate(`/projects/${entityId}`)}
          />

          <ContributionList
            title="Developer contribution"
            subtitle="Ranked share of total lines changed across selected developers"
            items={contributionItems}
            isLoading={summaryQuery.isLoading}
          />
        </div>
      )}

      <DailyActivityChart
        title="Code activity (Daily)"
        subtitle={
          stackBy === "project"
            ? "Lines changed each calendar day, stacked by repository"
            : "Lines changed each calendar day, stacked by developer"
        }
        from={filterParams.from}
        to={filterParams.to}
        days={dailyQuery.data?.days ?? []}
        series={activeActivitySeries}
        isLoading={dailyQuery.isLoading}
      />

      {showWeekly && (
        <BucketedActivityChart
          title="Code activity (Weekly)"
          subtitle={
            stackBy === "project"
              ? "Lines changed each calendar week, stacked by repository"
              : "Lines changed each calendar week, stacked by developer"
          }
          buckets={weeklyBuckets}
          series={activeActivitySeries}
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
          subtitle={
            stackBy === "project"
              ? "Lines changed across selected repositories by day of week, stacked by repository"
              : "Lines changed across selected repositories by day of week, stacked by developer"
          }
          buckets={weekdayBuckets}
          series={activeActivitySeries}
          isLoading={timeDistQuery.isLoading}
          emptyMessage="No weekday activity recorded for the selected filters."
          emptyBucketMessage="No commits recorded on this weekday."
        />

        <BucketedActivityChart
          title="Code activity (Hour)"
          subtitle={
            stackBy === "project"
              ? "Lines changed across selected repositories by hour of day, stacked by repository"
              : "Lines changed across selected repositories by hour of day, stacked by developer"
          }
          buckets={hourBuckets}
          series={activeActivitySeries}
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
    </div>
  );
}
