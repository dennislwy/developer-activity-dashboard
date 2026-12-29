import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Supported chart stacking dimensions across Dashboard and Project Group views.
 */
export type ChartStackBy = "developer" | "project";

function parseStackBy(raw: string | null): ChartStackBy | null {
  if (raw === "developer" || raw === "project") {
    return raw;
  }
  return null;
}

function readStoredStackBy(storageKey: string, fallback: ChartStackBy): ChartStackBy {
  try {
    const parsed = parseStackBy(localStorage.getItem(storageKey));
    if (parsed) {
      return parsed;
    }
  } catch {
    // Ignore storage access restrictions cleanly.
  }
  return fallback;
}

/**
 * React state hook that persists a user's chart stacking selection (`"developer"` or `"project"`)
 * in `localStorage` and syncs with the `?stack_by=` URL query parameter for shareable links.
 *
 * @param storageKey - Unique `localStorage` key for the page or view.
 * @param defaultValue - Fallback selection when nothing valid is stored yet.
 * @returns Current stack dimension and a setter that updates state, `localStorage`, and URL params.
 */
export function useChartStackBy(
  storageKey: string,
  defaultValue: ChartStackBy = "developer",
): [ChartStackBy, (next: ChartStackBy) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const [stackBy, setStackByState] = useState<ChartStackBy>(
    () => parseStackBy(searchParams.get("stack_by")) ?? readStoredStackBy(storageKey, defaultValue),
  );

  const setStackBy = useCallback(
    (next: ChartStackBy) => {
      setStackByState(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        // Ignore storage access restrictions cleanly.
      }
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          updated.set("stack_by", next);
          return updated;
        },
        { replace: true },
      );
    },
    [storageKey, setSearchParams],
  );

  return [stackBy, setStackBy];
}
