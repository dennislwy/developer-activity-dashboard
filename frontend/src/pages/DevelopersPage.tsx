import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ChevronRight } from "lucide-react";
import { useFilters } from "@/context/FilterContext";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import { useAnalyticsBreakdown, useAnalyticsSummary } from "@/hooks/useAnalytics";
import { avatarTint, formatNumber, formatPercent } from "@/lib/utils";
import { FilterBar } from "@/components/filters/FilterBar";
import { KpiGrid } from "@/components/reports/KpiGrid";
import { SortableTableHead, type SortDirection } from "@/components/reports/SortableTableHead";
import {
  StackedCategoryChart,
  type StackedCategoryRow,
  type StackedSegmentMetrics,
  type StackedSeriesMeta,
} from "@/components/charts/StackedCategoryChart";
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
  const { buildParams, getEffectiveDeveloperIds } = useFilters();
  const developersQuery = useDevelopers();
  const projectsQuery = useProjects();

  const [sortColumn, setSortColumn] = useState<DeveloperSortColumn>("totalLines");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");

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

  const selectedDeveloperIds = useMemo(
    () => new Set(getEffectiveDeveloperIds(developers.map((d) => d.id))),
    [getEffectiveDeveloperIds, developers],
  );

  const developerRows = useMemo(() => {
    const summaryById = new Map(
      (summaryQuery.data?.developers ?? []).map((item) => [item.developer_id, item]),
    );

    return developers
      .filter((dev) => selectedDeveloperIds.has(dev.id))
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
      .sort(
        (a, b) =>
          b.totalLines - a.totalLines ||
          a.developer.display_name.localeCompare(b.developer.display_name),
      );
  }, [developers, selectedDeveloperIds, summaryQuery.data]);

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

  const loadError = developersQuery.error ?? summaryQuery.error ?? breakdownQuery.error;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Developers</h1>
        <p className="mt-1 text-sm text-[#5e5f6a]">
          Compare individual engineering output, project focus, and contribution share.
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
          <span>Failed to load developer metrics: {loadError.message}</span>
        </div>
      )}

      <KpiGrid totals={summaryQuery.data?.totals} isLoading={summaryQuery.isLoading} />

      <section aria-label="Developer summary cards">
        {developersQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <div key={idx} className="surface-card p-5">
                <Skeleton className="h-10 w-44" />
                <Skeleton className="mt-5 h-12 w-full rounded-lg" />
              </div>
            ))}
          </div>
        ) : developerRows.length === 0 ? (
          <div className="surface-card px-6 py-14 text-center text-sm text-[#5e5f6a]">
            No developers match the current filter selection.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {developerRows.map((row) => {
              const pct = formatPercent(row.contributionPercent);
              return (
                <Link
                  key={row.developer.id}
                  to={`/developers/${row.developer.id}`}
                  className="surface-card group flex flex-col justify-between p-5 transition-all hover:border-[#b9b2e6] hover:shadow-[0_8px_24px_rgba(77,21,201,0.08)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold"
                        style={{
                          backgroundColor: avatarTint(row.developer.color),
                          color: row.developer.color,
                        }}
                      >
                        {row.developer.initials}
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate text-[15px] font-bold text-[#191c21] group-hover:text-[#4d15c9]">
                          {row.developer.display_name}
                        </h2>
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
            No developers to compare.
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
                    className="py-3 pr-5 pl-3"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f1f8]">
                {sortedDeveloperRows.map((row) => {
                  const pct = formatPercent(row.contributionPercent);
                  return (
                    <tr
                      key={row.developer.id}
                      onClick={() => navigate(`/developers/${row.developer.id}`)}
                      className="cursor-pointer transition-colors hover:bg-[#f8f8fd]"
                    >
                      <td className="py-3.5 pr-3 pl-5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                            style={{
                              backgroundColor: avatarTint(row.developer.color),
                              color: row.developer.color,
                            }}
                          >
                            {row.developer.initials}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-[#191c21]">
                              {row.developer.display_name}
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
                      <td className="py-3.5 pr-5 pl-3 text-right font-bold text-[#191c21] tabular-nums">
                        {formatNumber(row.totalLines)}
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
