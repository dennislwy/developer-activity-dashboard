import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Filter,
  Folder,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Layers,
  List,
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
import { useDevelopers, useProjectGroups, useProjects } from "@/hooks/useCatalog";
import { useAnalyticsBreakdown, useAnalyticsSummary } from "@/hooks/useAnalytics";
import { useUpdateProject } from "@/hooks/useIntegrations";
import { ApiError } from "@/lib/api";
import {
  aggregateGroupContributors,
  buildContributorsByProject,
} from "@/lib/contributors";
import {
  buildProjectGroupTree,
  formatShortGroupPath,
  resolveProjectGroupMeta,
  type ProjectGroupNode,
  type ProjectMetricsRow,
} from "@/lib/projectGroups";
import { cn, formatNumber, formatTimestampParts } from "@/lib/utils";
import type { Project } from "@/types/api";
import { FilterBar } from "@/components/filters/FilterBar";
import { DeveloperAvatarStack } from "@/components/reports/DeveloperAvatarStack";
import { ExportCsvButton } from "@/components/reports/ExportCsvButton";
import { KpiGrid } from "@/components/reports/KpiGrid";
import { SortableTableHead, type SortDirection } from "@/components/reports/SortableTableHead";
import {
  ProjectDeleteDialog,
  ProjectEditDialog,
} from "@/components/projects/ProjectLifecycleDialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

type ProjectSortColumn =
  | "name"
  | "activeDevelopers"
  | "commits"
  | "added"
  | "removed"
  | "totalLines"
  | "lastActivityAt";

type ComparisonViewMode = "grouped" | "flat";

const COMPARISON_PAGE_SIZE = 12;

function filterGroupTreeByQuery(
  nodes: ProjectGroupNode[],
  query: string,
): ProjectGroupNode[] {
  if (!query) {
    return nodes;
  }
  const results: ProjectGroupNode[] = [];
  for (const node of nodes) {
    const groupMatches =
      node.name.toLowerCase().includes(query) ||
      node.fullPath.toLowerCase().includes(query) ||
      node.shortPath.toLowerCase().includes(query);

    if (groupMatches) {
      results.push(node);
      continue;
    }

    const matchingDirect = node.directProjects.filter(
      (row) =>
        row.project.name.toLowerCase().includes(query) ||
        row.project.repository_path.toLowerCase().includes(query) ||
        row.project.default_branch.toLowerCase().includes(query) ||
        (row.project.description?.toLowerCase().includes(query) ?? false),
    );
    const matchingChildren = filterGroupTreeByQuery(node.children, query);

    if (matchingDirect.length > 0 || matchingChildren.length > 0) {
      results.push({
        ...node,
        directProjects: matchingDirect,
        children: matchingChildren,
      });
    }
  }
  return results;
}

function collectAllGroupKeys(nodes: ProjectGroupNode[]): string[] {
  const keys: string[] = [];
  for (const node of nodes) {
    keys.push(node.key);
    keys.push(...collectAllGroupKeys(node.children));
  }
  return keys;
}

function countSubgroups(node: ProjectGroupNode): number {
  return node.children.reduce((sum, child) => sum + 1 + countSubgroups(child), 0);
}

/**
 * Projects overview route displaying KPI totals, group or repository summary cards,
 * collapsible grouped / flat comparison table, and admin lifecycle actions.
 *
 * @returns Projects page wired to `/projects`, `/projects/groups`, and `/analytics/summary`.
 */
export function ProjectsPage() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { buildParams, getEffectiveProjectIds } = useFilters();
  const developersQuery = useDevelopers();
  const projectsQuery = useProjects(isAdmin);
  const projectGroupsQuery = useProjectGroups();
  const updateProject = useUpdateProject();

  const [showInactive, setShowInactive] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [tableSearch, setTableSearch] = useState("");
  const [sortColumn, setSortColumn] = useState<ProjectSortColumn>("totalLines");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [comparisonPage, setComparisonPage] = useState(1);
  const [userViewMode, setUserViewMode] = useState<ComparisonViewMode | null>(null);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());

  const developers = useMemo(() => developersQuery.data ?? [], [developersQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const syncedGroups = useMemo(() => projectGroupsQuery.data ?? [], [projectGroupsQuery.data]);
  const activeProjects = useMemo(
    () => projects.filter((project) => project.is_active),
    [projects],
  );
  const inactiveCount = projects.length - activeProjects.length;

  const filterParams = useMemo(
    () =>
      buildParams({
        allDeveloperIds: developers.map((d) => d.id),
        allProjectIds: activeProjects.map((p) => p.id),
      }),
    [buildParams, developers, activeProjects],
  );

  const summaryQuery = useAnalyticsSummary(filterParams);
  const breakdownQuery = useAnalyticsBreakdown(filterParams);

  const developersById = useMemo(
    () => Object.fromEntries(developers.map((d) => [d.id, d])),
    [developers],
  );

  const contributorsByProject = useMemo(
    () => buildContributorsByProject(breakdownQuery.data?.items ?? [], developersById),
    [breakdownQuery.data?.items, developersById],
  );

  const selectedProjectIds = useMemo(
    () => new Set(getEffectiveProjectIds(activeProjects.map((p) => p.id))),
    [getEffectiveProjectIds, activeProjects],
  );

  const projectRows = useMemo<ProjectMetricsRow[]>(() => {
    const summaryById = new Map(
      (summaryQuery.data?.projects ?? []).map((item) => [item.project_id, item]),
    );

    return projects
      .filter((project) =>
        project.is_active ? selectedProjectIds.has(project.id) : isAdmin && showInactive,
      )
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
      .sort(
        (a, b) =>
          Number(b.project.is_active) - Number(a.project.is_active) ||
          b.totalLines - a.totalLines ||
          a.project.name.localeCompare(b.project.name),
      );
  }, [projects, selectedProjectIds, isAdmin, showInactive, summaryQuery.data]);

  const visibleRows = useMemo(
    () => projectRows.filter((row) => row.commits > 0 || !row.project.is_active),
    [projectRows],
  );

  const groupTree = useMemo(
    () => buildProjectGroupTree(visibleRows, syncedGroups),
    [visibleRows, syncedGroups],
  );

  const hasMultipleGroups = groupTree.distinctGroupCount > 1;
  const selectedGroupNode = selectedGroupKey
    ? (groupTree.byKey.get(selectedGroupKey) ?? null)
    : null;

  // Automatically clear stale group filter if filters changed and that group has no rows.
  useEffect(() => {
    if (selectedGroupKey && !groupTree.byKey.has(selectedGroupKey)) {
      setSelectedGroupKey(null);
    }
  }, [selectedGroupKey, groupTree.byKey]);

  const effectiveViewMode: ComparisonViewMode = useMemo(() => {
    if (!hasMultipleGroups) {
      return "flat";
    }
    return userViewMode ?? "grouped";
  }, [hasMultipleGroups, userViewMode]);

  const groupCardNodes = useMemo(
    () => groupTree.roots.filter((node) => node.commits > 0),
    [groupTree.roots],
  );

  const projectCardRows = useMemo(() => {
    if (selectedGroupNode) {
      const allowed = new Set(selectedGroupNode.allProjectIds);
      return projectRows.filter((row) => row.commits > 0 && allowed.has(row.project.id));
    }
    return projectRows.filter((row) => row.commits > 0);
  }, [projectRows, selectedGroupNode]);

  const flatGroupOptions = useMemo(() => {
    const list: ProjectGroupNode[] = [];
    function walk(nodes: ProjectGroupNode[]) {
      for (const node of nodes) {
        list.push(node);
        walk(node.children);
      }
    }
    walk(groupTree.roots);
    return list;
  }, [groupTree.roots]);

  const scopedComparisonRows = useMemo(() => {
    if (!selectedGroupNode) {
      return visibleRows;
    }
    const allowed = new Set(selectedGroupNode.allProjectIds);
    return visibleRows.filter((row) => allowed.has(row.project.id));
  }, [visibleRows, selectedGroupNode]);

  const comparisonRows = useMemo(() => {
    const query = tableSearch.trim().toLowerCase();
    const filtered = query
      ? scopedComparisonRows.filter(
          (row) =>
            row.project.name.toLowerCase().includes(query) ||
            row.project.repository_path.toLowerCase().includes(query) ||
            row.project.default_branch.toLowerCase().includes(query) ||
            (row.project.description?.toLowerCase().includes(query) ?? false),
        )
      : scopedComparisonRows;

    const directionFactor = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortColumn) {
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
        case "lastActivityAt": {
          const aTime = a.lastActivityAt ? Date.parse(a.lastActivityAt) : -1;
          const bTime = b.lastActivityAt ? Date.parse(b.lastActivityAt) : -1;
          cmp = aTime - bTime;
          break;
        }
      }
      if (cmp !== 0) {
        return cmp * directionFactor;
      }
      return a.project.name.localeCompare(b.project.name);
    });
  }, [scopedComparisonRows, tableSearch, sortColumn, sortDirection]);

  const filteredTreeRoots = useMemo(() => {
    const baseRoots = selectedGroupNode ? [selectedGroupNode] : groupTree.roots;
    return filterGroupTreeByQuery(baseRoots, tableSearch.trim().toLowerCase());
  }, [groupTree.roots, selectedGroupNode, tableSearch]);

  const allTreeGroupKeys = useMemo(
    () => collectAllGroupKeys(filteredTreeRoots),
    [filteredTreeRoots],
  );
  const isAllExpanded =
    allTreeGroupKeys.length > 0 && allTreeGroupKeys.every((key) => expandedGroups.has(key));

  useEffect(() => {
    setComparisonPage(1);
  }, [
    tableSearch,
    sortColumn,
    sortDirection,
    showInactive,
    selectedGroupKey,
    filterParams.from,
    filterParams.to,
    filterParams.project_ids,
  ]);

  const totalComparisonPages = Math.max(1, Math.ceil(comparisonRows.length / COMPARISON_PAGE_SIZE));
  const safeComparisonPage = Math.min(comparisonPage, totalComparisonPages);
  const paginatedComparisonRows = useMemo(() => {
    const startIndex = (safeComparisonPage - 1) * COMPARISON_PAGE_SIZE;
    return comparisonRows.slice(startIndex, startIndex + COMPARISON_PAGE_SIZE);
  }, [comparisonRows, safeComparisonPage]);
  const comparisonRangeStart =
    comparisonRows.length === 0 ? 0 : (safeComparisonPage - 1) * COMPARISON_PAGE_SIZE + 1;
  const comparisonRangeEnd = Math.min(
    safeComparisonPage * COMPARISON_PAGE_SIZE,
    comparisonRows.length,
  );

  function handleSortColumn(column: ProjectSortColumn) {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(column);
      setSortDirection(column === "name" ? "asc" : "desc");
    }
  }

  function toggleGroupExpanded(key: string) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function handleToggleExpandAll() {
    if (isAllExpanded) {
      setExpandedGroups(new Set());
    } else {
      setExpandedGroups(new Set(allTreeGroupKeys));
    }
  }

  async function handleToggleActive(project: Project) {
    setTogglingId(project.id);
    setBanner(null);
    try {
      const updated = await updateProject.mutateAsync({
        id: project.id,
        payload: { is_active: !project.is_active },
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
    } finally {
      setTogglingId(null);
    }
  }

  function renderProjectTableRow(row: ProjectMetricsRow, indentDepth = 0) {
    const lastTs = row.lastActivityAt ? formatTimestampParts(row.lastActivityAt) : null;
    const isToggling = togglingId === row.project.id;
    const groupMeta = resolveProjectGroupMeta(row.project, syncedGroups, groupTree.commonRoot);
    const leftPaddingPx = indentDepth > 0 ? 20 + indentDepth * 24 : 20;

    return (
      <tr
        key={row.project.id}
        onClick={() => navigate(`/projects/${row.project.id}`)}
        className={cn(
          "cursor-pointer transition-colors hover:bg-[#f8f8fd]",
          !row.project.is_active && "opacity-75",
        )}
      >
        <td className="py-3.5 pr-3" style={{ paddingLeft: leftPaddingPx }}>
          <div className="flex items-center gap-2.5">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: row.project.color }}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#191c21]">{row.project.name}</span>
                {!row.project.is_active && (
                  <span className="rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a]">
                    Paused
                  </span>
                )}
                {row.project.archived && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a]">
                    <Archive className="h-2.5 w-2.5" aria-hidden="true" />
                    Archived
                  </span>
                )}
                {row.project.marked_for_deletion && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#ffdad6]/80 px-2 py-0.5 text-[10px] font-semibold text-[#93000a]">
                    <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                    Deletion scheduled
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#777886]">
                <span>{row.project.repository_path}</span>
                {indentDepth === 0 && hasMultipleGroups && (
                  <span className="rounded bg-[#f2f3ff] px-1.5 py-0.2 font-sans text-[10px] font-medium text-[#4d15c9]">
                    {groupMeta.shortPath}
                  </span>
                )}
              </div>
            </div>
          </div>
        </td>
        <td
          className="px-3 py-3.5 text-right"
          onClick={(e) => e.stopPropagation()}
        >
          <DeveloperAvatarStack
            contributors={contributorsByProject.get(row.project.id) ?? []}
            fallbackCount={row.activeDevelopers}
          />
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
        <td
          className={cn(
            "py-3.5 pl-3 text-right whitespace-nowrap text-[#5e5f6a] tabular-nums",
            isAdmin ? "pr-3" : "pr-5",
          )}
        >
          {lastTs ? (
            <div>
              <div className="text-xs font-medium text-[#191c21]">{lastTs.date}</div>
              <div className="text-[11px] text-[#777886]">{lastTs.time}</div>
            </div>
          ) : (
            <span className="text-xs text-[#777886]">—</span>
          )}
        </td>
        {isAdmin && (
          <td
            className="py-3.5 pr-5 pl-3 text-right whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="inline-flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Edit row ${row.project.name}`}
                onClick={() => setEditingProject(row.project)}
                className="h-7 px-2 text-xs text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isToggling}
                aria-label={`${row.project.is_active ? "Pause" : "Activate"} row ${row.project.name}`}
                onClick={() => handleToggleActive(row.project)}
                className="h-7 px-2 text-xs text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                {isToggling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : row.project.is_active ? (
                  <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Delete row ${row.project.name}`}
                onClick={() => setPendingDelete(row.project)}
                className="h-7 px-2 text-xs text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </td>
        )}
      </tr>
    );
  }

  function renderGroupTreeNodes(nodes: ProjectGroupNode[], visualDepth = 0) {
    const forceExpand = tableSearch.trim().length > 0;
    return nodes.map((node) => {
      const isExpanded = forceExpand || expandedGroups.has(node.key);
      const lastTs = node.lastActivityAt ? formatTimestampParts(node.lastActivityAt) : null;
      const subgroupCount = countSubgroups(node);
      const leftPaddingPx = 20 + visualDepth * 22;

      return (
        <Fragment key={node.key}>
          <tr
            onClick={() => toggleGroupExpanded(node.key)}
            className="cursor-pointer bg-[#fafafe] transition-colors hover:bg-[#f2f3ff]/70"
          >
            <td className="py-3 pr-3" style={{ paddingLeft: leftPaddingPx }}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.name}`}
                  aria-expanded={isExpanded}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleGroupExpanded(node.key);
                  }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#5e5f6a] hover:bg-[#e8e7fb] hover:text-[#4d15c9]"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                {isExpanded ? (
                  <FolderOpen className="h-4 w-4 shrink-0 text-[#4d15c9]" aria-hidden="true" />
                ) : (
                  <Folder className="h-4 w-4 shrink-0 text-[#4d15c9]" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/projects/groups/${node.key}`}
                      onClick={(e) => e.stopPropagation()}
                      className="font-bold text-[#191c21] hover:text-[#4d15c9] hover:underline"
                    >
                      {node.name}
                    </Link>
                    <span className="rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a] tabular-nums">
                      {node.activeRepoCount}/{node.trackedRepoCount}{" "}
                      {node.trackedRepoCount === 1 ? "repo" : "repos"}
                    </span>
                    {subgroupCount > 0 && (
                      <span className="rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[10px] font-semibold text-[#4d15c9] tabular-nums">
                        {subgroupCount} {subgroupCount === 1 ? "subgroup" : "subgroups"}
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-[#777886]">
                    {formatShortGroupPath(node.fullPath, groupTree.commonRoot)}
                  </div>
                </div>
              </div>
            </td>
            <td
              className="px-3 py-3 text-right"
              onClick={(e) => e.stopPropagation()}
            >
              <DeveloperAvatarStack
                contributors={aggregateGroupContributors(node.allProjectIds, contributorsByProject)}
              />
            </td>
            <td className="px-3 py-3 text-right font-semibold text-[#191c21] tabular-nums">
              {formatNumber(node.commits)}
            </td>
            <td className="px-3 py-3 text-right font-semibold text-[#0e6746] tabular-nums">
              +{formatNumber(node.added)}
            </td>
            <td className="px-3 py-3 text-right font-semibold text-[#93000a] tabular-nums">
              −{formatNumber(node.removed)}
            </td>
            <td className="px-3 py-3 text-right font-bold text-[#191c21] tabular-nums">
              {formatNumber(node.totalLines)}
            </td>
            <td
              className={cn(
                "py-3 pl-3 text-right whitespace-nowrap text-[#5e5f6a] tabular-nums",
                isAdmin ? "pr-3" : "pr-5",
              )}
            >
              {lastTs ? (
                <div>
                  <div className="text-xs font-medium text-[#191c21]">{lastTs.date}</div>
                  <div className="text-[11px] text-[#777886]">{lastTs.time}</div>
                </div>
              ) : (
                <span className="text-xs text-[#777886]">—</span>
              )}
            </td>
            {isAdmin && (
              <td
                className="py-3 pr-5 pl-3 text-right whitespace-nowrap"
                onClick={(e) => e.stopPropagation()}
              >
                <Link
                  to={`/projects/groups/${node.key}`}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#4d15c9] hover:bg-[#f2f3ff]"
                >
                  Inspect
                  <ChevronRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </td>
            )}
          </tr>

          {isExpanded && (
            <>
              {renderGroupTreeNodes(node.children, visualDepth + 1)}
              {node.directProjects.map((row) => renderProjectTableRow(row, visualDepth + 1))}
            </>
          )}
        </Fragment>
      );
    });
  }

  const loadError = projectsQuery.error ?? summaryQuery.error;
  const showGroupSummaryCards = hasMultipleGroups && !selectedGroupNode;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Projects</h1>
          <p className="mt-1 text-sm text-[#5e5f6a]">
            Inspect tracked groups, nested repositories, contributor coverage, and total lines
            changed.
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
              group_by: "project",
            }}
            fallbackFilename={`projects-summary-${filterParams.from}-to-${filterParams.to}.csv`}
          />
          {isAdmin && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowInactive((prev) => !prev)}
                className={cn(
                  "h-9 gap-1.5 text-xs",
                  showInactive && "border-[#c4b8f8] bg-[#f2f3ff] text-[#4d15c9]",
                )}
              >
                {showInactive ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {showInactive ? "Hide paused" : "Show paused"}
                {inactiveCount > 0 && (
                  <span className="rounded-full bg-[#e6e7f2] px-1.5 py-0.2 text-[10px] font-semibold text-[#191c21]">
                    {inactiveCount}
                  </span>
                )}
              </Button>

              <Button asChild size="sm" className="h-9 gap-1.5 text-xs">
                <Link to="/integrations">
                  <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Add repository
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>

      <FilterBar
        developers={developers}
        projects={activeProjects}
        dataAsOf={summaryQuery.data?.data_as_of}
      />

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

      {loadError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Failed to load project metrics: {loadError.message}</span>
        </div>
      )}

      <KpiGrid
        totals={summaryQuery.data?.totals}
        comparison={summaryQuery.data?.comparison}
        isLoading={summaryQuery.isLoading}
      />

      <section aria-label="Tracked projects">
        {projectsQuery.isLoading || summaryQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <div key={idx} className="surface-card p-5">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="mt-2 h-3.5 w-52" />
                <Skeleton className="mt-5 h-12 w-full rounded-lg" />
              </div>
            ))}
          </div>
        ) : showGroupSummaryCards ? (
          groupCardNodes.length === 0 ? (
            <div className="surface-card px-6 py-14 text-center text-sm text-[#5e5f6a]">
              {projectRows.length === 0
                ? "No projects match the current filter selection."
                : "No projects recorded commits in the selected range."}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[#191c21]">
                    Active product groups
                  </h2>
                  <p className="text-xs text-[#5e5f6a]">
                    Rolled-up activity by GitLab group. Open any group for charts and member
                    repositories.
                  </p>
                </div>
                <span className="rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-xs font-semibold text-[#4d15c9] tabular-nums">
                  {groupCardNodes.length} active{" "}
                  {groupCardNodes.length === 1 ? "group" : "groups"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {groupCardNodes.map((node) => {
                  const lastTs = node.lastActivityAt
                    ? formatTimestampParts(node.lastActivityAt)
                    : null;
                  const subgroupCount = countSubgroups(node);
                  const groupContributors = aggregateGroupContributors(
                    node.allProjectIds,
                    contributorsByProject,
                  );
                  return (
                    <article
                      key={node.key}
                      className="surface-card group flex flex-col justify-between transition-all hover:border-[#b9b2e6] hover:shadow-[0_8px_24px_rgba(77,21,201,0.08)]"
                    >
                      <Link
                        to={`/projects/groups/${node.key}`}
                        className="flex flex-1 flex-col justify-between p-5"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f2f3ff] text-[#4d15c9]">
                                <Folder className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <h3 className="truncate text-[15px] font-bold text-[#191c21] group-hover:text-[#4d15c9]">
                                  {node.name}
                                </h3>
                                <div className="truncate font-mono text-[11px] text-[#777886]">
                                  {node.shortPath}
                                </div>
                              </div>
                            </div>
                            <ChevronRight
                              className="h-4 w-4 shrink-0 text-[#777886] transition-transform group-hover:translate-x-0.5 group-hover:text-[#4d15c9]"
                              aria-hidden="true"
                            />
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a] tabular-nums">
                              {node.activeRepoCount}/{node.trackedRepoCount} active{" "}
                              {node.trackedRepoCount === 1 ? "repo" : "repos"}
                            </span>
                            {subgroupCount > 0 && (
                              <span className="rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[10px] font-semibold text-[#4d15c9] tabular-nums">
                                {subgroupCount} {subgroupCount === 1 ? "subgroup" : "subgroups"}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 border-t border-[#f0f1f8] pt-3.5">
                          <div className="flex items-baseline justify-between gap-2 tabular-nums">
                            <div>
                              <span className="text-xl font-bold text-[#191c21]">
                                {formatNumber(node.totalLines)}
                              </span>
                              <span className="ml-1.5 text-xs text-[#777886]">lines</span>
                            </div>
                            <div className="space-x-2 text-xs font-semibold">
                              <span className="text-[#0e6746]">+{formatNumber(node.added)}</span>
                              <span className="text-[#93000a]">−{formatNumber(node.removed)}</span>
                            </div>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5e5f6a]">
                            <div className="flex items-center gap-2">
                              <span>
                                {formatNumber(node.commits)}{" "}
                                {node.commits === 1 ? "commit" : "commits"}
                              </span>
                              {groupContributors.length > 0 && (
                                <DeveloperAvatarStack
                                  contributors={groupContributors}
                                  maxVisible={4}
                                  size="sm"
                                  interactive={false}
                                />
                              )}
                            </div>
                            <span className="text-[#777886] tabular-nums">
                              {lastTs ? `${lastTs.date} · ${lastTs.time}` : "No activity"}
                            </span>
                          </div>
                        </div>
                      </Link>

                      <div className="flex items-center justify-start gap-2 rounded-b-2xl border-t border-[#f0f1f8] bg-[#fafafe] px-4 py-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedGroupKey(node.key);
                            setExpandedGroups((prev) => new Set(prev).add(node.key));
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                        >
                          <Filter className="h-3 w-3" aria-hidden="true" />
                          Filter table
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )
        ) : projectCardRows.length === 0 ? (
          <div className="surface-card px-6 py-14 text-center text-sm text-[#5e5f6a]">
            {projectRows.length === 0
              ? "No projects match the current filter selection."
              : "No projects recorded commits in the selected range."}
          </div>
        ) : (
          <div className="space-y-3">
            {selectedGroupNode && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d9d2f7] bg-[#f8f8fd] px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-[#5e5f6a]">
                  <Folder className="h-3.5 w-3.5 text-[#4d15c9]" aria-hidden="true" />
                  <span>
                    Showing repositories in{" "}
                    <strong className="font-semibold text-[#191c21]">
                      {selectedGroupNode.name}
                    </strong>{" "}
                    <span className="font-mono text-[11px] text-[#777886]">
                      ({selectedGroupNode.shortPath})
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    to={`/projects/groups/${selectedGroupNode.key}`}
                    className="font-semibold text-[#4d15c9] hover:underline"
                  >
                    Open group page
                  </Link>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedGroupKey(null)}
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    All groups
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {projectCardRows.map((row) => {
                const lastTs = row.lastActivityAt
                  ? formatTimestampParts(row.lastActivityAt)
                  : null;
                const isToggling = togglingId === row.project.id;
                const projectContributors = contributorsByProject.get(row.project.id) ?? [];
                return (
                  <article
                    key={row.project.id}
                    className={cn(
                      "surface-card group flex flex-col justify-between transition-all hover:border-[#b9b2e6] hover:shadow-[0_8px_24px_rgba(77,21,201,0.08)]",
                      !row.project.is_active && "opacity-75",
                    )}
                  >
                    <Link
                      to={`/projects/${row.project.id}`}
                      className="flex flex-1 flex-col justify-between p-5"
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
                            {!row.project.is_active && (
                              <span className="shrink-0 rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a]">
                                Paused
                              </span>
                            )}
                            {row.project.marked_for_deletion && (
                              <span className="shrink-0 rounded-full bg-[#ffdad6]/80 px-2 py-0.5 text-[10px] font-semibold text-[#93000a]">
                                Deletion scheduled
                              </span>
                            )}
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

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5e5f6a]">
                          <div className="flex items-center gap-2">
                            <span>
                              {formatNumber(row.commits)}{" "}
                              {row.commits === 1 ? "commit" : "commits"}
                            </span>
                            {projectContributors.length > 0 ? (
                              <DeveloperAvatarStack
                                contributors={projectContributors}
                                maxVisible={4}
                                size="sm"
                                interactive={false}
                              />
                            ) : row.activeDevelopers > 0 ? (
                              <span>
                                · {row.activeDevelopers} active{" "}
                                {row.activeDevelopers === 1 ? "dev" : "devs"}
                              </span>
                            ) : null}
                          </div>
                          <span className="text-[#777886] tabular-nums">
                            {lastTs ? `${lastTs.date} · ${lastTs.time}` : "No activity"}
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
                          aria-label={`Edit ${row.project.name}`}
                          onClick={() => setEditingProject(row.project)}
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
                          aria-label={`${row.project.is_active ? "Pause" : "Activate"} ${row.project.name}`}
                          onClick={() => handleToggleActive(row.project)}
                          className="h-7 gap-1 px-2 text-xs text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                        >
                          {isToggling ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : row.project.is_active ? (
                            <PauseCircle className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <PlayCircle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {row.project.is_active ? "Pause" : "Activate"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${row.project.name}`}
                          onClick={() => setPendingDelete(row.project)}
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
          </div>
        )}
      </section>

      <section className="surface-card overflow-hidden">
        <div className="space-y-3 border-b border-[#eceef7] px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
                Project comparison
              </h2>
              <p className="mt-0.5 text-xs text-[#5e5f6a]">
                {effectiveViewMode === "grouped"
                  ? "Expand any group to inspect nested subgroups and member repositories, or switch to Flat to rank all repositories"
                  : "Search, sort, or click any repository row to inspect contributor breakdown and commit history"}
              </p>
            </div>

            <div className="relative ml-auto w-full sm:w-[320px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search projects"
                placeholder="Search project, group, path, or branch…"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                className="pr-9 pl-9"
              />
              {tableSearch && (
                <button
                  type="button"
                  aria-label="Clear project search"
                  onClick={() => setTableSearch("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {hasMultipleGroups && (
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Comparison view mode"
                className="inline-flex rounded-lg border border-[#d6d7e4] bg-[#f8f8fd] p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={effectiveViewMode === "grouped"}
                  onClick={() => setUserViewMode("grouped")}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors",
                    effectiveViewMode === "grouped"
                      ? "bg-white text-[#4d15c9] shadow-xs"
                      : "text-[#5e5f6a] hover:text-[#191c21]",
                  )}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Grouped
                </button>
                <button
                  type="button"
                  aria-pressed={effectiveViewMode === "flat"}
                  onClick={() => setUserViewMode("flat")}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors",
                    effectiveViewMode === "flat"
                      ? "bg-white text-[#4d15c9] shadow-xs"
                      : "text-[#5e5f6a] hover:text-[#191c21]",
                  )}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  Flat
                </button>
              </div>

              <Select
                aria-label="Filter by group"
                containerClassName="max-w-[240px]"
                value={selectedGroupKey ?? ""}
                onChange={(e) => setSelectedGroupKey(e.target.value || null)}
                className="font-medium"
              >
                <option value="">All groups ({groupTree.distinctGroupCount})</option>
                {flatGroupOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {`${"— ".repeat(Math.max(0, opt.depth))}${opt.name} (${opt.trackedRepoCount})`}
                  </option>
                ))}
              </Select>

              {effectiveViewMode === "grouped" && allTreeGroupKeys.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleToggleExpandAll}
                  className="h-9 px-2.5 text-xs"
                >
                  {isAllExpanded ? "Collapse all" : "Expand all"}
                </Button>
              )}
            </div>
          )}
        </div>

        {projectsQuery.isLoading || summaryQuery.isLoading ? (
          <div className="space-y-2.5 p-5">
            {Array.from({ length: 4 }, (_, idx) => (
              <Skeleton key={idx} className="h-10 w-full rounded-lg" />
            ))}
          </div>
        ) : effectiveViewMode === "grouped" ? (
          filteredTreeRoots.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#5e5f6a]">
              {tableSearch.trim()
                ? `No groups or projects match "${tableSearch.trim()}".`
                : projectRows.length === 0
                  ? "No projects to compare."
                  : "No projects recorded commits in the selected range."}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                      <th className="py-3 pr-3 pl-5">Group / Project</th>
                      <th className="px-3 py-3 text-right">Active devs</th>
                      <th className="px-3 py-3 text-right">Commits</th>
                      <th className="px-3 py-3 text-right">Added</th>
                      <th className="px-3 py-3 text-right">Removed</th>
                      <th className="px-3 py-3 text-right">Total lines</th>
                      <th className={cn("py-3 pl-3 text-right", isAdmin ? "pr-3" : "pr-5")}>
                        Last activity
                      </th>
                      {isAdmin && <th className="py-3 pr-5 pl-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0f1f8]">
                    {renderGroupTreeNodes(filteredTreeRoots, 0)}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eceef7] px-5 py-3 text-xs text-[#5e5f6a]">
                <span className="tabular-nums">
                  Showing{" "}
                  <strong className="font-semibold text-[#191c21]">
                    {formatNumber(filteredTreeRoots.length)}
                  </strong>{" "}
                  top-level {filteredTreeRoots.length === 1 ? "group" : "groups"} across{" "}
                  <strong className="font-semibold text-[#191c21]">
                    {formatNumber(comparisonRows.length)}
                  </strong>{" "}
                  {comparisonRows.length === 1 ? "project" : "projects"}
                </span>
              </div>
            </>
          )
        ) : comparisonRows.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#5e5f6a]">
            {tableSearch.trim()
              ? `No projects match "${tableSearch.trim()}".`
              : projectRows.length === 0
                ? "No projects to compare."
                : "No projects recorded commits in the selected range."}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                    <SortableTableHead
                      column="name"
                      label="Project"
                      activeColumn={sortColumn}
                      direction={sortDirection}
                      onSort={handleSortColumn}
                      align="left"
                      className="py-3 pr-3 pl-5"
                    />
                    <SortableTableHead
                      column="activeDevelopers"
                      label="Active devs"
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
                      className="px-3 py-3"
                    />
                    <SortableTableHead
                      column="lastActivityAt"
                      label="Last activity"
                      activeColumn={sortColumn}
                      direction={sortDirection}
                      onSort={handleSortColumn}
                      className={cn("py-3 pl-3", isAdmin ? "pr-3" : "pr-5")}
                    />
                    {isAdmin && <th className="py-3 pr-5 pl-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f1f8]">
                  {paginatedComparisonRows.map((row) => renderProjectTableRow(row, 0))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eceef7] px-5 py-3 text-xs text-[#5e5f6a]">
              <span className="tabular-nums">
                Showing{" "}
                <strong className="font-semibold text-[#191c21]">{comparisonRangeStart}</strong>–
                <strong className="font-semibold text-[#191c21]">{comparisonRangeEnd}</strong> of{" "}
                <strong className="font-semibold text-[#191c21]">
                  {formatNumber(comparisonRows.length)}
                </strong>{" "}
                {comparisonRows.length === 1 ? "project" : "projects"}
              </span>

              {totalComparisonPages > 1 && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={safeComparisonPage <= 1}
                    onClick={() => setComparisonPage(safeComparisonPage - 1)}
                    className="h-8 gap-1 px-2.5"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Previous
                  </Button>
                  <span className="px-1 font-medium text-[#191c21] tabular-nums">
                    Page {safeComparisonPage} of {totalComparisonPages}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={safeComparisonPage >= totalComparisonPages}
                    onClick={() => setComparisonPage(safeComparisonPage + 1)}
                    className="h-8 gap-1 px-2.5"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </section>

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
        onDeleted={(deleted) => {
          setBanner({
            tone: "success",
            text: `Deleted "${deleted.name}" and its ingested commit history.`,
          });
        }}
      />
    </div>
  );
}
