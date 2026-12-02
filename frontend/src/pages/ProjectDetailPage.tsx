import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, GitBranch } from "lucide-react";
import { useFilters } from "@/context/FilterContext";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import { useAnalyticsDaily, useAnalyticsSummary } from "@/hooks/useAnalytics";
import { useCommits } from "@/hooks/useCommits";
import type { CommitListItem } from "@/types/api";
import { FilterBar } from "@/components/filters/FilterBar";
import { KpiGrid } from "@/components/reports/KpiGrid";
import { DailyActivityChart } from "@/components/charts/DailyActivityChart";
import {
  ContributionList,
  type ContributionListItem,
} from "@/components/reports/ContributionList";
import { CommitTable } from "@/components/reports/CommitTable";
import { CommitDetailModal } from "@/components/reports/CommitDetailModal";
import { ExportCsvButton } from "@/components/reports/ExportCsvButton";
import type { StackedSeriesMeta } from "@/components/charts/StackedCategoryChart";

/**
 * Project detail route locked to one repository with daily developer chart, contributor ranking, and commits.
 *
 * @returns Project detail layout or not-found fallback.
 */
export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { buildParams } = useFilters();
  const developersQuery = useDevelopers();
  const projectsQuery = useProjects(true);

  const developers = useMemo(() => developersQuery.data ?? [], [developersQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const project = useMemo(
    () => projects.find((item) => item.id === projectId) ?? null,
    [projects, projectId],
  );

  const [page, setPage] = useState(1);
  const [selectedCommit, setSelectedCommit] = useState<CommitListItem | null>(null);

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
  }, [filterParams.from, filterParams.to, filterParams.developer_ids, projectId]);

  const summaryQuery = useAnalyticsSummary(filterParams, Boolean(projectId));
  const dailyQuery = useAnalyticsDaily(filterParams, "developer", Boolean(projectId));
  const commitsQuery = useCommits(
    {
      ...filterParams,
      page,
      page_size: 12,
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

  const contributions = useMemo<ContributionListItem[]>(() => {
    return (summaryQuery.data?.developers ?? [])
      .map((entry) => {
        const dev = developersById[entry.developer_id];
        if (!dev) {
          return null;
        }
        return {
          id: dev.id,
          name: dev.display_name,
          subtitle: dev.role,
          initials: dev.initials,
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
  }, [summaryQuery.data, developersById]);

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
                  Open in GitLab
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        <ExportCsvButton
          params={{
            from: filterParams.from,
            to: filterParams.to,
            developer_ids: filterParams.developer_ids,
            project_ids: filterParams.project_ids,
          }}
          fallbackFilename={`${project?.name ?? "project"}-commits.csv`}
        />
      </div>

      <FilterBar
        developers={developers}
        projects={projects.filter((p) => p.is_active)}
        lockedProjectName={project?.name ?? "Selected project"}
        dataAsOf={summaryQuery.data?.data_as_of}
      />

      <KpiGrid
        totals={summaryQuery.data?.totals}
        isLoading={summaryQuery.isLoading}
        commitsCaption={`Across ${activeDevs} active ${activeDevs === 1 ? "developer" : "developers"}`}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <DailyActivityChart
          title="Daily code activity"
          subtitle="Lines changed in this repository each day, stacked by developer"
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

      <section className="surface-card overflow-hidden">
        <div className="border-b border-[#eceef7] px-5 py-4">
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
            Recent commits
          </h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">
            Click any commit row to inspect full metadata, branches, and GitLab link
          </p>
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
        />
      </section>

      <CommitDetailModal
        projectId={selectedCommit?.project_id ?? null}
        sha={selectedCommit?.sha ?? null}
        onClose={() => setSelectedCommit(null)}
      />
    </div>
  );
}
