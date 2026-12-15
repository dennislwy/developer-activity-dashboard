import { useCallback, useState } from "react";

/**
 * Supported chart stacking dimensions across Dashboard and Project Group views.
 */
export type ChartStackBy = "developer" | "project";

function readStoredStackBy(storageKey: string, fallback: ChartStackBy): ChartStackBy {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === "developer" || raw === "project") {
      return raw;
    }
  } catch {
    // Ignore storage access restrictions cleanly.
  }
  return fallback;
}

/**
 * React state hook that persists a user's chart stacking selection (`"developer"` or `"project"`)
 * in `localStorage` under `storageKey`.
 *
 * @param storageKey - Unique `localStorage` key for the page or view.
 * @param defaultValue - Fallback selection when nothing valid is stored yet.
 * @returns Current stack dimension and a setter that updates both state and `localStorage`.
 */
export function useChartStackBy(
  storageKey: string,
  defaultValue: ChartStackBy = "developer",
): [ChartStackBy, (next: ChartStackBy) => void] {
  const [stackBy, setStackByState] = useState<ChartStackBy>(() =>
    readStoredStackBy(storageKey, defaultValue),
  );

  const setStackBy = useCallback(
    (next: ChartStackBy) => {
      setStackByState(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        // Ignore storage access restrictions cleanly.
      }
    },
    [storageKey],
  );

  return [stackBy, setStackBy];
}
