import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import { useFilters } from "@/context/FilterContext";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import {
  useAnalyticsBreakdown,
  useAnalyticsDaily,
  useAnalyticsSummary,
} from "@/hooks/useAnalytics";
import { FilterBar } from "@/components/filters/FilterBar";
import { KpiGrid } from "@/components/reports/KpiGrid";
import {
  StackedCategoryChart,
  type StackedCategoryRow,
  type StackedSegmentMetrics,
  type StackedSeriesMeta,
} from "@/components/charts/StackedCategoryChart";
import { DailyActivityChart } from "@/components/charts/DailyActivityChart";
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

  const summaryQuery = useAnalyticsSummary(filterParams);
  const breakdownQuery = useAnalyticsBreakdown(filterParams);
  const dailyQuery = useAnalyticsDaily(filterParams, "developer");

  const developerSeries = useMemo<StackedSeriesMeta[]>(
    () =>
      developers.map((dev) => ({
        id: dev.id,
        name: dev.display_name,
        color: dev.color,
      })),
    [developers],
  );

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

  const developerContributions = useMemo<ContributionListItem[]>(() => {
    const devMap = new Map(developers.map((d) => [d.id, d]));
    return (summaryQuery.data?.developers ?? [])
      .map((entry) => {
        const dev = devMap.get(entry.developer_id);
        if (!dev || entry.commits <= 0) {
          return null;
        }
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
          to: `/developers/${dev.id}`,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.totalLines - a.totalLines);
  }, [summaryQuery.data, developers]);

  const loadError = summaryQuery.error ?? breakdownQuery.error ?? dailyQuery.error;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Dashboard</h1>
        <p className="mt-1 text-sm text-[#5e5f6a]">
          Monitor code volume, team output, and daily commit trends across tracked repositories.
        </p>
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

      <KpiGrid totals={summaryQuery.data?.totals} isLoading={summaryQuery.isLoading} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <StackedCategoryChart
          title="Lines changed by project"
          subtitle="Total lines added and removed per repository, stacked by developer"
          rows={projectRows}
          series={developerSeries}
          isLoading={breakdownQuery.isLoading}
          onCategoryClick={(projectId) => navigate(`/projects/${projectId}`)}
        />

        <ContributionList
          title="Developer contribution"
          subtitle="Ranked share of total lines changed across selected repositories"
          items={developerContributions}
          isLoading={summaryQuery.isLoading}
        />
      </div>

      <DailyActivityChart
        title="Code activity (Daily)"
        subtitle="Lines changed each calendar day, stacked by developer"
        days={dailyQuery.data?.days ?? []}
        series={developerSeries}
        isLoading={dailyQuery.isLoading}
      />
    </div>
  );
}
