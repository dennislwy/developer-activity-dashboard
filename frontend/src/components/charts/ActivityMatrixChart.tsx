import { useEffect, useMemo, useState } from "react";
import { useTheme } from "@/context/ThemeContext";
import { formatSummaryDate } from "@/lib/dates";
import { cn, formatNumber } from "@/lib/utils";
import type { DailyBucketItem } from "@/types/api";
import { Skeleton } from "@/components/ui/skeleton";
import {
  buildActivityMatrixGrid,
  type ActivityMatrixCell,
  type ActivityMatrixLevel,
  type ActivityMatrixMetric,
} from "@/components/charts/activityMatrix";

/**
 * Props accepted by `ActivityMatrixChart`.
 */
export interface ActivityMatrixChartProps {
  /** Card title (defaults to `"Activity matrix"`). */
  title?: string;
  /** Inclusive start date (`YYYY-MM-DD`) of the displayed trailing 12-month window. */
  windowFrom: string;
  /** Inclusive end date (`YYYY-MM-DD`) of the displayed trailing 12-month window. */
  windowTo: string;
  /** Zero-filled daily buckets covering `[windowFrom, windowTo]`. */
  days: DailyBucketItem[];
  /** Currently active FilterBar start date (`YYYY-MM-DD`) used to highlight a selected single day. */
  selectedFrom?: string;
  /** Currently active FilterBar end date (`YYYY-MM-DD`) used to highlight a selected single day. */
  selectedTo?: string;
  /** Whether the trailing-year daily query is currently loading. */
  isLoading?: boolean;
  /** Callback invoked when the user clicks an in-window day cell. */
  onSelectDay?: (isoDate: string) => void;
}

const LIGHT_LEVEL_COLORS: Record<ActivityMatrixLevel, string> = {
  0: "#eceef5",
  1: "#a8cff7",
  2: "#5c9ce6",
  3: "#2f6db8",
  4: "#1b3f73",
};

const DARK_LEVEL_COLORS: Record<ActivityMatrixLevel, string> = {
  0: "#222738",
  1: "#1b385c",
  2: "#235694",
  3: "#3b82d6",
  4: "#7cb7ff",
};

const WEEKDAY_ROW_LABELS: ReadonlyArray<string> = ["", "M", "", "W", "", "F", ""];
const LEGEND_LEVELS: ReadonlyArray<ActivityMatrixLevel> = [0, 1, 2, 3, 4];

interface TooltipAnchor {
  cell: ActivityMatrixCell;
  left: number;
  top: number;
  placement: "above" | "below";
}

/**
 * GitLab-style 52-week calendar heat-map matrix showing daily commit or line-change intensity
 * with a Commits / Lines toggle, hover tooltip, and click-to-filter day selection.
 *
 * @param props - Window boundaries, daily buckets, active selection, and day-click callback.
 * @returns Styled card displaying the activity matrix, metric toggle, and intensity legend.
 */
export function ActivityMatrixChart({
  title = "Activity matrix",
  windowFrom,
  windowTo,
  days,
  selectedFrom,
  selectedTo,
  isLoading = false,
  onSelectDay,
}: ActivityMatrixChartProps) {
  const { isDark } = useTheme();
  const [metric, setMetric] = useState<ActivityMatrixMetric>("commits");
  const [tooltip, setTooltip] = useState<TooltipAnchor | null>(null);

  const matrix = useMemo(
    () => buildActivityMatrixGrid(windowFrom, windowTo, days, metric),
    [windowFrom, windowTo, days, metric],
  );

  useEffect(() => {
    if (!tooltip) {
      return;
    }
    const handleScroll = () => setTooltip(null);
    window.addEventListener("scroll", handleScroll, true);
    return () => window.removeEventListener("scroll", handleScroll, true);
  }, [tooltip]);

  const palette = isDark ? DARK_LEVEL_COLORS : LIGHT_LEVEL_COLORS;
  const activeSingleDay = selectedFrom && selectedTo && selectedFrom === selectedTo ? selectedFrom : null;

  function showTooltipForCell(cell: ActivityMatrixCell, target: HTMLElement) {
    const cellRect = target.getBoundingClientRect();
    const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1280;
    const rawLeft = cellRect.left + cellRect.width / 2;
    const minLeft = 110;
    const maxLeft = Math.max(minLeft, viewportWidth - 110);
    const placeBelow = cellRect.top < 76;
    setTooltip({
      cell,
      left: Math.min(Math.max(rawLeft, minLeft), maxLeft),
      top: placeBelow ? cellRect.bottom + 8 : cellRect.top - 8,
      placement: placeBelow ? "below" : "above",
    });
  }

  const rangeCaption =
    windowFrom && windowTo
      ? `${formatSummaryDate(windowFrom)} – ${formatSummaryDate(windowTo)}`
      : "";

  const subtitle = isLoading
    ? "Loading 12-month daily activity…"
    : `${formatNumber(matrix.totalCommits)} ${matrix.totalCommits === 1 ? "commit" : "commits"} · ${formatNumber(matrix.totalLines)} lines changed across ${formatNumber(matrix.activeDays)} active ${matrix.activeDays === 1 ? "day" : "days"}${rangeCaption ? ` (${rangeCaption})` : ""}`;

  return (
    <section className="surface-card flex flex-col p-5" aria-label={title}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a] tabular-nums">{subtitle}</p>
        </div>

        <div
          role="group"
          aria-label="Activity matrix metric"
          className="inline-flex items-center rounded-lg border border-[#e2e3ef] bg-[#f8f8fd] p-0.5 dark:border-[#2a3044] dark:bg-[#1a1e2c]"
        >
          <button
            type="button"
            aria-pressed={metric === "commits"}
            onClick={() => setMetric("commits")}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-semibold transition-colors",
              metric === "commits"
                ? "bg-white text-[#4d15c9] shadow-xs dark:bg-[#2a2352] dark:text-[#c4b5fd]"
                : "text-[#5e5f6a] hover:text-[#191c21] dark:text-[#9aa1b8] dark:hover:text-[#eef0f6]",
            )}
          >
            Commits
          </button>
          <button
            type="button"
            aria-pressed={metric === "lines"}
            onClick={() => setMetric("lines")}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-semibold transition-colors",
              metric === "lines"
                ? "bg-white text-[#4d15c9] shadow-xs dark:bg-[#2a2352] dark:text-[#c4b5fd]"
                : "text-[#5e5f6a] hover:text-[#191c21] dark:text-[#9aa1b8] dark:hover:text-[#eef0f6]",
            )}
          >
            Lines
          </button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-[175px] w-full rounded-xl" />
      ) : (
        <>
          <div className="overflow-x-auto pb-1" onScroll={() => setTooltip(null)}>
            <div
              className="min-w-[740px] px-1 pt-0.5 pb-1"
              onMouseLeave={() => setTooltip(null)}
            >
              {/* Month labels aligned to the first week column of each month without horizontal overflow */}
              <div className="mb-1.5 flex items-end gap-1.5">
                <div className="w-4 shrink-0" aria-hidden="true" />
                <div className="relative h-4 flex-1">
                  {matrix.monthLabels.map((month) => {
                    const totalWeeks = Math.max(1, matrix.weeks.length);
                    const isNearEnd = month.weekIndex >= totalWeeks - 2;
                    return (
                      <span
                        key={`${month.label}-${month.weekIndex}`}
                        style={
                          isNearEnd
                            ? { right: 0 }
                            : { left: `${(month.weekIndex / totalWeeks) * 100}%` }
                        }
                        className="absolute bottom-0 text-[11px] leading-none font-medium whitespace-nowrap text-[#5e5f6a] dark:text-[#9aa1b8]"
                      >
                        {month.label}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Weekday row labels (M / W / F) + Sunday-to-Saturday heat-map columns */}
              <div className="flex items-stretch gap-1.5">
                <div
                  className="grid w-4 shrink-0 grid-rows-7 gap-[3px] text-[10px] font-medium text-[#777886] dark:text-[#8087a0]"
                  aria-hidden="true"
                >
                  {WEEKDAY_ROW_LABELS.map((label, idx) => (
                    <span key={idx} className="flex items-center justify-end pr-0.5 leading-none">
                      {label}
                    </span>
                  ))}
                </div>

                <div
                  className="grid flex-1 gap-[3px]"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, matrix.weeks.length)}, minmax(0, 1fr))`,
                  }}
                >
                  {matrix.weeks.map((week, weekIdx) => (
                    <div key={weekIdx} className="grid grid-rows-7 gap-[3px]">
                      {week.map((cell) => {
                        if (!cell.inWindow) {
                          return (
                            <span
                              key={cell.date}
                              aria-hidden="true"
                              className="block aspect-square w-full"
                            />
                          );
                        }

                        const isSelected = activeSingleDay === cell.date;
                        const ariaLabel = `${cell.formattedDate}: ${formatNumber(cell.commits)} ${cell.commits === 1 ? "commit" : "commits"}, ${formatNumber(cell.totalLines)} lines changed`;

                        return (
                          <button
                            key={cell.date}
                            type="button"
                            aria-label={ariaLabel}
                            aria-pressed={isSelected}
                            data-date={cell.date}
                            data-level={cell.level}
                            style={{ backgroundColor: palette[cell.level] }}
                            onClick={() => onSelectDay?.(cell.date)}
                            onMouseEnter={(event) => showTooltipForCell(cell, event.currentTarget)}
                            onFocus={(event) => showTooltipForCell(cell, event.currentTarget)}
                            onBlur={() => setTooltip(null)}
                            className={cn(
                              "relative block aspect-square w-full cursor-pointer rounded-[3px] border border-black/[0.04] transition-shadow duration-100 hover:z-10 hover:ring-2 hover:ring-[#2f6db8]/70 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f6db8] focus-visible:ring-offset-1 dark:border-white/[0.04] dark:hover:ring-[#7cb7ff]/70 dark:focus-visible:ring-[#7cb7ff] dark:focus-visible:ring-offset-[#161923]",
                              isSelected &&
                                "z-10 ring-2 ring-[#2f6db8] ring-offset-1 ring-offset-white dark:ring-[#7cb7ff] dark:ring-offset-[#161923]",
                            )}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {tooltip && (
            <div
              role="tooltip"
              style={{ left: tooltip.left, top: tooltip.top }}
              className={cn(
                "pointer-events-none fixed z-50 -translate-x-1/2 rounded-lg bg-[#232733] px-3 py-1.5 text-center text-xs whitespace-nowrap text-white shadow-[0_10px_26px_rgba(15,20,35,0.28)] dark:border dark:border-[#343b54] dark:bg-[#11141e]",
                tooltip.placement === "above" ? "-translate-y-full" : "translate-y-0",
              )}
            >
              <div className="font-semibold tabular-nums">
                {tooltip.cell.commits === 0 && tooltip.cell.totalLines === 0 ? (
                  "No commits"
                ) : metric === "commits" ? (
                  <>
                    {formatNumber(tooltip.cell.commits)}{" "}
                    {tooltip.cell.commits === 1 ? "commit" : "commits"}
                    <span className="font-normal text-[#c5cada]">
                      {" "}
                      · {formatNumber(tooltip.cell.totalLines)} lines
                    </span>
                  </>
                ) : (
                  <>
                    {formatNumber(tooltip.cell.totalLines)} lines
                    <span className="font-normal text-[#c5cada]">
                      {" "}
                      · {formatNumber(tooltip.cell.commits)}{" "}
                      {tooltip.cell.commits === 1 ? "commit" : "commits"}
                    </span>
                  </>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-[#b8bfd4]">
                {tooltip.cell.formattedDate}
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5e5f6a] dark:text-[#9aa1b8]">
            <div className="flex items-center gap-1.5">
              <span>Less</span>
              <div className="flex items-center gap-1" aria-hidden="true">
                {LEGEND_LEVELS.map((level) => (
                  <span
                    key={level}
                    style={{ backgroundColor: palette[level] }}
                    className="h-3 w-3 rounded-[3px] border border-black/[0.05] dark:border-white/[0.06]"
                  />
                ))}
              </div>
              <span>More</span>
            </div>

            <span>
              Click any day to filter · {metric === "commits" ? "Commits" : "Lines changed"} across
              selected repositories.
            </span>
          </div>
        </>
      )}
    </section>
  );
}
