import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type {
  Developer,
  DeveloperAvatarUploadRequest,
  DeveloperCreateRequest,
  DeveloperIdentity,
  DeveloperIdentityCreateRequest,
  DeveloperUpdateRequest,
  UnmappedAuthorItem,
  UnmappedAuthorListResponse,
} from "@/types/api";

function invalidateDeveloperQueries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ["developers"] });
  void queryClient.invalidateQueries({ queryKey: ["unmapped-authors"] });
  void queryClient.invalidateQueries({ queryKey: ["analytics"] });
  void queryClient.invalidateQueries({ queryKey: ["commits"] });
  void queryClient.invalidateQueries({ queryKey: ["commit-detail"] });
}

/**
 * Fetches distinct unmapped Git commit authors from `GET /api/v1/developers/unmapped-authors`.
 *
 * @param enabled - Whether the query should execute (admin-only; defaults to `true`).
 * @returns TanStack Query result with unmapped authors sorted by commit activity.
 */
export function useUnmappedAuthors(enabled = true): UseQueryResult<UnmappedAuthorItem[]> {
  return useQuery({
    queryKey: ["unmapped-authors"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<UnmappedAuthorListResponse>(
        "/developers/unmapped-authors",
        { signal },
      );
      return response.items ?? [];
    },
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Creates a tracked developer via `POST /api/v1/developers` and remaps matching commits.
 *
 * @returns TanStack Query mutation resolving to the created `Developer`.
 */
export function useCreateDeveloper(): UseMutationResult<
  Developer,
  Error,
  DeveloperCreateRequest
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiRequest<Developer>("/developers", {
        method: "POST",
        body: payload,
      }),
    onSuccess: () => {
      invalidateDeveloperQueries(queryClient);
    },
  });
}

/**
 * Updates developer metadata or active state via `PATCH /api/v1/developers/{developer_id}`.
 *
 * @returns TanStack Query mutation resolving to the updated `Developer`.
 */
export function useUpdateDeveloper(): UseMutationResult<
  Developer,
  Error,
  { id: string; payload: DeveloperUpdateRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) =>
      apiRequest<Developer>(`/developers/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: () => {
      invalidateDeveloperQueries(queryClient);
    },
  });
}

/**
 * Deletes a developer via `DELETE /api/v1/developers/{developer_id}` (with optional `force=true`).
 *
 * @returns TanStack Query mutation that removes the developer and refreshes catalog/analytics caches.
 */
export function useDeleteDeveloper(): UseMutationResult<
  void,
  Error,
  { id: string; force?: boolean }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, force = false }) =>
      apiRequest<void>(`/developers/${encodeURIComponent(id)}`, {
        method: "DELETE",
        params: force ? { force: true } : undefined,
      }),
    onSuccess: () => {
      invalidateDeveloperQueries(queryClient);
    },
  });
}

/**
 * Attaches a Git author email alias to a developer via `POST /api/v1/developers/{developer_id}/identities`.
 *
 * @returns TanStack Query mutation resolving to the created `DeveloperIdentity`.
 */
export function useAddDeveloperIdentity(): UseMutationResult<
  DeveloperIdentity,
  Error,
  { developerId: string; payload: DeveloperIdentityCreateRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ developerId, payload }) =>
      apiRequest<DeveloperIdentity>(
        `/developers/${encodeURIComponent(developerId)}/identities`,
        {
          method: "POST",
          body: payload,
        },
      ),
    onSuccess: () => {
      invalidateDeveloperQueries(queryClient);
    },
  });
}

/**
 * Uploads or replaces a developer avatar image via `PUT /api/v1/developers/{developer_id}/avatar`.
 *
 * @returns TanStack Query mutation resolving to the updated `Developer` with its new `avatar_url`.
 */
export function useUploadDeveloperAvatar(): UseMutationResult<
  Developer,
  Error,
  { developerId: string; payload: DeveloperAvatarUploadRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ developerId, payload }) =>
      apiRequest<Developer>(`/developers/${encodeURIComponent(developerId)}/avatar`, {
        method: "PUT",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["developers"] });
    },
  });
}

/**
 * Removes a developer's custom avatar image via `DELETE /api/v1/developers/{developer_id}/avatar`.
 *
 * @returns TanStack Query mutation resolving to the updated `Developer` with `avatar_url: null`.
 */
export function useRemoveDeveloperAvatar(): UseMutationResult<
  Developer,
  Error,
  { developerId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ developerId }) =>
      apiRequest<Developer>(`/developers/${encodeURIComponent(developerId)}/avatar`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["developers"] });
    },
  });
}

/**
 * Imports a developer's avatar image from an active GitLab integration via
 * `POST /api/v1/developers/{developer_id}/avatar/gitlab`.
 *
 * @returns TanStack Query mutation resolving to the updated `Developer` with its GitLab `avatar_url`.
 */
export function useImportDeveloperGitLabAvatar(): UseMutationResult<
  Developer,
  Error,
  { developerId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ developerId }) =>
      apiRequest<Developer>(`/developers/${encodeURIComponent(developerId)}/avatar/gitlab`, {
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["developers"] });
    },
  });
}

/**
 * Removes a Git author email alias via `DELETE /api/v1/developers/{developer_id}/identities/{identity_id}`.
 *
 * @returns TanStack Query mutation that unlinks the alias and refreshes developer and analytics caches.
 */
export function useDeleteDeveloperIdentity(): UseMutationResult<
  void,
  Error,
  { developerId: string; identityId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ developerId, identityId }) =>
      apiRequest<void>(
        `/developers/${encodeURIComponent(developerId)}/identities/${encodeURIComponent(identityId)}`,
        {
          method: "DELETE",
        },
      ),
    onSuccess: () => {
      invalidateDeveloperQueries(queryClient);
    },
  });
}
