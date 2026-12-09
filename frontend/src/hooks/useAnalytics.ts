import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type { ReportFilterParams } from "@/context/FilterContext";
import type {
  AnalyticsBreakdownResponse,
  AnalyticsDailyResponse,
  AnalyticsSummaryResponse,
  AnalyticsTimeDistributionResponse,
} from "@/types/api";

/**
 * Fetches KPI totals and per-developer/per-project rollups from `GET /api/v1/analytics/summary`.
 *
 * @param params - Active date range and entity filter parameters.
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @returns TanStack Query result with the analytics summary payload.
 */
export function useAnalyticsSummary(
  params: ReportFilterParams,
  enabled = true,
): UseQueryResult<AnalyticsSummaryResponse> {
  return useQuery({
    queryKey: ["analytics", "summary", params],
    queryFn: ({ signal }) =>
      apiRequest<AnalyticsSummaryResponse>("/analytics/summary", {
        params: {
          from: params.from,
          to: params.to,
          developer_ids: params.developer_ids,
          project_ids: params.project_ids,
          tz: params.tz,
        },
        signal,
      }),
    enabled,
  });
}

/**
 * Fetches `(project_id, developer_id)` breakdown cells from `GET /api/v1/analytics/breakdown`.
 *
 * @param params - Active date range and entity filter parameters.
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @returns TanStack Query result with the cross-entity breakdown payload.
 */
export function useAnalyticsBreakdown(
  params: ReportFilterParams,
  enabled = true,
): UseQueryResult<AnalyticsBreakdownResponse> {
  return useQuery({
    queryKey: ["analytics", "breakdown", params],
    queryFn: ({ signal }) =>
      apiRequest<AnalyticsBreakdownResponse>("/analytics/breakdown", {
        params: {
          from: params.from,
          to: params.to,
          developer_ids: params.developer_ids,
          project_ids: params.project_ids,
          tz: params.tz,
        },
        signal,
      }),
    enabled,
  });
}

/**
 * Fetches zero-filled daily stacked series from `GET /api/v1/analytics/daily`.
 *
 * @param params - Active date range and entity filter parameters.
 * @param stackBy - Dimension to stack each day's bar by (`developer` or `project`).
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @returns TanStack Query result with the daily time-series payload.
 */
export function useAnalyticsDaily(
  params: ReportFilterParams,
  stackBy: "developer" | "project",
  enabled = true,
): UseQueryResult<AnalyticsDailyResponse> {
  return useQuery({
    queryKey: ["analytics", "daily", stackBy, params],
    queryFn: ({ signal }) =>
      apiRequest<AnalyticsDailyResponse>("/analytics/daily", {
        params: {
          from: params.from,
          to: params.to,
          developer_ids: params.developer_ids,
          project_ids: params.project_ids,
          tz: params.tz,
          stack_by: stackBy,
        },
        signal,
      }),
    enabled,
  });
}

/**
 * Fetches weekday (`Mon`–`Sun`) and hour-of-day (`00`–`23`) stacked distributions from
 * `GET /api/v1/analytics/time-distribution`.
 *
 * @param params - Active date range and entity filter parameters.
 * @param stackBy - Dimension to stack each bucket's bar by (`developer` or `project`).
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @returns TanStack Query result with weekday and hourly distribution buckets.
 */
export function useAnalyticsTimeDistribution(
  params: ReportFilterParams,
  stackBy: "developer" | "project",
  enabled = true,
): UseQueryResult<AnalyticsTimeDistributionResponse> {
  return useQuery({
    queryKey: ["analytics", "time-distribution", stackBy, params],
    queryFn: ({ signal }) =>
      apiRequest<AnalyticsTimeDistributionResponse>("/analytics/time-distribution", {
        params: {
          from: params.from,
          to: params.to,
          developer_ids: params.developer_ids,
          project_ids: params.project_ids,
          tz: params.tz,
          stack_by: stackBy,
        },
        signal,
      }),
    enabled,
  });
}
