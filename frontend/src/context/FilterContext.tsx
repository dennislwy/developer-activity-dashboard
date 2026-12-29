import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { getTodayIsoDate, shiftIsoDate, type DateRange } from "@/lib/dates";
import { buildQueryString } from "@/lib/api";
import { getBrowserTimeZone } from "@/lib/utils";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPORTING_PREFIXES = ["/dashboard", "/projects", "/developers", "/commits"];

function isReportingRoute(pathname: string): boolean {
  return REPORTING_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function parseIsoDateParam(value: string | null): string | null {
  if (!value || !ISO_DATE_RE.test(value)) {
    return null;
  }
  return value;
}

function parseIdListParam(params: URLSearchParams, key: string): string[] | null {
  if (!params.has(key)) {
    return null;
  }
  const raw = (params.get(key) ?? "").trim();
  if (raw === "") {
    return [];
  }
  const seen = new Set<string>();
  const parsed: string[] = [];
  for (const part of raw.split(",")) {
    const token = part.trim();
    if (token && !seen.has(token)) {
      seen.add(token);
      parsed.push(token);
    }
  }
  return parsed;
}

function parseMaxCommitLinesParam(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 1_000_000) {
    return null;
  }
  return parsed;
}

function hasAnyFilterUrlParam(params: URLSearchParams): boolean {
  return (
    params.has("from") ||
    params.has("to") ||
    params.has("developer_ids") ||
    params.has("project_ids") ||
    params.has("max_commit_lines")
  );
}

function createDefaultRange(): DateRange {
  const today = getTodayIsoDate();
  return {
    from: shiftIsoDate(today, -6),
    to: today,
  };
}

/**
 * Query parameter map shared by analytics, commits, and CSV export requests.
 */
export interface ReportFilterParams {
  /** Inclusive start date (`YYYY-MM-DD`). */
  from: string;
  /** Inclusive end date (`YYYY-MM-DD`). */
  to: string;
  /** Comma-separated developer UUIDs, `""` for zero selected, or `undefined` for all. */
  developer_ids?: string;
  /** Comma-separated project UUIDs, `""` for zero selected, or `undefined` for all. */
  project_ids?: string;
  /** Optional IANA timezone sent to the backend for date boundaries and local buckets. */
  tz?: string;
  /** Optional upper line-change threshold to exclude outlier commits. */
  max_commit_lines?: number;
}

/**
 * Inputs used to derive backend query parameters from UI filter selections.
 */
export interface BuildReportFilterParamsInput {
  /** Inclusive start date (`YYYY-MM-DD`). */
  from: string;
  /** Inclusive end date (`YYYY-MM-DD`). */
  to: string;
  /** Explicit developer selection (`null` represents all active developers). */
  selectedDeveloperIds: string[] | null;
  /** Explicit project selection (`null` represents all active projects). */
  selectedProjectIds: string[] | null;
  /** Active developer IDs currently loaded from the catalog. */
  allDeveloperIds: string[];
  /** Active project IDs currently loaded from the catalog. */
  allProjectIds: string[];
  /** Optional locked developer UUID used on the Developer detail route. */
  fixedDeveloperId?: string;
  /** Optional locked project UUID used on the Project detail route. */
  fixedProjectId?: string;
  /** Optional IANA timezone identifier forwarded to the API. */
  tz?: string;
  /** Optional maximum lines changed per commit to filter out huge outliers. */
  maxCommitLines?: number | null;
}

/**
 * Computes backend-compatible query parameters from the active filter selection.
 *
 * @param input - Current date range, explicit selections, catalog IDs, and detail-page overrides.
 * @returns Query parameter map adhering to the omitted-vs-empty backend contract.
 * @remarks When every active item is selected (or the filter has not been narrowed), the
 * parameter is omitted (`undefined`). When the user explicitly selects zero items, `""` is sent
 * so the API returns zero totals instead of falling back to all records.
 */
export function buildReportFilterParams(
  input: BuildReportFilterParamsInput,
): ReportFilterParams {
  const {
    from,
    to,
    selectedDeveloperIds,
    selectedProjectIds,
    allDeveloperIds,
    allProjectIds,
    fixedDeveloperId,
    fixedProjectId,
    tz,
    maxCommitLines,
  } = input;

  let developerParam: string | undefined;
  if (fixedDeveloperId !== undefined) {
    developerParam = fixedDeveloperId;
  } else if (selectedDeveloperIds !== null) {
    if (selectedDeveloperIds.length === 0) {
      developerParam = "";
    } else if (
      allDeveloperIds.length === 0 ||
      selectedDeveloperIds.length < allDeveloperIds.length ||
      !allDeveloperIds.every((id) => selectedDeveloperIds.includes(id))
    ) {
      developerParam = selectedDeveloperIds.join(",");
    }
  }

  let projectParam: string | undefined;
  if (fixedProjectId !== undefined) {
    projectParam = fixedProjectId;
  } else if (selectedProjectIds !== null) {
    if (selectedProjectIds.length === 0) {
      projectParam = "";
    } else if (
      allProjectIds.length === 0 ||
      selectedProjectIds.length < allProjectIds.length ||
      !allProjectIds.every((id) => selectedProjectIds.includes(id))
    ) {
      projectParam = selectedProjectIds.join(",");
    }
  }

  return {
    from,
    to,
    developer_ids: developerParam,
    project_ids: projectParam,
    ...(tz ? { tz } : {}),
    ...(maxCommitLines !== null && maxCommitLines !== undefined
      ? { max_commit_lines: maxCommitLines }
      : {}),
  };
}

/**
 * Value exposed by `FilterContext` across all reporting views.
 */
export interface FilterContextValue {
  /** Inclusive start date (`YYYY-MM-DD`). */
  from: string;
  /** Inclusive end date (`YYYY-MM-DD`). */
  to: string;
  /** Active browser IANA timezone forwarded to reporting endpoints. */
  timezone: string;
  /** Explicit developer selection, or `null` when all active developers are included. */
  selectedDeveloperIds: string[] | null;
  /** Explicit project selection, or `null` when all active projects are included. */
  selectedProjectIds: string[] | null;
  /** Optional commit line-change cap excluding outlier commits, or `null` for no cap. */
  maxCommitLines: number | null;
  /** Updates the inclusive date range and syncs URL query parameters. */
  setDateRange: (range: DateRange) => void;
  /** Updates the explicit developer selection (`null` selects all) and syncs URL query parameters. */
  setSelectedDeveloperIds: (ids: string[] | null) => void;
  /** Updates the explicit project selection (`null` selects all) and syncs URL query parameters. */
  setSelectedProjectIds: (ids: string[] | null) => void;
  /** Updates the optional commit-size outlier cap and syncs URL query parameters. */
  setMaxCommitLines: (limit: number | null) => void;
  /** Restores default `Last 7 days` range, all active developers/projects, and removes outlier cap. */
  resetFilters: () => void;
  /** Resolves effective selected developer IDs against the loaded catalog. */
  getEffectiveDeveloperIds: (allDeveloperIds: string[]) => string[];
  /** Resolves effective selected project IDs against the loaded catalog. */
  getEffectiveProjectIds: (allProjectIds: string[]) => string[];
  /** Builds backend filter query params, optionally locking a project or developer. */
  buildParams: (options: {
    allDeveloperIds: string[];
    allProjectIds: string[];
    fixedDeveloperId?: string;
    fixedProjectId?: string;
  }) => ReportFilterParams;
  /** Builds a reproducible shareable URL for the current route and active filter state. */
  buildShareUrl: (extraParams?: Record<string, string | undefined>) => string;
}

const FilterContext = createContext<FilterContextValue | null>(null);

/**
 * Props accepted by `FilterProvider`.
 */
export interface FilterProviderProps {
  /** Reporting routes sharing the persistent date, developer, project, and outlier filters. */
  children: ReactNode;
}

/**
 * Provides persistent global reporting filters synced with shareable URL query parameters
 * across Dashboard, Projects, Developers, and Commits.
 *
 * @param props - Provider props containing child nodes.
 * @returns Context provider for global report filters.
 */
export function FilterProvider({ children }: FilterProviderProps) {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const timezone = useMemo(() => getBrowserTimeZone(), []);

  const [range, setRange] = useState<DateRange>(() => {
    const defaults = createDefaultRange();
    const urlFrom = parseIsoDateParam(searchParams.get("from"));
    const urlTo = parseIsoDateParam(searchParams.get("to"));
    if (urlFrom && urlTo) {
      return urlFrom <= urlTo ? { from: urlFrom, to: urlTo } : { from: urlTo, to: urlFrom };
    }
    if (urlFrom) {
      return { from: urlFrom, to: urlFrom > defaults.to ? urlFrom : defaults.to };
    }
    if (urlTo) {
      return { from: shiftIsoDate(urlTo, -6), to: urlTo };
    }
    return defaults;
  });

  const [selectedDeveloperIds, setSelectedDeveloperIdsState] = useState<string[] | null>(() =>
    parseIdListParam(searchParams, "developer_ids"),
  );
  const [selectedProjectIds, setSelectedProjectIdsState] = useState<string[] | null>(() =>
    parseIdListParam(searchParams, "project_ids"),
  );
  const [maxCommitLines, setMaxCommitLinesState] = useState<number | null>(() =>
    parseMaxCommitLinesParam(searchParams.get("max_commit_lines")),
  );

  // Track the last search string written by this provider so browser back/forward updates sync cleanly.
  const lastWrittenSearchRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isReportingRoute(location.pathname)) {
      return;
    }
    const currentSearch = location.search.startsWith("?")
      ? location.search.slice(1)
      : location.search;
    if (lastWrittenSearchRef.current !== null && currentSearch === lastWrittenSearchRef.current) {
      lastWrittenSearchRef.current = null;
      return;
    }
    if (!hasAnyFilterUrlParam(searchParams)) {
      return;
    }

    const urlFrom = parseIsoDateParam(searchParams.get("from"));
    const urlTo = parseIsoDateParam(searchParams.get("to"));
    if (urlFrom && urlTo) {
      const normalized =
        urlFrom <= urlTo ? { from: urlFrom, to: urlTo } : { from: urlTo, to: urlFrom };
      setRange((prev) =>
        prev.from === normalized.from && prev.to === normalized.to ? prev : normalized,
      );
    }
    if (searchParams.has("developer_ids")) {
      setSelectedDeveloperIdsState(parseIdListParam(searchParams, "developer_ids"));
    }
    if (searchParams.has("project_ids")) {
      setSelectedProjectIdsState(parseIdListParam(searchParams, "project_ids"));
    }
    if (searchParams.has("max_commit_lines")) {
      setMaxCommitLinesState(parseMaxCommitLinesParam(searchParams.get("max_commit_lines")));
    }
  }, [location.pathname, location.search, searchParams]);

  const syncUrlParams = useCallback(
    (next: {
      from: string;
      to: string;
      developerIds: string[] | null;
      projectIds: string[] | null;
      maxLines: number | null;
      clearDates?: boolean;
    }) => {
      if (!isReportingRoute(location.pathname)) {
        return;
      }
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next.clearDates) {
            updated.delete("from");
            updated.delete("to");
          } else {
            updated.set("from", next.from);
            updated.set("to", next.to);
          }

          if (next.developerIds === null) {
            updated.delete("developer_ids");
          } else {
            updated.set("developer_ids", next.developerIds.join(","));
          }

          if (next.projectIds === null) {
            updated.delete("project_ids");
          } else {
            updated.set("project_ids", next.projectIds.join(","));
          }

          if (next.maxLines === null) {
            updated.delete("max_commit_lines");
          } else {
            updated.set("max_commit_lines", String(next.maxLines));
          }

          lastWrittenSearchRef.current = updated.toString();
          return updated;
        },
        { replace: true },
      );
    },
    [location.pathname, setSearchParams],
  );

  const setDateRange = useCallback(
    (next: DateRange) => {
      const normalized = next.from <= next.to ? next : { from: next.to, to: next.from };
      setRange(normalized);
      syncUrlParams({
        from: normalized.from,
        to: normalized.to,
        developerIds: selectedDeveloperIds,
        projectIds: selectedProjectIds,
        maxLines: maxCommitLines,
      });
    },
    [syncUrlParams, selectedDeveloperIds, selectedProjectIds, maxCommitLines],
  );

  const setSelectedDeveloperIds = useCallback(
    (ids: string[] | null) => {
      setSelectedDeveloperIdsState(ids);
      syncUrlParams({
        from: range.from,
        to: range.to,
        developerIds: ids,
        projectIds: selectedProjectIds,
        maxLines: maxCommitLines,
      });
    },
    [syncUrlParams, range.from, range.to, selectedProjectIds, maxCommitLines],
  );

  const setSelectedProjectIds = useCallback(
    (ids: string[] | null) => {
      setSelectedProjectIdsState(ids);
      syncUrlParams({
        from: range.from,
        to: range.to,
        developerIds: selectedDeveloperIds,
        projectIds: ids,
        maxLines: maxCommitLines,
      });
    },
    [syncUrlParams, range.from, range.to, selectedDeveloperIds, maxCommitLines],
  );

  const setMaxCommitLines = useCallback(
    (limit: number | null) => {
      setMaxCommitLinesState(limit);
      syncUrlParams({
        from: range.from,
        to: range.to,
        developerIds: selectedDeveloperIds,
        projectIds: selectedProjectIds,
        maxLines: limit,
      });
    },
    [syncUrlParams, range.from, range.to, selectedDeveloperIds, selectedProjectIds],
  );

  const resetFilters = useCallback(() => {
    const defaults = createDefaultRange();
    setRange(defaults);
    setSelectedDeveloperIdsState(null);
    setSelectedProjectIdsState(null);
    setMaxCommitLinesState(null);
    syncUrlParams({
      from: defaults.from,
      to: defaults.to,
      developerIds: null,
      projectIds: null,
      maxLines: null,
      clearDates: true,
    });
  }, [syncUrlParams]);

  const getEffectiveDeveloperIds = useCallback(
    (allDeveloperIds: string[]) => {
      if (selectedDeveloperIds === null) {
        return allDeveloperIds;
      }
      const activeSet = new Set(allDeveloperIds);
      return selectedDeveloperIds.filter((id) => activeSet.has(id));
    },
    [selectedDeveloperIds],
  );

  const getEffectiveProjectIds = useCallback(
    (allProjectIds: string[]) => {
      if (selectedProjectIds === null) {
        return allProjectIds;
      }
      const activeSet = new Set(allProjectIds);
      return selectedProjectIds.filter((id) => activeSet.has(id));
    },
    [selectedProjectIds],
  );

  const buildParams = useCallback(
    (options: {
      allDeveloperIds: string[];
      allProjectIds: string[];
      fixedDeveloperId?: string;
      fixedProjectId?: string;
    }) =>
      buildReportFilterParams({
        from: range.from,
        to: range.to,
        selectedDeveloperIds,
        selectedProjectIds,
        allDeveloperIds: options.allDeveloperIds,
        allProjectIds: options.allProjectIds,
        fixedDeveloperId: options.fixedDeveloperId,
        fixedProjectId: options.fixedProjectId,
        tz: timezone,
        maxCommitLines,
      }),
    [range.from, range.to, selectedDeveloperIds, selectedProjectIds, timezone, maxCommitLines],
  );

  const buildShareUrl = useCallback(
    (extraParams?: Record<string, string | undefined>) => {
      const merged: Record<string, string | number | boolean | undefined> = {
        from: range.from,
        to: range.to,
        developer_ids: selectedDeveloperIds !== null ? selectedDeveloperIds.join(",") : undefined,
        project_ids: selectedProjectIds !== null ? selectedProjectIds.join(",") : undefined,
        max_commit_lines: maxCommitLines !== null ? maxCommitLines : undefined,
      };
      const existingStackBy = searchParams.get("stack_by");
      if (existingStackBy === "developer" || existingStackBy === "project") {
        merged.stack_by = existingStackBy;
      }
      if (extraParams) {
        for (const [key, val] of Object.entries(extraParams)) {
          if (val !== undefined) {
            merged[key] = val;
          }
        }
      }
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      return `${origin}${location.pathname}${buildQueryString(merged)}`;
    },
    [
      location.pathname,
      range.from,
      range.to,
      selectedDeveloperIds,
      selectedProjectIds,
      maxCommitLines,
      searchParams,
    ],
  );

  const value = useMemo<FilterContextValue>(
    () => ({
      from: range.from,
      to: range.to,
      timezone,
      selectedDeveloperIds,
      selectedProjectIds,
      maxCommitLines,
      setDateRange,
      setSelectedDeveloperIds,
      setSelectedProjectIds,
      setMaxCommitLines,
      resetFilters,
      getEffectiveDeveloperIds,
      getEffectiveProjectIds,
      buildParams,
      buildShareUrl,
    }),
    [
      range.from,
      range.to,
      timezone,
      selectedDeveloperIds,
      selectedProjectIds,
      maxCommitLines,
      setDateRange,
      setSelectedDeveloperIds,
      setSelectedProjectIds,
      setMaxCommitLines,
      resetFilters,
      getEffectiveDeveloperIds,
      getEffectiveProjectIds,
      buildParams,
      buildShareUrl,
    ],
  );

  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

/**
 * Reads global filter state and mutators from `FilterContext`.
 *
 * @returns Current filter context value.
 * @throws {Error} When called outside a `FilterProvider`.
 */
export function useFilters(): FilterContextValue {
  const ctx = useContext(FilterContext);
  if (!ctx) {
    throw new Error("useFilters must be used inside a FilterProvider");
  }
  return ctx;
}
