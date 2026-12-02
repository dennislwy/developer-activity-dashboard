import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ChevronRight, GitBranch } from "lucide-react";
import { useFilters } from "@/context/FilterContext";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import { useAnalyticsSummary } from "@/hooks/useAnalytics";
import { formatNumber, formatTimestampParts } from "@/lib/utils";
import { FilterBar } from "@/components/filters/FilterBar";
import { KpiGrid } from "@/components/reports/KpiGrid";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Projects overview route displaying KPI totals, project cards, and a comparison table.
 *
 * @returns Projects page wired to `/projects` and `/analytics/summary`.
 */
export function ProjectsPage() {
  const navigate = useNavigate();
  const { buildParams, getEffectiveProjectIds } = useFilters();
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

  const selectedProjectIds = useMemo(
    () => new Set(getEffectiveProjectIds(projects.map((p) => p.id))),
    [getEffectiveProjectIds, projects],
  );

  const projectRows = useMemo(() => {
    const summaryById = new Map(
      (summaryQuery.data?.projects ?? []).map((item) => [item.project_id, item]),
    );

    return projects
      .filter((project) => selectedProjectIds.has(project.id))
      .map((project) => {
        const stats = summaryById.get(project.id);
        return {
          project,
          added: stats?.added ?? 0,
          removed: stats?.removed ?? 0,
          totalLines: stats?.total_lines ?? 0,
          commits: stats?.commits ?? 0,
          activeDevelopers: stats?.active_developers ?? 0,
          lastActivityAt: stats?.last_activity_at ?? null,
        };
      })
      .sort((a, b) => b.totalLines - a.totalLines || a.project.name.localeCompare(b.project.name));
  }, [projects, selectedProjectIds, summaryQuery.data]);

  const loadError = projectsQuery.error ?? summaryQuery.error;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Projects</h1>
        <p className="mt-1 text-sm text-[#5e5f6a]">
          Inspect tracked GitLab repositories, contributor coverage, and total lines changed.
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
          <span>Failed to load project metrics: {loadError.message}</span>
        </div>
      )}

      <KpiGrid totals={summaryQuery.data?.totals} isLoading={summaryQuery.isLoading} />

      <section aria-label="Tracked projects">
        {projectsQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <div key={idx} className="surface-card p-5">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="mt-2 h-3.5 w-52" />
                <Skeleton className="mt-5 h-12 w-full rounded-lg" />
              </div>
            ))}
          </div>
        ) : projectRows.length === 0 ? (
          <div className="surface-card px-6 py-14 text-center text-sm text-[#5e5f6a]">
            No projects match the current filter selection.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projectRows.map((row) => {
              const lastTs = row.lastActivityAt ? formatTimestampParts(row.lastActivityAt) : null;
              return (
                <Link
                  key={row.project.id}
                  to={`/projects/${row.project.id}`}
                  className="surface-card group flex flex-col justify-between p-5 transition-all hover:border-[#b9b2e6] hover:shadow-[0_8px_24px_rgba(77,21,201,0.08)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: row.project.color }}
                        />
                        <h2 className="truncate text-[15px] font-bold text-[#191c21] group-hover:text-[#4d15c9]">
                          {row.project.name}
                        </h2>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-[#777886] transition-transform group-hover:translate-x-0.5 group-hover:text-[#4d15c9]"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#777886]">
                      <span className="truncate font-mono text-[11px]">
                        {row.project.repository_path}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded bg-[#f2f3ff] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#4d15c9]">
                        <GitBranch className="h-2.5 w-2.5" aria-hidden="true" />
                        {row.project.default_branch}
                      </span>
                    </div>

                    {row.project.description && (
                      <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#5e5f6a]">
                        {row.project.description}
                      </p>
                    )}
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
                        {formatNumber(row.commits)} {row.commits === 1 ? "commit" : "commits"} ·{" "}
                        {row.activeDevelopers} active{" "}
                        {row.activeDevelopers === 1 ? "dev" : "devs"}
                      </span>
                      <span className="text-[#777886]">
                        {lastTs ? `${lastTs.date}` : "No activity"}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="surface-card overflow-hidden">
        <div className="border-b border-[#eceef7] px-5 py-4">
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
            Project comparison
          </h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">
            Click any repository row to inspect contributor breakdown and commit history
          </p>
        </div>

        {projectRows.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#5e5f6a]">
            No projects to compare.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                  <th className="py-3 pr-3 pl-5">Project</th>
                  <th className="px-3 py-3 text-right">Active devs</th>
                  <th className="px-3 py-3 text-right">Commits</th>
                  <th className="px-3 py-3 text-right">Added</th>
                  <th className="px-3 py-3 text-right">Removed</th>
                  <th className="px-3 py-3 text-right">Total lines</th>
                  <th className="py-3 pr-5 pl-3 text-right">Last activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f1f8]">
                {projectRows.map((row) => {
                  const lastTs = row.lastActivityAt
                    ? formatTimestampParts(row.lastActivityAt)
                    : null;
                  return (
                    <tr
                      key={row.project.id}
                      onClick={() => navigate(`/projects/${row.project.id}`)}
                      className="cursor-pointer transition-colors hover:bg-[#f8f8fd]"
                    >
                      <td className="py-3.5 pr-3 pl-5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.project.color }}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[#191c21]">{row.project.name}</div>
                            <div className="font-mono text-[11px] text-[#777886]">
                              {row.project.repository_path}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-right text-[#191c21] tabular-nums">
                        {formatNumber(row.activeDevelopers)}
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
                      <td className="px-3 py-3.5 text-right font-bold text-[#191c21] tabular-nums">
                        {formatNumber(row.totalLines)}
                      </td>
                      <td className="py-3.5 pr-5 pl-3 text-right whitespace-nowrap text-[#5e5f6a] tabular-nums">
                        {lastTs ? (
                          <div>
                            <div className="text-xs font-medium text-[#191c21]">{lastTs.date}</div>
                            <div className="text-[11px] text-[#777886]">{lastTs.time}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-[#777886]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
