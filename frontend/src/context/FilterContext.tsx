import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getTodayIsoDate, shiftIsoDate, type DateRange } from "@/lib/dates";
import { getBrowserTimeZone } from "@/lib/utils";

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
  /** Updates the inclusive date range. */
  setDateRange: (range: DateRange) => void;
  /** Updates the explicit developer selection (`null` selects all). */
  setSelectedDeveloperIds: (ids: string[] | null) => void;
  /** Updates the explicit project selection (`null` selects all). */
  setSelectedProjectIds: (ids: string[] | null) => void;
  /** Restores default `Last 7 days` range and all active developers/projects. */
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
}

const FilterContext = createContext<FilterContextValue | null>(null);

function createDefaultRange(): DateRange {
  const today = getTodayIsoDate();
  return {
    from: shiftIsoDate(today, -6),
    to: today,
  };
}

/**
 * Props accepted by `FilterProvider`.
 */
export interface FilterProviderProps {
  /** Reporting routes sharing the persistent date, developer, and project filters. */
  children: ReactNode;
}

/**
 * Provides persistent global reporting filters across Dashboard, Projects, Developers, and Commits.
 *
 * @param props - Provider props containing child nodes.
 * @returns Context provider for global report filters.
 */
export function FilterProvider({ children }: FilterProviderProps) {
  const timezone = useMemo(() => getBrowserTimeZone(), []);
  const [range, setRange] = useState<DateRange>(() => createDefaultRange());
  const [selectedDeveloperIds, setSelectedDeveloperIds] = useState<string[] | null>(null);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[] | null>(null);

  const setDateRange = useCallback((next: DateRange) => {
    setRange(next.from <= next.to ? next : { from: next.to, to: next.from });
  }, []);

  const resetFilters = useCallback(() => {
    setRange(createDefaultRange());
    setSelectedDeveloperIds(null);
    setSelectedProjectIds(null);
  }, []);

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
      }),
    [range.from, range.to, selectedDeveloperIds, selectedProjectIds, timezone],
  );

  const value = useMemo<FilterContextValue>(
    () => ({
      from: range.from,
      to: range.to,
      timezone,
      selectedDeveloperIds,
      selectedProjectIds,
      setDateRange,
      setSelectedDeveloperIds,
      setSelectedProjectIds,
      resetFilters,
      getEffectiveDeveloperIds,
      getEffectiveProjectIds,
      buildParams,
    }),
    [
      range.from,
      range.to,
      timezone,
      selectedDeveloperIds,
      selectedProjectIds,
      setDateRange,
      resetFilters,
      getEffectiveDeveloperIds,
      getEffectiveProjectIds,
      buildParams,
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
