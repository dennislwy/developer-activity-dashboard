import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type { ReportFilterParams } from "@/context/FilterContext";
import type { SortDirection } from "@/components/reports/SortableTableHead";
import type { CommitDetailResponse, CommitListResponse } from "@/types/api";

/**
 * Supported server-side sort columns for `GET /api/v1/commits`.
 */
export type CommitSortColumn =
  | "commit"
  | "project"
  | "developer"
  | "added"
  | "removed"
  | "total"
  | "committed_at";

/**
 * Parameters accepted by `useCommits`.
 */
export interface CommitQueryParams extends ReportFilterParams {
  /** Optional free-text search matching title, SHA, project, or developer. */
  q?: string;
  /** 1-based page number. */
  page?: number;
  /** Number of rows per page (defaults to 12). */
  page_size?: number;
  /** Server-side sort column (defaults to `committed_at`). */
  sort_by?: CommitSortColumn;
  /** Server-side sort direction (defaults to `desc`). */
  sort_dir?: SortDirection;
}

/**
 * Fetches paginated commits from `GET /api/v1/commits`.
 *
 * @param params - Active filter, search, and pagination parameters.
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @param keepPrevious - Retain previous page items while fetching an expanded page size.
 * @returns TanStack Query result with the paginated commit list.
 */
export function useCommits(
  params: CommitQueryParams,
  enabled = true,
  keepPrevious = false,
): UseQueryResult<CommitListResponse> {
  return useQuery({
    queryKey: ["commits", params],
    queryFn: ({ signal }) =>
      apiRequest<CommitListResponse>("/commits", {
        params: {
          from: params.from,
          to: params.to,
          developer_ids: params.developer_ids,
          project_ids: params.project_ids,
          tz: params.tz,
          max_commit_lines: params.max_commit_lines,
          q: params.q?.trim() ? params.q.trim() : undefined,
          page: params.page ?? 1,
          page_size: params.page_size ?? 12,
          sort_by: params.sort_by,
          sort_dir: params.sort_dir,
        },
        signal,
      }),
    enabled,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
  });
}

/**
 * Fetches full metadata for a single commit from `GET /api/v1/projects/{project_id}/commits/{sha}`.
 *
 * @param projectId - Internal project UUID, or `null` when no commit is selected.
 * @param sha - Full 40-character commit SHA, or `null` when no commit is selected.
 * @returns TanStack Query result with full commit metadata.
 */
export function useCommitDetail(
  projectId: string | null,
  sha: string | null,
): UseQueryResult<CommitDetailResponse> {
  return useQuery({
    queryKey: ["commit-detail", projectId, sha],
    queryFn: ({ signal }) =>
      apiRequest<CommitDetailResponse>(
        `/projects/${encodeURIComponent(projectId ?? "")}/commits/${encodeURIComponent(sha ?? "")}`,
        { signal },
      ),
    enabled: Boolean(projectId && sha),
  });
}
