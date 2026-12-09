import type { BreakdownItem, Developer } from "@/types/api";

/**
 * Single developer contribution entry displayed inside `DeveloperAvatarStack`.
 */
export interface ContributorAvatarItem {
  /** Developer catalog record. */
  developer: Developer;
  /** Combined added + removed lines in the target scope. */
  totalLines: number;
  /** Commit count in the target scope. */
  commits: number;
}

/**
 * Groups `/analytics/breakdown` cells by `project_id`, resolving developers and sorting each
 * repository's contributors by lines changed descending.
 *
 * @param items - Breakdown cells returned by `GET /api/v1/analytics/breakdown`.
 * @param developersById - Lookup map from developer UUID to `Developer`.
 * @returns Map from `project_id` to ordered contributor entries.
 */
export function buildContributorsByProject(
  items: BreakdownItem[],
  developersById: Record<string, Developer>,
): Map<string, ContributorAvatarItem[]> {
  const map = new Map<string, ContributorAvatarItem[]>();
  for (const item of items) {
    if (item.commits <= 0) {
      continue;
    }
    const developer = developersById[item.developer_id];
    if (!developer) {
      continue;
    }
    const list = map.get(item.project_id) ?? [];
    list.push({
      developer,
      totalLines: item.total_lines,
      commits: item.commits,
    });
    map.set(item.project_id, list);
  }
  for (const list of map.values()) {
    list.sort(
      (a, b) =>
        b.totalLines - a.totalLines ||
        a.developer.display_name.localeCompare(b.developer.display_name),
    );
  }
  return map;
}

/**
 * Aggregates and deduplicates contributors across a list of project IDs (for group rows).
 *
 * @param projectIds - Member project UUIDs belonging to a group and its nested subgroups.
 * @param contributorsByProject - Precomputed per-project contributor map.
 * @returns Deduplicated contributor list sorted by combined lines changed descending.
 */
export function aggregateGroupContributors(
  projectIds: string[],
  contributorsByProject: Map<string, ContributorAvatarItem[]>,
): ContributorAvatarItem[] {
  const merged = new Map<string, ContributorAvatarItem>();
  for (const projectId of projectIds) {
    const entries = contributorsByProject.get(projectId);
    if (!entries) {
      continue;
    }
    for (const entry of entries) {
      const existing = merged.get(entry.developer.id);
      if (existing) {
        existing.totalLines += entry.totalLines;
        existing.commits += entry.commits;
      } else {
        merged.set(entry.developer.id, { ...entry });
      }
    }
  }
  return Array.from(merged.values()).sort(
    (a, b) =>
      b.totalLines - a.totalLines ||
      a.developer.display_name.localeCompare(b.developer.display_name),
  );
}
