import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type { ReportFilterParams } from "@/context/FilterContext";
import type { CommitDetailResponse, CommitListResponse } from "@/types/api";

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
}

/**
 * Fetches paginated commits from `GET /api/v1/commits`.
 *
 * @param params - Active filter, search, and pagination parameters.
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @returns TanStack Query result with the paginated commit list.
 */
export function useCommits(
  params: CommitQueryParams,
  enabled = true,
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
          q: params.q?.trim() ? params.q.trim() : undefined,
          page: params.page ?? 1,
          page_size: params.page_size ?? 12,
        },
        signal,
      }),
    enabled,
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
