import type { Project, ProjectGroup } from "@/types/api";

/**
 * Single project combined with its aggregated metrics for the active filter scope.
 */
export interface ProjectMetricsRow {
  /** Tracked repository record. */
  project: Project;
  /** Lines added in the selected date window. */
  added: number;
  /** Lines removed in the selected date window. */
  removed: number;
  /** Combined lines added + removed. */
  totalLines: number;
  /** Commit count in the selected date window. */
  commits: number;
  /** Distinct contributing developers in this project. */
  activeDevelopers: number;
  /** ISO timestamp of the latest commit, or `null` when idle. */
  lastActivityAt: string | null;
}

/**
 * Hierarchical group node rolling up metrics across direct repositories and nested subgroups.
 */
export interface ProjectGroupNode {
  /** Stable route/lookup key (`g:<gitlab_group_id>` or `p:<full_path>`). */
  key: string;
  /** GitLab numeric group ID when matched to a synced group. */
  gitlabGroupId: number | null;
  /** Full slash-delimited namespace path (e.g. `gsftech/cloud/ecacentral`). */
  fullPath: string;
  /** Shortened path with any shared workspace root prefix stripped (e.g. `cloud / ecacentral`). */
  shortPath: string;
  /** Display name from GitLab groups or humanized path segment. */
  name: string;
  /** Optional GitLab group description. */
  description: string | null;
  /** Optional external GitLab group URL. */
  webUrl: string;
  /** Nesting depth within the displayed tree (0 for top-level product groups). */
  depth: number;
  /** Direct repositories whose immediate namespace is this group. */
  directProjects: ProjectMetricsRow[];
  /** Nested child subgroups ordered by total lines descending, then name. */
  children: ProjectGroupNode[];
  /** All tracked project IDs in this group and all nested subgroups. */
  allProjectIds: string[];
  /** Active project IDs in this group and all nested subgroups. */
  activeProjectIds: string[];
  /** Rolled-up lines added across direct and descendant repositories. */
  added: number;
  /** Rolled-up lines removed across direct and descendant repositories. */
  removed: number;
  /** Rolled-up total lines changed across direct and descendant repositories. */
  totalLines: number;
  /** Rolled-up commit count across direct and descendant repositories. */
  commits: number;
  /** Count of repositories in this subtree that recorded commits in range. */
  activeRepoCount: number;
  /** Total tracked repositories in this subtree. */
  trackedRepoCount: number;
  /** Maximum active-developer count observed across member repos (lower bound). */
  maxProjectDevelopers: number;
  /** Most recent commit timestamp across all member repositories. */
  lastActivityAt: string | null;
}

/**
 * Extracts the namespace/group path from a project's `repository_path` (prefix before the last `/`).
 *
 * @param repositoryPath - Full repository path (for example `gsftech/cloud/ecacentral/core`).
 * @returns Group path (for example `gsftech/cloud/ecacentral`), or `"ungrouped"` when flat.
 */
export function extractNamespacePath(repositoryPath: string): string {
  const cleaned = repositoryPath.trim().replace(/^\/+|\/+$/g, "");
  const lastSlash = cleaned.lastIndexOf("/");
  if (lastSlash <= 0) {
    return "ungrouped";
  }
  return cleaned.slice(0, lastSlash);
}

/**
 * Formats a fallback human-readable name from a raw group slug segment.
 *
 * @param segment - Single path segment such as `unified-security-platform`.
 * @returns Title-cased label when lowercased slug, otherwise preserves original casing.
 */
export function humanizeGroupSegment(segment: string): string {
  if (!segment) {
    return "Ungrouped";
  }
  if (segment !== segment.toLowerCase()) {
    return segment;
  }
  return segment
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Detects a single shared top-level root segment (such as `gsftech`) across all group paths
 * when there are subgroups beneath it.
 *
 * @param paths - Full namespace paths present in the workspace.
 * @returns Common root segment to strip from compact badges, or `null` when paths have multiple roots.
 */
export function findCommonRootSegment(paths: string[]): string | null {
  const nonEmpty = paths.filter((p) => p && p !== "ungrouped");
  if (nonEmpty.length === 0) {
    return null;
  }
  const firstRoot = nonEmpty[0].split("/")[0];
  if (!firstRoot) {
    return null;
  }
  const allShareRoot = nonEmpty.every(
    (p) => p === firstRoot || p.toLowerCase().startsWith(`${firstRoot.toLowerCase()}/`),
  );
  const hasNested = nonEmpty.some((p) => p.includes("/"));
  return allShareRoot && hasNested ? firstRoot : null;
}

/**
 * Formats a full group path into a compact display breadcrumb by stripping an optional common root.
 *
 * @param fullPath - Full slash-delimited group path.
 * @param commonRoot - Optional common workspace root segment (e.g. `gsftech`).
 * @returns Formatted short path such as `cloud / ecacentral`.
 */
export function formatShortGroupPath(fullPath: string, commonRoot: string | null): string {
  if (!fullPath || fullPath === "ungrouped") {
    return "Other repositories";
  }
  let trimmed = fullPath;
  if (commonRoot) {
    const prefix = `${commonRoot.toLowerCase()}/`;
    if (trimmed.toLowerCase().startsWith(prefix)) {
      trimmed = trimmed.slice(prefix.length);
    }
  }
  return trimmed.split("/").join(" / ");
}

/**
 * Builds an encoded route key for a group node.
 *
 * @param gitlabGroupId - Numeric GitLab group ID when available.
 * @param fullPath - Full group namespace path.
 * @returns URL-safe key consumed by `/projects/groups/:groupKey`.
 */
export function buildGroupRouteKey(gitlabGroupId: number | null, fullPath: string): string {
  if (gitlabGroupId !== null) {
    return `g-${gitlabGroupId}`;
  }
  return `p-${encodeURIComponent(fullPath)}`;
}

/**
 * Resolves the display label and full path for a project's immediate group.
 *
 * @param project - Tracked project record.
 * @param syncedGroups - Cached GitLab groups from `GET /api/v1/projects/groups`.
 * @param commonRoot - Optional shared root segment to strip in compact labels.
 * @returns Immediate group `fullPath`, `shortPath`, and display `name`.
 */
export function resolveProjectGroupMeta(
  project: Project,
  syncedGroups: ProjectGroup[],
  commonRoot: string | null,
): { fullPath: string; shortPath: string; name: string; key: string } {
  const pathFromRepo = extractNamespacePath(project.repository_path);
  const matched =
    (project.gitlab_group_id != null
      ? syncedGroups.find(
          (g) =>
            g.connection_id === project.connection_id &&
            g.gitlab_group_id === project.gitlab_group_id,
        )
      : undefined) ??
    syncedGroups.find(
      (g) => typeof g.full_path === "string" && g.full_path.toLowerCase() === pathFromRepo.toLowerCase(),
    );

  const fullPath = matched?.full_path ?? pathFromRepo;
  const lastSegment = fullPath.split("/").pop() ?? fullPath;
  const name = matched?.name ?? humanizeGroupSegment(lastSegment);
  const shortPath = formatShortGroupPath(fullPath, commonRoot);
  const key = buildGroupRouteKey(matched?.gitlab_group_id ?? project.gitlab_group_id ?? null, fullPath);
  return { fullPath, shortPath, name, key };
}

/**
 * Result returned by `buildProjectGroupTree`.
 */
export interface ProjectGroupTreeResult {
  /** Top-level product group nodes (auto-unwraps a pure single root container such as `gsftech`). */
  roots: ProjectGroupNode[];
  /** Flat index of every group node in the tree keyed by `node.key`. */
  byKey: Map<string, ProjectGroupNode>;
  /** Flat index of every group node keyed by lowercased `fullPath`. */
  byPath: Map<string, ProjectGroupNode>;
  /** Shared root segment stripped from compact group badges, if any. */
  commonRoot: string | null;
  /** Number of distinct leaf/active groups containing at least one project. */
  distinctGroupCount: number;
}

interface MutableGroupNode {
  key: string;
  gitlabGroupId: number | null;
  fullPath: string;
  name: string;
  description: string | null;
  webUrl: string;
  directProjects: ProjectMetricsRow[];
  childrenMap: Map<string, MutableGroupNode>;
}

/**
 * Constructs a nested group hierarchy rolling up project metrics across groups and subgroups.
 *
 * @remarks
 * Uses synced `gitlab_groups` metadata when present for official display names and numeric IDs,
 * and falls back seamlessly to `project.repository_path` segments for personal namespaces or
 * workspaces that have not run a group metadata sync yet.
 *
 * @param rows - Project rows with active-range metrics.
 * @param syncedGroups - Synced GitLab groups from `GET /api/v1/projects/groups`.
 * @returns Nested group tree, lookup maps, and common root segment.
 */
export function buildProjectGroupTree(
  rows: ProjectMetricsRow[],
  syncedGroups: ProjectGroup[],
): ProjectGroupTreeResult {
  const groupByPath = new Map<string, ProjectGroup>();
  const groupByConnAndId = new Map<string, ProjectGroup>();
  for (const g of syncedGroups) {
    if (typeof g.full_path !== "string") {
      continue;
    }
    groupByPath.set(g.full_path.toLowerCase(), g);
    groupByConnAndId.set(`${g.connection_id}:${g.gitlab_group_id}`, g);
  }

  const projectPaths = rows.map((row) => extractNamespacePath(row.project.repository_path));
  const commonRoot = findCommonRootSegment(projectPaths);

  const topLevelMap = new Map<string, MutableGroupNode>();
  const nodeByLowerPath = new Map<string, MutableGroupNode>();

  function ensureNode(fullPath: string, directGroupMatch?: ProjectGroup): MutableGroupNode {
    const lower = fullPath.toLowerCase();
    const existing = nodeByLowerPath.get(lower);
    if (existing) {
      return existing;
    }

    const segments = fullPath.split("/").filter(Boolean);
    const parentPath = segments.length > 1 ? segments.slice(0, -1).join("/") : null;
    const synced = directGroupMatch ?? groupByPath.get(lower);
    const lastSeg = segments[segments.length - 1] ?? fullPath;

    const created: MutableGroupNode = {
      key: buildGroupRouteKey(synced?.gitlab_group_id ?? null, synced?.full_path ?? fullPath),
      gitlabGroupId: synced?.gitlab_group_id ?? null,
      fullPath: synced?.full_path ?? fullPath,
      name: synced?.name ?? humanizeGroupSegment(lastSeg),
      description: synced?.description ?? null,
      webUrl: synced?.web_url ?? "",
      directProjects: [],
      childrenMap: new Map(),
    };
    nodeByLowerPath.set(lower, created);

    if (parentPath) {
      const parent = ensureNode(parentPath);
      parent.childrenMap.set(lower, created);
    } else {
      topLevelMap.set(lower, created);
    }

    return created;
  }

  const distinctLeafPaths = new Set<string>();
  for (const row of rows) {
    const rawNs = extractNamespacePath(row.project.repository_path);
    const directMatch =
      row.project.gitlab_group_id != null
        ? groupByConnAndId.get(`${row.project.connection_id}:${row.project.gitlab_group_id}`)
        : groupByPath.get(rawNs.toLowerCase());
    const effectivePath = directMatch?.full_path ?? rawNs;
    distinctLeafPaths.add(effectivePath.toLowerCase());
    const node = ensureNode(effectivePath, directMatch);
    node.directProjects.push(row);
  }

  const byKey = new Map<string, ProjectGroupNode>();
  const byPath = new Map<string, ProjectGroupNode>();

  function finalize(node: MutableGroupNode, depth: number): ProjectGroupNode {
    const children = Array.from(node.childrenMap.values())
      .map((child) => finalize(child, depth + 1))
      .sort((a, b) => b.totalLines - a.totalLines || a.name.localeCompare(b.name));

    const directSorted = [...node.directProjects].sort(
      (a, b) =>
        Number(b.project.is_active) - Number(a.project.is_active) ||
        b.totalLines - a.totalLines ||
        a.project.name.localeCompare(b.project.name),
    );

    let added = 0;
    let removed = 0;
    let totalLines = 0;
    let commits = 0;
    let activeRepoCount = 0;
    let trackedRepoCount = 0;
    let maxProjectDevelopers = 0;
    let lastActivityAt: string | null = null;
    const allProjectIds: string[] = [];
    const activeProjectIds: string[] = [];

    for (const r of directSorted) {
      added += r.added;
      removed += r.removed;
      totalLines += r.totalLines;
      commits += r.commits;
      trackedRepoCount += 1;
      if (r.commits > 0) {
        activeRepoCount += 1;
      }
      if (r.activeDevelopers > maxProjectDevelopers) {
        maxProjectDevelopers = r.activeDevelopers;
      }
      if (r.lastActivityAt && (!lastActivityAt || r.lastActivityAt > lastActivityAt)) {
        lastActivityAt = r.lastActivityAt;
      }
      allProjectIds.push(r.project.id);
      if (r.project.is_active) {
        activeProjectIds.push(r.project.id);
      }
    }

    for (const child of children) {
      added += child.added;
      removed += child.removed;
      totalLines += child.totalLines;
      commits += child.commits;
      activeRepoCount += child.activeRepoCount;
      trackedRepoCount += child.trackedRepoCount;
      if (child.maxProjectDevelopers > maxProjectDevelopers) {
        maxProjectDevelopers = child.maxProjectDevelopers;
      }
      if (
        child.lastActivityAt &&
        (!lastActivityAt || child.lastActivityAt > lastActivityAt)
      ) {
        lastActivityAt = child.lastActivityAt;
      }
      allProjectIds.push(...child.allProjectIds);
      activeProjectIds.push(...child.activeProjectIds);
    }

    const built: ProjectGroupNode = {
      key: node.key,
      gitlabGroupId: node.gitlabGroupId,
      fullPath: node.fullPath,
      shortPath: formatShortGroupPath(node.fullPath, commonRoot),
      name: node.name,
      description: node.description,
      webUrl: node.webUrl,
      depth,
      directProjects: directSorted,
      children,
      allProjectIds,
      activeProjectIds,
      added,
      removed,
      totalLines,
      commits,
      activeRepoCount,
      trackedRepoCount,
      maxProjectDevelopers,
      lastActivityAt,
    };

    byKey.set(built.key, built);
    byPath.set(built.fullPath.toLowerCase(), built);
    return built;
  }

  let rawRoots = Array.from(topLevelMap.values());
  // Unwrap a pure root container (e.g. `gsftech` with 0 direct repos) so product groups sit at depth 0.
  if (rawRoots.length === 1 && rawRoots[0].directProjects.length === 0 && rawRoots[0].childrenMap.size > 0) {
    const rootNode = finalize(rawRoots[0], -1);
    rawRoots = Array.from(rawRoots[0].childrenMap.values());
    const roots = rootNode.children;
    return {
      roots,
      byKey,
      byPath,
      commonRoot,
      distinctGroupCount: distinctLeafPaths.size,
    };
  }

  const roots = rawRoots
    .map((r) => finalize(r, 0))
    .sort((a, b) => b.totalLines - a.totalLines || a.name.localeCompare(b.name));

  return {
    roots,
    byKey,
    byPath,
    commonRoot,
    distinctGroupCount: distinctLeafPaths.size,
  };
}

/**
 * Builds the ancestor breadcrumb chain for a group node inside `byPath`.
 *
 * @param node - Target group node.
 * @param byPath - Lookup map returned by `buildProjectGroupTree`.
 * @param commonRoot - Optional workspace root segment to exclude from redundant leading crumb.
 * @returns Ordered ancestor nodes ending with `node`.
 */
export function getGroupBreadcrumbs(
  node: ProjectGroupNode,
  byPath: Map<string, ProjectGroupNode>,
  commonRoot: string | null,
): ProjectGroupNode[] {
  const segments = node.fullPath.split("/").filter(Boolean);
  const crumbs: ProjectGroupNode[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const partial = segments.slice(0, i + 1).join("/");
    if (commonRoot && i === 0 && partial.toLowerCase() === commonRoot.toLowerCase() && segments.length > 1) {
      continue;
    }
    const found = byPath.get(partial.toLowerCase());
    if (found) {
      crumbs.push(found);
    }
  }
  return crumbs.length > 0 ? crumbs : [node];
}
