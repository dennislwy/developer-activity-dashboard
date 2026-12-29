import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type { ReportFilterParams } from "@/context/FilterContext";
import type {
  AnalyticsBreakdownResponse,
  AnalyticsCommitInsightsResponse,
  AnalyticsDailyResponse,
  AnalyticsFileInsightsResponse,
  AnalyticsSummaryResponse,
  AnalyticsTimeDistributionResponse,
} from "@/types/api";

function sharedFilterQuery(params: ReportFilterParams) {
  return {
    from: params.from,
    to: params.to,
    developer_ids: params.developer_ids,
    project_ids: params.project_ids,
    tz: params.tz,
    max_commit_lines: params.max_commit_lines,
  };
}

/**
 * Fetches KPI totals, per-developer/per-project rollups, and period-over-period comparison deltas
 * from `GET /api/v1/analytics/summary`.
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
          ...sharedFilterQuery(params),
          compare: true,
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
        params: sharedFilterQuery(params),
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
          ...sharedFilterQuery(params),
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
          ...sharedFilterQuery(params),
          stack_by: stackBy,
        },
        signal,
      }),
    enabled,
  });
}

/**
 * Fetches non-excluded language/file-type breakdown and top file/directory hotspots
 * from `GET /api/v1/analytics/files`.
 *
 * @param params - Active date range and entity filter parameters.
 * @param hotspotLimit - Maximum number of file and directory hotspots to return (default `15`).
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @returns TanStack Query result with language and hotspot analytics.
 */
export function useAnalyticsFiles(
  params: ReportFilterParams,
  hotspotLimit = 15,
  enabled = true,
): UseQueryResult<AnalyticsFileInsightsResponse> {
  return useQuery({
    queryKey: ["analytics", "files", hotspotLimit, params],
    queryFn: ({ signal }) =>
      apiRequest<AnalyticsFileInsightsResponse>("/analytics/files", {
        params: {
          ...sharedFilterQuery(params),
          hotspot_limit: hotspotLimit,
        },
        signal,
      }),
    enabled,
  });
}

/**
 * Fetches commit size distribution buckets and additions-vs-deletions churn statistics
 * from `GET /api/v1/analytics/commit-insights`.
 *
 * @param params - Active date range and entity filter parameters.
 * @param enabled - Whether the query should execute (defaults to `true`).
 * @returns TanStack Query result with commit size and churn analytics.
 */
export function useAnalyticsCommitInsights(
  params: ReportFilterParams,
  enabled = true,
): UseQueryResult<AnalyticsCommitInsightsResponse> {
  return useQuery({
    queryKey: ["analytics", "commit-insights", params],
    queryFn: ({ signal }) =>
      apiRequest<AnalyticsCommitInsightsResponse>("/analytics/commit-insights", {
        params: sharedFilterQuery(params),
        signal,
      }),
    enabled,
  });
}
