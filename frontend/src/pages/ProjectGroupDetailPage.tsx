import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FileX2,
  Folder,
  FolderGit2,
  Search,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useFilters } from "@/context/FilterContext";
import { useChartStackBy } from "@/hooks/useChartStackBy";
import { useDevelopers, useProjectGroups, useProjects } from "@/hooks/useCatalog";
import {
  useAnalyticsBreakdown,
  useAnalyticsCommitInsights,
  useAnalyticsDaily,
  useAnalyticsFiles,
  useAnalyticsSummary,
  useAnalyticsTimeDistribution,
} from "@/hooks/useAnalytics";
import { useCommits, type CommitSortColumn } from "@/hooks/useCommits";
import { buildContributorsByProject } from "@/lib/contributors";
import { isDateRangeAtLeastDays } from "@/lib/dates";
import {
  buildProjectGroupTree,
  getGroupBreadcrumbs,
  type ProjectMetricsRow,
} from "@/lib/projectGroups";
import { cn, formatNumber } from "@/lib/utils";
import type { CommitListItem, ProjectGroup } from "@/types/api";
import { FilterBar } from "@/components/filters/FilterBar";
import { ProjectGroupExclusionDialog } from "@/components/projects/ProjectGroupExclusionDialog";
import { Button } from "@/components/ui/button";
import { DeveloperAvatarStack } from "@/components/reports/DeveloperAvatarStack";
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
import { SortableTableHead, type SortDirection } from "@/components/reports/SortableTableHead";
import {
  StackedCategoryChart,
  type StackedCategoryRow,
  type StackedSegmentMetrics,
  type StackedSeriesMeta,
} from "@/components/charts/StackedCategoryChart";
import { Input } from "@/components/ui/input";

type GroupRepoSortColumn =
  | "name"
  | "activeDevelopers"
  | "commits"
  | "added"
  | "removed"
  | "totalLines";

/**
 * Group detail route locked to one GitLab group (and its nested subgroups) with rolled-up KPIs,
 * Daily / Weekday / Hour charts, member repositories, and commit log.
 *
 * @returns Group detail layout or not-found fallback.
 */
export function ProjectGroupDetailPage() {
  const { groupKey } = useParams<{ groupKey: string }>();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { buildParams } = useFilters();
  const developersQuery = useDevelopers();
  const projectsQuery = useProjects(true);
  const projectGroupsQuery = useProjectGroups();

  const developers = useMemo(() => developersQuery.data ?? [], [developersQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const syncedGroups = useMemo(() => projectGroupsQuery.data ?? [], [projectGroupsQuery.data]);

  const [stackBy, setStackBy] = useChartStackBy("dad_project_group_stack_by", "developer");
  const [repoSearch, setRepoSearch] = useState("");
  const [repoSortColumn, setRepoSortColumn] = useState<GroupRepoSortColumn>("totalLines");
  const [repoSortDir, setRepoSortDir] = useState<SortDirection>("desc");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<CommitSortColumn>("committed_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectedCommit, setSelectedCommit] = useState<CommitListItem | null>(null);
  const [editingGroupRules, setEditingGroupRules] = useState<ProjectGroup | null>(null);
  const [rulesBanner, setRulesBanner] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Build structural group tree across all tracked projects so group resolution never depends on date range.
  const structuralTree = useMemo(() => {
    const stubRows: ProjectMetricsRow[] = projects.map((project) => ({
      project,
      added: 0,
      removed: 0,
      totalLines: 0,
      commits: 0,
      activeDevelopers: 0,
      lastActivityAt: null,
    }));
    return buildProjectGroupTree(stubRows, syncedGroups);
  }, [projects, syncedGroups]);

  const groupNode = useMemo(() => {
    if (!groupKey) {
      return null;
    }
    const direct = structuralTree.byKey.get(groupKey);
    if (direct) {
      return direct;
    }
    if (groupKey.startsWith("p-")) {
      const decoded = decodeURIComponent(groupKey.slice(2)).toLowerCase();
      return structuralTree.byPath.get(decoded) ?? null;
    }
    return null;
  }, [groupKey, structuralTree]);

  const syncedGroup = useMemo(() => {
    if (!groupNode) {
      return null;
    }
    if (groupNode.gitlabGroupId !== null) {
      const byGlId = syncedGroups.find((g) => g.gitlab_group_id === groupNode.gitlabGroupId);
      if (byGlId) {
        return byGlId;
      }
    }
    const lowerPath = groupNode.fullPath.toLowerCase();
    return syncedGroups.find((g) => g.full_path.toLowerCase() === lowerPath) ?? null;
  }, [groupNode, syncedGroups]);

  const breadcrumbs = useMemo(
    () =>
      groupNode
        ? getGroupBreadcrumbs(groupNode, structuralTree.byPath, structuralTree.commonRoot)
        : [],
    [groupNode, structuralTree],
  );

  const groupProjectIds = useMemo(
    () => groupNode?.activeProjectIds ?? [],
    [groupNode?.activeProjectIds],
  );

  const filterParams = useMemo(() => {
    const base = buildParams({
      allDeveloperIds: developers.map((d) => d.id),
      allProjectIds: projects.filter((p) => p.is_active).map((p) => p.id),
    });
    return {
      ...base,
      project_ids: groupProjectIds.join(","),
    };
  }, [buildParams, developers, projects, groupProjectIds]);

  useEffect(() => {
    setPage(1);
  }, [
    filterParams.from,
    filterParams.to,
    filterParams.developer_ids,
    filterParams.max_commit_lines,
    groupKey,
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

  const queryEnabled = Boolean(groupNode);
  const summaryQuery = useAnalyticsSummary(filterParams, queryEnabled);
  const breakdownQuery = useAnalyticsBreakdown(filterParams, queryEnabled);
  const dailyQuery = useAnalyticsDaily(filterParams, stackBy, queryEnabled);
  const timeDistQuery = useAnalyticsTimeDistribution(filterParams, stackBy, queryEnabled);
  const filesQuery = useAnalyticsFiles(filterParams, 15, queryEnabled);
  const commitInsightsQuery = useAnalyticsCommitInsights(filterParams, queryEnabled);
  const commitsQuery = useCommits(
    {
      ...filterParams,
      q: debouncedQuery || undefined,
      page,
      page_size: 12,
      sort_by: sortBy,
      sort_dir: sortDir,
    },
    queryEnabled,
  );

  const projectsById = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  );
  const developersById = useMemo(
    () => Object.fromEntries(developers.map((d) => [d.id, d])),
    [developers],
  );

  const groupProjects = useMemo(
    () =>
      (groupNode?.allProjectIds ?? [])
        .map((id) => projectsById[id])
        .filter((p): p is NonNullable<typeof p> => Boolean(p)),
    [groupNode, projectsById],
  );
  const groupProjectsById = useMemo(
    () => Object.fromEntries(groupProjects.map((p) => [p.id, p])),
    [groupProjects],
  );

  const activeSeries = useMemo<StackedSeriesMeta[]>(() => {
    if (stackBy === "developer") {
      return developers.map((dev) => ({
        id: dev.id,
        name: dev.display_name,
        color: dev.color,
      }));
    }
    return groupProjects.map((proj) => ({
      id: proj.id,
      name: proj.name,
      color: proj.color,
    }));
  }, [stackBy, developers, groupProjects]);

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

  const projectRows = useMemo<StackedCategoryRow[]>(() => {
    const rowsByProject = new Map<string, StackedCategoryRow>();

    for (const item of breakdownQuery.data?.items ?? []) {
      const project = groupProjectsById[item.project_id];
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
  }, [breakdownQuery.data, groupProjectsById]);

  const developerRows = useMemo<StackedCategoryRow[]>(() => {
    const rowsByDev = new Map<string, StackedCategoryRow>();

    for (const item of breakdownQuery.data?.items ?? []) {
      if (!groupProjectsById[item.project_id]) {
        continue;
      }
      const dev = developersById[item.developer_id];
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
  }, [breakdownQuery.data, developersById, groupProjectsById]);

  const developersByProjectId = useMemo(
    () => buildContributorsByProject(breakdownQuery.data?.items ?? [], developersById),
    [breakdownQuery.data?.items, developersById],
  );

  const contributionItems = useMemo<ContributionListItem[]>(() => {
    const comparison = summaryQuery.data?.comparison;
    if (stackBy === "developer") {
      const deltaByDev = new Map((comparison?.developers ?? []).map((item) => [item.id, item]));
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
    }

    const totalLines = summaryQuery.data?.totals.total_lines ?? 0;
    const deltaByProj = new Map((comparison?.projects ?? []).map((item) => [item.id, item]));
    return (summaryQuery.data?.projects ?? [])
      .map((entry) => {
        const proj = groupProjectsById[entry.project_id];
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
          contributors: developersByProjectId.get(proj.id) ?? [],
          to: `/projects/${proj.id}`,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.totalLines - a.totalLines);
  }, [stackBy, summaryQuery.data, developersById, groupProjectsById, developersByProjectId]);

  function handleRepoSortChange(column: GroupRepoSortColumn) {
    if (repoSortColumn === column) {
      setRepoSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setRepoSortColumn(column);
      setRepoSortDir(column === "name" ? "asc" : "desc");
    }
  }

  const activeMemberRepoRows = useMemo(() => {
    const summaryById = new Map(
      (summaryQuery.data?.projects ?? []).map((item) => [item.project_id, item]),
    );
    return groupProjects
      .map((proj) => {
        const stats = summaryById.get(proj.id);
        return {
          project: proj,
          added: stats?.added ?? 0,
          removed: stats?.removed ?? 0,
          totalLines: stats?.total_lines ?? 0,
          commits: stats?.commits ?? 0,
          activeDevelopers: stats?.active_developers ?? 0,
          contributors: developersByProjectId.get(proj.id) ?? [],
        };
      })
      .filter((row) => row.commits > 0);
  }, [groupProjects, summaryQuery.data, developersByProjectId]);

  const memberRepoRows = useMemo(() => {
    const query = repoSearch.trim().toLowerCase();
    const filtered = query
      ? activeMemberRepoRows.filter(
          (row) =>
            row.project.name.toLowerCase().includes(query) ||
            row.project.repository_path.toLowerCase().includes(query) ||
            row.project.default_branch.toLowerCase().includes(query) ||
            (row.project.description?.toLowerCase().includes(query) ?? false),
        )
      : activeMemberRepoRows;

    const directionFactor = repoSortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (repoSortColumn) {
        case "name":
          cmp = a.project.name.localeCompare(b.project.name);
          break;
        case "activeDevelopers":
          cmp = a.activeDevelopers - b.activeDevelopers;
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
      return a.project.name.localeCompare(b.project.name);
    });
  }, [activeMemberRepoRows, repoSearch, repoSortColumn, repoSortDir]);

  const isLoadingMeta = projectsQuery.isLoading || projectGroupsQuery.isLoading;
  if (!isLoadingMeta && !groupNode) {
    return (
      <div className="surface-card space-y-3 p-8 text-center">
        <h1 className="text-xl font-bold text-[#191c21]">Project group not found</h1>
        <p className="text-sm text-[#5e5f6a]">
          No tracked repositories currently belong to this group.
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

  const activeProjects = summaryQuery.data?.totals.active_projects ?? 0;
  const activeDevs = summaryQuery.data?.totals.active_developers ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <nav
            aria-label="Group breadcrumb"
            className="mb-2 flex flex-wrap items-center gap-1 text-xs font-semibold text-[#5e5f6a]"
          >
            <Link
              to="/projects"
              className="inline-flex items-center gap-1 text-[#4d15c9] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All projects
            </Link>
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={crumb.key} className="inline-flex items-center gap-1">
                  <ChevronRight className="h-3 w-3 text-[#777886]" aria-hidden="true" />
                  {isLast ? (
                    <span className="text-[#191c21]">{crumb.name}</span>
                  ) : (
                    <Link
                      to={`/projects/groups/${crumb.key}`}
                      className="text-[#4d15c9] hover:underline"
                    >
                      {crumb.name}
                    </Link>
                  )}
                </span>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f2f3ff] text-[#4d15c9]">
              <Folder className="h-4 w-4" aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">
              {groupNode?.name ?? "Loading group…"}
            </h1>
            {groupNode && (
              <span className="rounded-full bg-[#eceef7] px-2.5 py-0.5 text-xs font-semibold text-[#5e5f6a] tabular-nums">
                {groupNode.trackedRepoCount}{" "}
                {groupNode.trackedRepoCount === 1 ? "repository" : "repositories"}
              </span>
            )}
            {syncedGroup &&
              syncedGroup.file_exclusion_mode &&
              syncedGroup.file_exclusion_mode !== "inherit" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-xs font-semibold text-[#4d15c9]">
                  <FileX2 className="h-3 w-3" aria-hidden="true" />
                  {syncedGroup.file_exclusion_mode === "extend"
                    ? `Extends exclusion rules (${(syncedGroup.file_exclusion_patterns ?? []).length})`
                    : `Overrides exclusion rules (${(syncedGroup.file_exclusion_patterns ?? []).length})`}
                </span>
              )}
          </div>

          {groupNode && (
            <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-[#5e5f6a]">
              <span className="font-mono text-xs">{groupNode.fullPath}</span>
              {groupNode.webUrl && (
                <a
                  href={groupNode.webUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#4d15c9] hover:underline"
                >
                  Open group in GitLab
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && syncedGroup && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setRulesBanner(null);
                setEditingGroupRules(syncedGroup);
              }}
              className="h-9 gap-1.5 text-xs"
            >
              <FileX2 className="h-3.5 w-3.5" aria-hidden="true" />
              File exclusion rules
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
            fallbackFilename={`${groupNode?.name ?? "group"}-commits.csv`}
          />
        </div>
      </div>

      {rulesBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-2.5 rounded-xl border border-[#b6e4cf] bg-[#e6f5ee] px-4 py-3 text-xs text-[#0e6746]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{rulesBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setRulesBanner(null)}
            className="text-xs font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <FilterBar
        developers={developers}
        projects={projects.filter((p) => p.is_active)}
        lockedProjectName={groupNode ? `Group: ${groupNode.name}` : "Selected group"}
        dataAsOf={summaryQuery.data?.data_as_of}
      />

      <KpiGrid
        totals={summaryQuery.data?.totals}
        comparison={summaryQuery.data?.comparison}
        isLoading={summaryQuery.isLoading}
        commitsCaption={`Across ${activeProjects} active ${activeProjects === 1 ? "repo" : "repos"} · ${activeDevs} ${activeDevs === 1 ? "developer" : "developers"}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-[#5e5f6a]">
          Stack activity charts and breakdown by:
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
            subtitle="Repositories in this group ranked by lines changed"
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
            subtitle="Total lines added and removed per developer in this group, stacked by repository"
            rows={developerRows}
            series={activeSeries}
            isLoading={breakdownQuery.isLoading}
            onCategoryClick={(entityId) => navigate(`/developers/${entityId}`)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <StackedCategoryChart
            title="Lines changed"
            subtitle="Total lines added and removed per repository in this group, stacked by developer"
            rows={projectRows}
            series={activeSeries}
            isLoading={breakdownQuery.isLoading}
            onCategoryClick={(entityId) => navigate(`/projects/${entityId}`)}
          />

          <ContributionList
            title="Developer contribution"
            subtitle="Contributors in this group ranked by lines changed"
            items={contributionItems}
            isLoading={summaryQuery.isLoading}
          />
        </div>
      )}

      <DailyActivityChart
        title="Code activity (Daily)"
        subtitle={
          stackBy === "project"
            ? "Lines changed in this group each day, stacked by repository"
            : "Lines changed in this group each day, stacked by developer"
        }
        from={filterParams.from}
        to={filterParams.to}
        days={dailyQuery.data?.days ?? []}
        series={activeSeries}
        isLoading={dailyQuery.isLoading}
      />

      {showWeekly && (
        <BucketedActivityChart
          title="Code activity (Weekly)"
          subtitle={
            stackBy === "project"
              ? "Lines changed in this group each week, stacked by repository"
              : "Lines changed in this group each week, stacked by developer"
          }
          buckets={weeklyBuckets}
          series={activeSeries}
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
              ? "Lines changed in this group by day of week, stacked by repository"
              : "Lines changed in this group by day of week, stacked by developer"
          }
          buckets={weekdayBuckets}
          series={activeSeries}
          isLoading={timeDistQuery.isLoading}
          emptyMessage="No weekday activity recorded for the selected filters."
          emptyBucketMessage="No commits recorded on this weekday."
        />

        <BucketedActivityChart
          title="Code activity (Hour)"
          subtitle={
            stackBy === "project"
              ? "Lines changed in this group by hour of day, stacked by repository"
              : "Lines changed in this group by hour of day, stacked by developer"
          }
          buckets={hourBuckets}
          series={activeSeries}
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
        showProject
      />

      {groupNode && (groupNode.children.length > 0 || activeMemberRepoRows.length > 0) && (
        <section className="surface-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] px-5 py-4">
            <div>
              <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
                Subgroups &amp; repositories
              </h2>
              <p className="mt-0.5 text-xs text-[#5e5f6a]">
                Search, sort, or click any active repository or nested subgroup to drill down
                further
              </p>
            </div>

            <div className="relative ml-auto w-full sm:w-[320px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search repositories"
                placeholder="Search repository name, path, or branch…"
                value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
                className="pr-9 pl-9"
              />
              {repoSearch && (
                <button
                  type="button"
                  aria-label="Clear repository search"
                  onClick={() => setRepoSearch("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {groupNode.children.length > 0 && (
            <div className="flex flex-wrap gap-2 border-b border-[#f0f1f8] bg-[#fafafe] px-5 py-3">
              {groupNode.children.map((child) => (
                <Link
                  key={child.key}
                  to={`/projects/groups/${child.key}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9d2f7] bg-white px-3 py-1.5 text-xs font-semibold text-[#191c21] transition-colors hover:border-[#4d15c9] hover:text-[#4d15c9]"
                >
                  <Folder className="h-3.5 w-3.5 text-[#4d15c9]" aria-hidden="true" />
                  <span>{child.name}</span>
                  <span className="rounded-full bg-[#f2f3ff] px-1.5 py-0.2 text-[10px] text-[#4d15c9] tabular-nums">
                    {child.trackedRepoCount}
                  </span>
                </Link>
              ))}
            </div>
          )}

          {memberRepoRows.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#5e5f6a]">
              {repoSearch.trim()
                ? `No repositories match "${repoSearch.trim()}".`
                : "No repositories recorded commits in the selected range."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                    <SortableTableHead
                      column="name"
                      label="Repository"
                      activeColumn={repoSortColumn}
                      direction={repoSortDir}
                      onSort={handleRepoSortChange}
                      align="left"
                      className="py-3 pr-3 pl-5"
                    />
                    <SortableTableHead
                      column="activeDevelopers"
                      label="Active devs"
                      activeColumn={repoSortColumn}
                      direction={repoSortDir}
                      onSort={handleRepoSortChange}
                      className="px-3 py-3"
                    />
                    <SortableTableHead
                      column="commits"
                      label="Commits"
                      activeColumn={repoSortColumn}
                      direction={repoSortDir}
                      onSort={handleRepoSortChange}
                      className="px-3 py-3"
                    />
                    <SortableTableHead
                      column="added"
                      label="Added"
                      activeColumn={repoSortColumn}
                      direction={repoSortDir}
                      onSort={handleRepoSortChange}
                      className="px-3 py-3"
                    />
                    <SortableTableHead
                      column="removed"
                      label="Removed"
                      activeColumn={repoSortColumn}
                      direction={repoSortDir}
                      onSort={handleRepoSortChange}
                      className="px-3 py-3"
                    />
                    <SortableTableHead
                      column="totalLines"
                      label="Total lines"
                      activeColumn={repoSortColumn}
                      direction={repoSortDir}
                      onSort={handleRepoSortChange}
                      className="py-3 pr-5 pl-3"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f1f8]">
                  {memberRepoRows.map((row) => (
                    <tr
                      key={row.project.id}
                      onClick={() => navigate(`/projects/${row.project.id}`)}
                      className="cursor-pointer transition-colors hover:bg-[#f8f8fd]"
                    >
                      <td className="py-3 pr-3 pl-5">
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
                      <td
                        className="px-3 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DeveloperAvatarStack
                          contributors={row.contributors}
                          fallbackCount={row.activeDevelopers}
                        />
                      </td>
                      <td className="px-3 py-3 text-right text-[#191c21] tabular-nums">
                        {formatNumber(row.commits)}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-[#0e6746] tabular-nums">
                        +{formatNumber(row.added)}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-[#93000a] tabular-nums">
                        −{formatNumber(row.removed)}
                      </td>
                      <td className="py-3 pr-5 pl-3 text-right font-bold text-[#191c21] tabular-nums">
                        {formatNumber(row.totalLines)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
              Recent commits
            </h2>
            <p className="mt-0.5 text-xs text-[#5e5f6a]">
              Search by commit message, SHA, branch, repository, or developer, or click any row for
              details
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
              placeholder="Search commits, SHA, repo, developer…"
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
          showProject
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

      <ProjectGroupExclusionDialog
        group={editingGroupRules}
        repositoryCount={groupNode?.trackedRepoCount ?? 0}
        onClose={() => setEditingGroupRules(null)}
        onSaved={(updated) => {
          setRulesBanner(
            `Saved file exclusion rules for ${updated.name} — recalculated ${formatNumber(updated.recalculated_commits)} indexed ${updated.recalculated_commits === 1 ? "commit" : "commits"} across ${formatNumber(updated.affected_projects)} ${updated.affected_projects === 1 ? "repository" : "repositories"} (${formatNumber(updated.updated_commits)} updated).`,
          );
        }}
      />
    </div>
  );
}
