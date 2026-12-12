import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ChartSeriesMeta } from "@/hooks/useChartSeriesVisibility";

const COLLAPSED_LEGEND_LIMIT = 10;

/**
 * Props accepted by `InteractiveChartLegend`.
 */
export interface InteractiveChartLegendProps {
  /** Sorted legend entries to render (both visible and hidden). */
  legendSeries: readonly ChartSeriesMeta[];
  /** Currently hidden series IDs. */
  hiddenSeriesIds: ReadonlySet<string>;
  /** Currently hovered series ID (already excluding hidden IDs). */
  hoveredSeriesId: string | null;
  /** Number of active series currently hidden in this chart. */
  hiddenActiveCount: number;
  /** Updates hovered series highlight state. */
  onHoverSeries: (seriesId: string | null) => void;
  /** Toggles visibility for a single series ID. */
  onToggleSeries: (seriesId: string) => void;
  /** Restores all hidden series at once. */
  onShowAllSeries: () => void;
}

/**
 * Collapsible chart legend with hover cross-highlighting and click-to-toggle series visibility.
 */
export function InteractiveChartLegend({
  legendSeries,
  hiddenSeriesIds,
  hoveredSeriesId,
  hiddenActiveCount,
  onHoverSeries,
  onToggleSeries,
  onShowAllSeries,
}: InteractiveChartLegendProps) {
  const [legendExpanded, setLegendExpanded] = useState(false);

  const canCollapseLegend = legendSeries.length > COLLAPSED_LEGEND_LIMIT;
  const visibleLegendSeries =
    canCollapseLegend && !legendExpanded
      ? legendSeries.slice(0, COLLAPSED_LEGEND_LIMIT)
      : legendSeries;
  const hiddenLegendCount = legendSeries.length - visibleLegendSeries.length;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-[#f0f1f8] pt-3">
      {visibleLegendSeries.map((meta) => {
        const isHidden = hiddenSeriesIds.has(meta.id);
        const isTargeted = !isHidden && hoveredSeriesId === meta.id;
        const isDimmed = isHidden || (hoveredSeriesId !== null && !isTargeted);
        return (
          <button
            key={meta.id}
            type="button"
            aria-pressed={!isHidden}
            title={isHidden ? `Show ${meta.name}` : `Hide ${meta.name}`}
            onClick={() => onToggleSeries(meta.id)}
            onMouseEnter={() => {
              if (!isHidden) {
                onHoverSeries(meta.id);
              }
            }}
            onMouseLeave={() => {
              if (hoveredSeriesId === meta.id) {
                onHoverSeries(null);
              }
            }}
            className={cn(
              "flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-0.5 text-xs transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4d15c9]",
              isTargeted
                ? "bg-[#f2f3ff] text-[#4d15c9]"
                : isHidden
                  ? "bg-transparent text-[#777886] hover:bg-[#f2f3ff]/70"
                  : "text-[#5e5f6a] hover:bg-[#f2f3ff]/70",
              isDimmed && "opacity-45",
            )}
          >
            <span
              className={cn(
                "h-2.5 w-2.5 shrink-0 rounded-full transition-opacity",
                isHidden && "opacity-50",
              )}
              style={{ backgroundColor: meta.color }}
              aria-hidden="true"
            />
            <span
              className={cn(
                "font-medium",
                isTargeted
                  ? "text-[#4d15c9]"
                  : isHidden
                    ? "text-[#777886] line-through"
                    : "text-[#191c21]",
              )}
            >
              {meta.name}
            </span>
          </button>
        );
      })}
      {canCollapseLegend && (
        <button
          type="button"
          onClick={() => setLegendExpanded((prev) => !prev)}
          className="rounded-full border border-[#d6d7e4] px-2.5 py-0.5 text-xs font-semibold text-[#4d15c9] transition-colors hover:bg-[#f2f3ff]"
        >
          {legendExpanded ? "Show less" : `+${hiddenLegendCount} more`}
        </button>
      )}
      {hiddenActiveCount > 0 && (
        <button
          type="button"
          onClick={onShowAllSeries}
          className="rounded-full border border-[#d6d7e4] px-2.5 py-0.5 text-xs font-semibold text-[#4d15c9] transition-colors hover:bg-[#f2f3ff]"
        >
          Show all
        </button>
      )}
    </div>
  );
}
