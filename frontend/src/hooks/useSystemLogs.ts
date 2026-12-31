import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type {
  SystemLogCategory,
  SystemLogLevel,
  SystemLogListResponse,
  SystemLogSource,
} from "@/types/api";

/**
 * Query parameters supported by `GET /api/v1/system/logs`.
 */
export interface SystemLogsQueryParams {
  q?: string;
  level?: SystemLogLevel;
  category?: SystemLogCategory;
  source?: SystemLogSource;
  from?: string;
  to?: string;
  tz?: string;
  page: number;
  page_size: number;
}

/**
 * Fetch searchable, filterable, paginated system logs for administrators.
 *
 * @param params - Active filters, search query, timezone, and pagination state.
 * @param enabled - Whether the query should execute (set to `false` for non-admin sessions).
 * @returns TanStack Query result containing `SystemLogListResponse`.
 */
export function useSystemLogs(params: SystemLogsQueryParams, enabled = true) {
  return useQuery({
    queryKey: ["system-logs", params],
    enabled,
    queryFn: () =>
      apiRequest<SystemLogListResponse>("/system/logs", {
        params: {
          q: params.q,
          level: params.level,
          category: params.category,
          source: params.source,
          from: params.from,
          to: params.to,
          tz: params.tz,
          page: params.page,
          page_size: params.page_size,
        },
      }),
    placeholderData: keepPreviousData,
  });
}
