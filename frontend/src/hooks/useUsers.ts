import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type {
  ManagedUser,
  ManagedUserListResponse,
  UserCreateRequest,
  UserUpdateRequest,
} from "@/types/api";

/**
 * Fetches dashboard user accounts from `GET /api/v1/users` (admin-only).
 *
 * @param enabled - Whether the query should execute.
 * @returns TanStack Query result containing all managed user accounts.
 */
export function useUsers(enabled: boolean): UseQueryResult<ManagedUser[]> {
  return useQuery({
    queryKey: ["users"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<ManagedUserListResponse>("/users", {
        params: { include_inactive: true },
        signal,
      });
      return response.items;
    },
    enabled,
  });
}

/**
 * Creates a new dashboard user account via `POST /api/v1/users`.
 *
 * @returns Mutation hook creating a user and invalidating the users list cache.
 */
export function useCreateUser(): UseMutationResult<ManagedUser, Error, UserCreateRequest> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiRequest<ManagedUser>("/users", {
        method: "POST",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

/**
 * Updates an existing user account via `PATCH /api/v1/users/{user_id}`.
 *
 * @returns Mutation hook updating a user and invalidating the users list cache.
 */
export function useUpdateUser(): UseMutationResult<
  ManagedUser,
  Error,
  { id: string; payload: UserUpdateRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) =>
      apiRequest<ManagedUser>(`/users/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

/**
 * Deletes a user account via `DELETE /api/v1/users/{user_id}`.
 *
 * @returns Mutation hook deleting a user and invalidating the users list cache.
 */
export function useDeleteUser(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) =>
      apiRequest<void>(`/users/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}
