import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type {
  FileExclusionRecalculateResponse,
  FileExclusionSettingsResponse,
  FileExclusionSettingsUpdateRequest,
  FileExclusionSettingsUpdateResponse,
  GitLabConnection,
  GitLabConnectionCreateRequest,
  GitLabConnectionListResponse,
  GitLabConnectionTestResponse,
  GitLabConnectionUpdateRequest,
  GitLabDiscoveredGroup,
  GitLabDiscoveredGroupListResponse,
  GitLabDiscoveredProject,
  GitLabDiscoveredProjectListResponse,
  GitLabMetadataSyncResponse,
  GitLabTrackGroupRequest,
  GitLabTrackGroupResponse,
  Project,
  ProjectCreateRequest,
  ProjectGroupUpdateRequest,
  ProjectGroupUpdateResponse,
  ProjectSyncStatusItem,
  ProjectUpdateRequest,
  ProviderCard,
  ProviderListResponse,
  SyncRun,
  SyncRunBatchResponse,
  SyncRunCreateRequest,
  SyncStatusResponse,
} from "@/types/api";

/**
 * Fetches per-project sync health from `GET /api/v1/sync/status`.
 *
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @param refetchInterval - Optional polling interval in milliseconds or callback.
 * @returns TanStack Query result containing project sync statuses.
 */
export function useSyncStatus(
  enabled = true,
  refetchInterval?: number | false | ((data: ProjectSyncStatusItem[] | undefined) => number | false),
): UseQueryResult<ProjectSyncStatusItem[]> {
  return useQuery({
    queryKey: ["sync", "status"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<SyncStatusResponse>("/sync/status", { signal });
      return response.items;
    },
    enabled,
    staleTime: 10_000,
    refetchInterval:
      typeof refetchInterval === "function"
        ? (query) => refetchInterval(query.state.data)
        : refetchInterval,
  });
}

/**
 * Fetches and polls a single sync run from `GET /api/v1/sync/runs/{run_id}`.
 *
 * @param runId - Sync run UUID, or `null` when no run is selected.
 * @returns TanStack Query result with run counters, worker status, and error details.
 */
export function useSyncRun(runId: string | null): UseQueryResult<SyncRun> {
  return useQuery({
    queryKey: ["sync", "run", runId],
    queryFn: ({ signal }) =>
      apiRequest<SyncRun>(`/sync/runs/${encodeURIComponent(runId ?? "")}`, { signal }),
    enabled: Boolean(runId),
    refetchInterval: (query) => {
      const status = query.state.data?.status?.toLowerCase();
      return status === "queued" || status === "running" ? 3000 : false;
    },
  });
}

/**
 * Fetches integration provider cards from `GET /api/v1/integrations/providers` (admin-only).
 *
 * @param enabled - Whether the query should execute.
 * @returns TanStack Query result with provider catalog entries.
 */
export function useIntegrationProviders(enabled: boolean): UseQueryResult<ProviderCard[]> {
  return useQuery({
    queryKey: ["integrations", "providers"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<ProviderListResponse>("/integrations/providers", {
        signal,
      });
      return response.items;
    },
    enabled,
  });
}

/**
 * Fetches saved GitLab connections from `GET /api/v1/integrations/gitlab` (admin-only).
 *
 * @param enabled - Whether the query should execute.
 * @returns TanStack Query result containing GitLab connection metadata.
 */
export function useGitLabConnections(enabled: boolean): UseQueryResult<GitLabConnection[]> {
  return useQuery({
    queryKey: ["integrations", "gitlab"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<GitLabConnectionListResponse>("/integrations/gitlab", {
        signal,
      });
      return response.items;
    },
    enabled,
  });
}

/**
 * Discovers accessible GitLab repositories for a saved connection.
 *
 * @param connectionId - GitLab connection UUID, or `null` to skip fetching.
 * @returns TanStack Query result containing discovered GitLab projects.
 */
export function useGitLabDiscoveredProjects(
  connectionId: string | null,
): UseQueryResult<GitLabDiscoveredProject[]> {
  return useQuery({
    queryKey: ["integrations", "gitlab", connectionId, "projects"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<GitLabDiscoveredProjectListResponse>(
        `/integrations/gitlab/${encodeURIComponent(connectionId ?? "")}/projects`,
        { signal },
      );
      return response.items;
    },
    enabled: Boolean(connectionId),
  });
}

/**
 * Discovers accessible GitLab groups and subgroups for a saved connection.
 *
 * @param connectionId - GitLab connection UUID, or `null` to skip fetching.
 * @returns TanStack Query result containing discovered GitLab groups.
 */
export function useGitLabDiscoveredGroups(
  connectionId: string | null,
): UseQueryResult<GitLabDiscoveredGroup[]> {
  return useQuery({
    queryKey: ["integrations", "gitlab", connectionId, "groups"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<GitLabDiscoveredGroupListResponse>(
        `/integrations/gitlab/${encodeURIComponent(connectionId ?? "")}/groups`,
        { signal },
      );
      return response.items;
    },
    enabled: Boolean(connectionId),
  });
}

/**
 * Bulk-tracks eligible repositories under a GitLab group via
 * `POST /api/v1/integrations/gitlab/{connection_id}/groups/{gitlab_group_id}/track`.
 *
 * @returns Mutation hook tracking all eligible repositories in a group and refreshing caches.
 */
export function useTrackGitLabGroup(): UseMutationResult<
  GitLabTrackGroupResponse,
  Error,
  { connectionId: string; gitlabGroupId: number; payload?: GitLabTrackGroupRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ connectionId, gitlabGroupId, payload }) =>
      apiRequest<GitLabTrackGroupResponse>(
        `/integrations/gitlab/${encodeURIComponent(connectionId)}/groups/${gitlabGroupId}/track`,
        {
          method: "POST",
          body: payload ?? { include_subgroups: true },
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
      void queryClient.invalidateQueries({ queryKey: ["sync"] });
    },
  });
}

/**
 * Refreshes GitLab groups and tracked project paths/group links via
 * `POST /api/v1/integrations/gitlab/{connection_id}/sync-metadata`.
 *
 * @returns Mutation hook synchronizing GitLab group and project metadata.
 */
export function useSyncGitLabMetadata(): UseMutationResult<
  GitLabMetadataSyncResponse,
  Error,
  string
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (connectionId) =>
      apiRequest<GitLabMetadataSyncResponse>(
        `/integrations/gitlab/${encodeURIComponent(connectionId)}/sync-metadata`,
        { method: "POST" },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
    },
  });
}

/**
 * Creates a new GitLab connection via `POST /api/v1/integrations/gitlab`.
 *
 * @returns Mutation hook creating a GitLab connection and invalidating integration queries.
 */
export function useCreateGitLabConnection(): UseMutationResult<
  GitLabConnection,
  Error,
  GitLabConnectionCreateRequest
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiRequest<GitLabConnection>("/integrations/gitlab", {
        method: "POST",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
    },
  });
}

/**
 * Updates an existing GitLab connection via `PATCH /api/v1/integrations/gitlab/{id}`.
 *
 * @returns Mutation hook updating a GitLab connection and invalidating integration queries.
 */
export function useUpdateGitLabConnection(): UseMutationResult<
  GitLabConnection,
  Error,
  { id: string; payload: GitLabConnectionUpdateRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) =>
      apiRequest<GitLabConnection>(`/integrations/gitlab/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
    },
  });
}

/**
 * Deletes an unused GitLab connection via `DELETE /api/v1/integrations/gitlab/{id}`.
 *
 * @returns Mutation hook deleting a GitLab connection and invalidating integration queries.
 */
export function useDeleteGitLabConnection(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) =>
      apiRequest<void>(`/integrations/gitlab/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
    },
  });
}

/**
 * Tests a saved GitLab connection live via `POST /api/v1/integrations/gitlab/{id}/test`.
 *
 * @returns Mutation hook executing a live connection check.
 */
export function useTestGitLabConnection(): UseMutationResult<
  GitLabConnectionTestResponse,
  Error,
  string
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) =>
      apiRequest<GitLabConnectionTestResponse>(
        `/integrations/gitlab/${encodeURIComponent(id)}/test`,
        { method: "POST" },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
    },
  });
}

/**
 * Adds a discovered GitLab repository to the tracked projects list via `POST /api/v1/projects`.
 *
 * @returns Mutation hook tracking a repository and refreshing project/discovery caches.
 */
export function useTrackProject(): UseMutationResult<Project, Error, ProjectCreateRequest> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiRequest<Project>("/projects", {
        method: "POST",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
      void queryClient.invalidateQueries({ queryKey: ["sync"] });
    },
  });
}

/**
 * Updates tracked project metadata or active state via `PATCH /api/v1/projects/{id}`.
 *
 * @returns Mutation hook updating a tracked project and refreshing catalog, analytics, and sync caches.
 */
export function useUpdateProject(): UseMutationResult<
  Project,
  Error,
  { id: string; payload: ProjectUpdateRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) =>
      apiRequest<Project>(`/projects/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["commits"] });
      void queryClient.invalidateQueries({ queryKey: ["sync"] });
    },
  });
}

/**
 * Updates per-group file exclusion rules via `PATCH /api/v1/projects/groups/{group_id}`
 * and refreshes group, analytics, and commit caches.
 *
 * @returns Mutation hook saving group file exclusion rules and returning recalculation counts.
 */
export function useUpdateProjectGroup(): UseMutationResult<
  ProjectGroupUpdateResponse,
  Error,
  { groupId: string; payload: ProjectGroupUpdateRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, payload }) =>
      apiRequest<ProjectGroupUpdateResponse>(
        `/projects/groups/${encodeURIComponent(groupId)}`,
        {
          method: "PATCH",
          body: payload,
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["commits"] });
      void queryClient.invalidateQueries({ queryKey: ["settings", "file-exclusions"] });
    },
  });
}

/**
 * Permanently removes a tracked project via `DELETE /api/v1/projects/{id}`.
 *
 * @returns Mutation hook deleting a tracked project and refreshing related caches.
 */
export function useDeleteProject(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (projectId) =>
      apiRequest<void>(`/projects/${encodeURIComponent(projectId)}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["commits"] });
      void queryClient.invalidateQueries({ queryKey: ["sync"] });
    },
  });
}

/**
 * Deletes multiple tracked projects sequentially in small batches and invalidates caches once.
 *
 * @returns Mutation hook returning the count of removed projects.
 */
export function useDeleteProjectsBatch(): UseMutationResult<
  { removedCount: number },
  Error,
  string[]
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (projectIds) => {
      let removedCount = 0;
      for (const projectId of projectIds) {
        await apiRequest<void>(`/projects/${encodeURIComponent(projectId)}`, {
          method: "DELETE",
        });
        removedCount += 1;
      }
      return { removedCount };
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["integrations"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["commits"] });
      void queryClient.invalidateQueries({ queryKey: ["sync"] });
    },
  });
}

/**
 * Queues a manual or backfill sync run via `POST /api/v1/sync/runs`.
 *
 * @returns Mutation hook queuing sync runs and refreshing sync status.
 */
export function useTriggerSyncRun(): UseMutationResult<
  SyncRunBatchResponse,
  Error,
  SyncRunCreateRequest
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiRequest<SyncRunBatchResponse>("/sync/runs", {
        method: "POST",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sync"] });
    },
  });
}

/**
 * Fetches global file-exclusion glob patterns and indexing coverage from
 * `GET /api/v1/settings/file-exclusions`.
 *
 * @param enabled - Whether the query should execute.
 * @returns TanStack Query result with global file exclusion configuration.
 */
export function useFileExclusionSettings(
  enabled = true,
): UseQueryResult<FileExclusionSettingsResponse> {
  return useQuery({
    queryKey: ["settings", "file-exclusions"],
    queryFn: ({ signal }) =>
      apiRequest<FileExclusionSettingsResponse>("/settings/file-exclusions", { signal }),
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Saves global file-exclusion rules and recalculates indexed commits via
 * `PUT /api/v1/settings/file-exclusions`.
 *
 * @returns Mutation hook updating global rules and refreshing analytics and commit caches.
 */
export function useUpdateFileExclusionSettings(): UseMutationResult<
  FileExclusionSettingsUpdateResponse,
  Error,
  FileExclusionSettingsUpdateRequest
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiRequest<FileExclusionSettingsUpdateResponse>("/settings/file-exclusions", {
        method: "PUT",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["settings", "file-exclusions"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["commits"] });
    },
  });
}

/**
 * Recalculates effective commit stats locally from stored `commit_files` via
 * `POST /api/v1/settings/file-exclusions/recalculate`.
 *
 * @returns Mutation hook recalculating commit stats for one or all projects.
 */
export function useRecalculateFileExclusions(): UseMutationResult<
  FileExclusionRecalculateResponse,
  Error,
  string | undefined
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (projectId) =>
      apiRequest<FileExclusionRecalculateResponse>("/settings/file-exclusions/recalculate", {
        method: "POST",
        body: projectId ? { project_id: projectId } : {},
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["settings", "file-exclusions"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["commits"] });
    },
  });
}
