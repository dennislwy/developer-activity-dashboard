import {
  extractNamespacePath,
  findCommonRootSegment,
  formatShortGroupPath,
  humanizeGroupSegment,
} from "@/lib/projectGroups";
import type { GitLabDiscoveredGroup, GitLabDiscoveredProject, Project } from "@/types/api";

/**
 * Leaf repository entry inside the unified GitLab discovery tree.
 */
export interface DiscoveryRepoItem {
  /** Raw discovered GitLab project metadata. */
  repo: GitLabDiscoveredProject;
  /** Matching locally tracked project record if already tracked. */
  trackedProject: Project | undefined;
  /** Whether this repository is currently tracked locally. */
  isTracked: boolean;
  /** Whether this repository is archived or scheduled for deletion in GitLab. */
  isInactive: boolean;
}

/**
 * Hierarchical group/subgroup node inside the unified GitLab discovery tree.
 */
export interface DiscoveryGroupNode {
  /** Stable tree node key (`g:<gitlab_group_id>` or `p:<full_path>`). */
  key: string;
  /** GitLab numeric group ID when matched to a discovered GitLab group (`null` for virtual fallback nodes). */
  gitlabGroupId: number | null;
  /** Display name for the group or subgroup. */
  name: string;
  /** Full slash-delimited GitLab namespace path (e.g. `gsftech/gsf/aspnetcore`). */
  fullPath: string;
  /** Shortened path with any single shared workspace root stripped (e.g. `gsf / aspnetcore`). */
  shortPath: string;
  /** Original discovered group metadata when backed by a real GitLab group. */
  group: GitLabDiscoveredGroup | null;
  /** Nested child subgroups ordered alphabetically by name. */
  children: DiscoveryGroupNode[];
  /** Direct leaf repositories visible in this node after active filters. */
  directRepos: DiscoveryRepoItem[];
  /** Count of tracked eligible direct repositories (respecting `skipInactiveRemote`). */
  trackedDirectCount: number;
  /** Count of total eligible direct repositories (respecting `skipInactiveRemote`). */
  totalDirectCount: number;
  /** Count of tracked eligible repositories across this node and all nested subgroups. */
  trackedAllCount: number;
  /** Count of total eligible repositories across this node and all nested subgroups. */
  totalAllCount: number;
  /** Total count of nested subgroups underneath this node. */
  subgroupCount: number;
  /** Count of archived/deletion-scheduled repositories in this group subtree (before skipping). */
  inactiveCount: number;
  /** Fallback backend tracked count used when `/projects` does not include repos for this group. */
  fallbackTrackedCount: number;
}

/**
 * Filter and display options for `buildGitLabDiscoveryTree`.
 */
export interface BuildGitLabDiscoveryTreeOptions {
  /** Currently selected GitLab connection ID. */
  connectionId: string | null;
  /** Discovered GitLab groups from `GET /integrations/gitlab/{id}/groups`. */
  groups: GitLabDiscoveredGroup[];
  /** Discovered GitLab projects from `GET /integrations/gitlab/{id}/projects`. */
  projects: GitLabDiscoveredProject[];
  /** Map of `${connection_id}:${gitlab_project_id}` -> locally tracked project. */
  trackedByGitLabId: Map<string, Project>;
  /** Free-text search query matching group name/path or repository name/path/branch. */
  search: string;
  /** Whether group bulk-tracking counts include nested subgroups (`true`) or direct repos only (`false`). */
  includeSubgroups: boolean;
  /** Whether archived and deletion-scheduled repositories are excluded from eligible counts and hidden. */
  skipInactiveRemote: boolean;
  /** Whether already-tracked repositories and fully tracked groups are hidden. */
  hideTracked: boolean;
}

/**
 * Output of `buildGitLabDiscoveryTree` including rendered nodes and returned/visible counts.
 */
export interface GitLabDiscoveryTreeResult {
  /** Top-level tree nodes to render. */
  nodes: DiscoveryGroupNode[];
  /** Total GitLab groups returned by discovery (excluding an unwrapped single workspace root if any). */
  totalGroupCount: number;
  /** Total GitLab repositories returned by discovery. */
  totalRepoCount: number;
  /** Number of group/subgroup nodes currently visible in `nodes`. */
  visibleGroupCount: number;
  /** Number of leaf repositories currently visible across `nodes`. */
  visibleRepoCount: number;
  /** Keys of all expandable group nodes currently visible in `nodes`. */
  allVisibleGroupKeys: string[];
}

interface MutableDiscoveryNode {
  key: string;
  gitlabGroupId: number | null;
  name: string;
  fullPath: string;
  group: GitLabDiscoveredGroup | null;
  childrenMap: Map<string, MutableDiscoveryNode>;
  allDirectRepos: DiscoveryRepoItem[];
}

function sortByName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

function repoMatchesQuery(item: DiscoveryRepoItem, query: string): boolean {
  return (
    item.repo.name.toLowerCase().includes(query) ||
    item.repo.repository_path.toLowerCase().includes(query) ||
    item.repo.default_branch.toLowerCase().includes(query)
  );
}

function groupMatchesQuery(node: MutableDiscoveryNode, query: string): boolean {
  return (
    node.name.toLowerCase().includes(query) ||
    node.fullPath.toLowerCase().includes(query)
  );
}

function countTreeNodes(nodes: DiscoveryGroupNode[]): {
  groups: number;
  repos: number;
  keys: string[];
} {
  let groups = 0;
  let repos = 0;
  const keys: string[] = [];

  function walk(list: DiscoveryGroupNode[]) {
    for (const node of list) {
      groups += 1;
      repos += node.directRepos.length;
      if (node.children.length > 0 || node.directRepos.length > 0) {
        keys.push(node.key);
      }
      walk(node.children);
    }
  }

  walk(nodes);
  return { groups, repos, keys };
}

/**
 * Builds a unified collapsible tree of discovered GitLab groups, nested subgroups, and leaf
 * repositories with live search, archived/deletion filtering, hide-tracked filtering, and totals.
 *
 * @param options - Discovered groups, discovered projects, local tracking lookup, and active filters.
 * @returns Filtered hierarchical tree plus total and visible group/repository counts.
 */
export function buildGitLabDiscoveryTree(
  options: BuildGitLabDiscoveryTreeOptions,
): GitLabDiscoveryTreeResult {
  const {
    connectionId,
    groups,
    projects,
    trackedByGitLabId,
    search,
    includeSubgroups,
    skipInactiveRemote,
    hideTracked,
  } = options;

  const query = search.trim().toLowerCase();
  const groupById = new Map<number, GitLabDiscoveredGroup>();
  const groupByLowerPath = new Map<string, GitLabDiscoveredGroup>();

  for (const g of groups) {
    groupById.set(g.gitlab_group_id, g);
    groupByLowerPath.set(g.full_path.toLowerCase(), g);
  }

  const nodeByLowerPath = new Map<string, MutableDiscoveryNode>();
  const topLevelMap = new Map<string, MutableDiscoveryNode>();

  function ensureNode(
    fullPath: string,
    directGroup?: GitLabDiscoveredGroup,
  ): MutableDiscoveryNode {
    const lower = fullPath.toLowerCase();
    const existing = nodeByLowerPath.get(lower);
    if (existing) {
      if (!existing.group && directGroup) {
        existing.group = directGroup;
        existing.gitlabGroupId = directGroup.gitlab_group_id;
        existing.name = directGroup.name;
        existing.key = `g:${directGroup.gitlab_group_id}`;
      }
      return existing;
    }

    const matchedGroup = directGroup ?? groupByLowerPath.get(lower) ?? null;
    const segments = fullPath.split("/").filter(Boolean);
    const lastSeg = segments[segments.length - 1] ?? fullPath;
    const parentPath = segments.length > 1 ? segments.slice(0, -1).join("/") : null;

    const created: MutableDiscoveryNode = {
      key: matchedGroup ? `g:${matchedGroup.gitlab_group_id}` : `p:${lower}`,
      gitlabGroupId: matchedGroup?.gitlab_group_id ?? null,
      name: matchedGroup?.name ?? humanizeGroupSegment(lastSeg),
      fullPath: matchedGroup?.full_path ?? fullPath,
      group: matchedGroup,
      childrenMap: new Map(),
      allDirectRepos: [],
    };
    nodeByLowerPath.set(lower, created);

    // Prefer explicit GitLab parent_gitlab_group_id when available, else namespace hierarchy.
    const parentGroup =
      matchedGroup?.parent_gitlab_group_id != null
        ? groupById.get(matchedGroup.parent_gitlab_group_id)
        : undefined;
    const resolvedParentPath = parentGroup?.full_path ?? parentPath;

    if (resolvedParentPath) {
      const parent = ensureNode(resolvedParentPath, parentGroup);
      parent.childrenMap.set(lower, created);
    } else {
      topLevelMap.set(lower, created);
    }

    return created;
  }

  // Register every discovered GitLab group so empty or >1,000-repo groups remain visible.
  for (const g of groups) {
    ensureNode(g.full_path, g);
  }

  // Attach every discovered GitLab repository to its immediate group/namespace node.
  for (const repo of projects) {
    const trackedProject = connectionId
      ? trackedByGitLabId.get(`${connectionId}:${repo.gitlab_project_id}`)
      : undefined;
    const isTracked = repo.already_tracked || Boolean(trackedProject);
    const isInactive = Boolean(repo.archived || repo.marked_for_deletion);

    const matchedGroup =
      repo.gitlab_group_id != null ? groupById.get(repo.gitlab_group_id) : undefined;
    const namespacePath = matchedGroup?.full_path ?? extractNamespacePath(repo.repository_path);
    const node = ensureNode(namespacePath, matchedGroup);
    node.allDirectRepos.push({
      repo,
      trackedProject,
      isTracked,
      isInactive,
    });
  }

  // Compute common workspace root (e.g. `gsftech`) to unwrap a single container root cleanly.
  const allPaths = Array.from(nodeByLowerPath.values()).map((n) => n.fullPath);
  const commonRoot = findCommonRootSegment(allPaths);

  let rootCandidates = Array.from(topLevelMap.values());
  let unwrappedSingleRoot = false;
  if (
    rootCandidates.length === 1 &&
    rootCandidates[0].allDirectRepos.length === 0 &&
    rootCandidates[0].childrenMap.size > 0
  ) {
    rootCandidates = Array.from(rootCandidates[0].childrenMap.values());
    unwrappedSingleRoot = true;
  }

  function finalizeNode(
    node: MutableDiscoveryNode,
    ancestorMatchedSearch: boolean,
  ): DiscoveryGroupNode | null {
    const selfMatchedSearch = query.length === 0 || groupMatchesQuery(node, query);
    const branchMatchedSearch = ancestorMatchedSearch || selfMatchedSearch;

    // 1. Compute eligible direct repos (after skipInactiveRemote) for accurate tracked/total ratios.
    let inactiveDirectCount = 0;
    const eligibleDirectRepos: DiscoveryRepoItem[] = [];
    for (const item of node.allDirectRepos) {
      if (item.isInactive) {
        inactiveDirectCount += 1;
        if (skipInactiveRemote) {
          continue;
        }
      }
      eligibleDirectRepos.push(item);
    }
    eligibleDirectRepos.sort((a, b) => sortByName(a.repo, b.repo));

    const trackedDirectCount = eligibleDirectRepos.filter((item) => item.isTracked).length;
    const totalDirectCount = eligibleDirectRepos.length;

    // 2. Recurse into child subgroups.
    const sortedChildren = Array.from(node.childrenMap.values()).sort(sortByName);
    const allChildResults: Array<{
      rendered: DiscoveryGroupNode | null;
      trackedAll: number;
      totalAll: number;
      subgroups: number;
      inactiveAll: number;
    }> = [];

    for (const child of sortedChildren) {
      const stats = computeRawSubtreeStats(child);
      const rendered = finalizeNode(child, branchMatchedSearch);
      allChildResults.push({
        rendered,
        trackedAll: stats.trackedAll,
        totalAll: stats.totalAll,
        subgroups: stats.subgroups,
        inactiveAll: stats.inactiveAll,
      });
    }

    const visibleChildren = allChildResults
      .map((entry) => entry.rendered)
      .filter((entry): entry is DiscoveryGroupNode => entry !== null);

    const trackedAllCount =
      trackedDirectCount + allChildResults.reduce((sum, entry) => sum + entry.trackedAll, 0);
    const totalAllCount =
      totalDirectCount + allChildResults.reduce((sum, entry) => sum + entry.totalAll, 0);
    const subgroupCount = allChildResults.reduce((sum, entry) => sum + 1 + entry.subgroups, 0);
    const inactiveCount =
      inactiveDirectCount + allChildResults.reduce((sum, entry) => sum + entry.inactiveAll, 0);

    // 3. Determine visible leaf repos after search and hideTracked filters.
    const visibleDirectRepos = eligibleDirectRepos.filter((item) => {
      if (hideTracked && item.isTracked) {
        return false;
      }
      if (query.length > 0 && !branchMatchedSearch && !repoMatchesQuery(item, query)) {
        return false;
      }
      return true;
    });

    // 4. Determine whether this group node itself stays visible.
    const fallbackTrackedCount = node.group?.tracked_project_count ?? 0;
    const scopeTracked = includeSubgroups ? trackedAllCount : trackedDirectCount;
    const scopeTotal = includeSubgroups ? totalAllCount : totalDirectCount;
    const isFullyTracked =
      scopeTotal > 0 ? scopeTracked >= scopeTotal : fallbackTrackedCount > 0;

    if (query.length > 0) {
      const hasMatchingDescendant = visibleChildren.length > 0 || visibleDirectRepos.length > 0;
      if (!branchMatchedSearch && !hasMatchingDescendant) {
        return null;
      }
    }

    if (hideTracked) {
      // Hide groups that have no visible untracked repos or children AND are already fully tracked.
      const hasVisibleUntrackedContent =
        visibleDirectRepos.length > 0 || visibleChildren.length > 0;
      if (!hasVisibleUntrackedContent && isFullyTracked) {
        return null;
      }
      // Also hide empty groups when skipInactiveRemote eliminated all their repos and none are left.
      if (!hasVisibleUntrackedContent && scopeTotal === 0 && totalAllCount === 0 && inactiveCount > 0) {
        return null;
      }
    }

    return {
      key: node.key,
      gitlabGroupId: node.gitlabGroupId,
      name: node.name,
      fullPath: node.fullPath,
      shortPath: formatShortGroupPath(node.fullPath, commonRoot),
      group: node.group,
      children: visibleChildren,
      directRepos: visibleDirectRepos,
      trackedDirectCount,
      totalDirectCount,
      trackedAllCount,
      totalAllCount,
      subgroupCount,
      inactiveCount,
      fallbackTrackedCount,
    };
  }

  function computeRawSubtreeStats(node: MutableDiscoveryNode): {
    trackedAll: number;
    totalAll: number;
    subgroups: number;
    inactiveAll: number;
  } {
    let trackedAll = 0;
    let totalAll = 0;
    let inactiveAll = 0;
    for (const item of node.allDirectRepos) {
      if (item.isInactive) {
        inactiveAll += 1;
        if (skipInactiveRemote) {
          continue;
        }
      }
      totalAll += 1;
      if (item.isTracked) {
        trackedAll += 1;
      }
    }
    let subgroups = 0;
    for (const child of node.childrenMap.values()) {
      const childStats = computeRawSubtreeStats(child);
      trackedAll += childStats.trackedAll;
      totalAll += childStats.totalAll;
      inactiveAll += childStats.inactiveAll;
      subgroups += 1 + childStats.subgroups;
    }
    return { trackedAll, totalAll, subgroups, inactiveAll };
  }

  const nodes = rootCandidates
    .sort(sortByName)
    .map((node) => finalizeNode(node, false))
    .filter((node): node is DiscoveryGroupNode => node !== null);

  const visibleStats = countTreeNodes(nodes);
  const totalGroupCount = unwrappedSingleRoot
    ? Math.max(0, nodeByLowerPath.size - 1)
    : nodeByLowerPath.size;

  return {
    nodes,
    totalGroupCount,
    totalRepoCount: projects.length,
    visibleGroupCount: visibleStats.groups,
    visibleRepoCount: visibleStats.repos,
    allVisibleGroupKeys: visibleStats.keys,
  };
}
