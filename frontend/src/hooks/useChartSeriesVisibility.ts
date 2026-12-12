import { useCallback, useMemo, useState } from "react";

/**
 * Minimal series metadata shared by all stacked chart components and legends.
 */
export interface ChartSeriesMeta {
  /** Stable entity UUID. */
  id: string;
  /** Display name rendered in legends and tooltips. */
  name: string;
  /** Fixed hex colour assigned to this series. */
  color: string;
}

/**
 * Manages hover cross-highlighting and click-to-toggle visibility across a chart's active series.
 *
 * @param activeSeries - Ordered series that have non-zero activity in the current dataset.
 * @returns Filtered visible series plus hover and toggle state handlers.
 */
export function useChartSeriesVisibility<T extends ChartSeriesMeta>(activeSeries: readonly T[]) {
  const [hoveredSeriesId, setHoveredSeriesId] = useState<string | null>(null);
  const [hiddenSeriesIds, setHiddenSeriesIds] = useState<Set<string>>(() => new Set());

  const visibleSeries = useMemo(
    () => activeSeries.filter((item) => !hiddenSeriesIds.has(item.id)),
    [activeSeries, hiddenSeriesIds],
  );

  const hiddenCount = activeSeries.length - visibleSeries.length;
  const effectiveHoveredSeriesId =
    hoveredSeriesId !== null && !hiddenSeriesIds.has(hoveredSeriesId) ? hoveredSeriesId : null;

  const toggleSeries = useCallback((seriesId: string) => {
    setHiddenSeriesIds((prev) => {
      const next = new Set(prev);
      if (next.has(seriesId)) {
        next.delete(seriesId);
      } else {
        next.add(seriesId);
      }
      return next;
    });
    setHoveredSeriesId((prev) => (prev === seriesId ? null : prev));
  }, []);

  const showAllSeries = useCallback(() => {
    setHiddenSeriesIds(new Set());
  }, []);

  return {
    hoveredSeriesId: effectiveHoveredSeriesId,
    setHoveredSeriesId,
    hiddenSeriesIds,
    visibleSeries,
    hiddenCount,
    toggleSeries,
    showAllSeries,
  };
}
