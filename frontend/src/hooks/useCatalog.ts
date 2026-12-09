import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type {
  Developer,
  DeveloperListResponse,
  Project,
  ProjectGroup,
  ProjectGroupListResponse,
  ProjectListResponse,
} from "@/types/api";

/**
 * Fetches active developers from `GET /api/v1/developers`.
 *
 * @param includeInactive - Whether to include inactive developers (defaults to `false`).
 * @returns TanStack Query result containing the developer list.
 */
export function useDevelopers(includeInactive = false): UseQueryResult<Developer[]> {
  return useQuery({
    queryKey: ["developers", { includeInactive }],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<DeveloperListResponse>("/developers", {
        params: includeInactive ? { include_inactive: true } : undefined,
        signal,
      });
      return response.items;
    },
    staleTime: 60_000,
  });
}

/**
 * Fetches tracked projects from `GET /api/v1/projects`.
 *
 * @param includeInactive - Whether to include inactive projects (defaults to `false`).
 * @returns TanStack Query result containing the project list.
 */
export function useProjects(includeInactive = false): UseQueryResult<Project[]> {
  return useQuery({
    queryKey: ["projects", { includeInactive }],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<ProjectListResponse>("/projects", {
        params: includeInactive ? { include_inactive: true } : undefined,
        signal,
      });
      return response.items;
    },
    staleTime: 60_000,
  });
}

/**
 * Fetches synced GitLab groups from `GET /api/v1/projects/groups`.
 *
 * @returns TanStack Query result containing cached GitLab group and subgroup metadata.
 */
export function useProjectGroups(): UseQueryResult<ProjectGroup[]> {
  return useQuery({
    queryKey: ["projects", "groups"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest<ProjectGroupListResponse>("/projects/groups", {
        signal,
      });
      return (response.items ?? []).filter(
        (item): item is ProjectGroup =>
          typeof item?.full_path === "string" && typeof item?.gitlab_group_id === "number",
      );
    },
    staleTime: 60_000,
  });
}
