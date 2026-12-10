import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/context/ThemeContext";
import { cn, formatNumber } from "@/lib/utils";
import type { DailySeriesItem } from "@/types/api";
import type { StackedSeriesMeta } from "@/components/charts/StackedCategoryChart";
import type { ActivityBucket } from "@/components/charts/timeBuckets";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Props accepted by `BucketedActivityChart`.
 */
export interface BucketedActivityChartProps {
  /** Card heading text. */
  title: string;
  /** Card subtitle explaining the chart scope. */
  subtitle: string;
  /** Ordered zero-filled buckets to plot along the X-axis. */
  buckets: ActivityBucket[];
  /** Metadata (name and fixed colour) for each stackable entity. */
  series: StackedSeriesMeta[];
  /** Optional pill badge shown at the top right (for example, the reporting timezone). */
  badge?: string;
  /** Whether data is currently loading. */
  isLoading?: boolean;
  /** Message displayed when all buckets have zero activity. */
  emptyMessage?: string;
  /** Message displayed inside the tooltip when hovering an empty bucket. */
  emptyBucketMessage?: string;
  /** Use compact top-of-bar labels (`1.2k`) to avoid overlap on dense 24-hour charts. */
  compactBarLabels?: boolean;
  /** Minimum inner chart width in pixels when horizontal scrolling is needed. */
  minScrollWidth?: number;
}

interface BucketChartDatum {
  key: string;
  axisLabel: string;
  tooltipLabel: string;
  totalLines: number;
  commits: number;
  __zeroTop: number;
  __byId: Record<string, DailySeriesItem>;
  [seriesKey: string]: unknown;
}

function formatCompactTotal(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return formatNumber(value);
}

interface BucketTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: BucketChartDatum }>;
  series: StackedSeriesMeta[];
  hoveredSeriesId: string | null;
  emptyBucketMessage: string;
}

function BucketTooltip({
  active,
  payload,
  series,
  hoveredSeriesId,
  emptyBucketMessage,
}: BucketTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) {
    return null;
  }

  const activeItems = series
    .map((meta) => ({ meta, item: row.__byId[meta.id] }))
    .filter((entry): entry is { meta: StackedSeriesMeta; item: DailySeriesItem } =>
      Boolean(entry.item && entry.item.total_lines > 0),
    )
    .sort((a, b) => b.item.total_lines - a.item.total_lines);

  const hasTargetedItem =
    hoveredSeriesId !== null && activeItems.some(({ meta }) => meta.id === hoveredSeriesId);

  return (
    <div className="min-w-[265px] overflow-hidden rounded-xl border border-[#d9d2f7] bg-white text-xs shadow-[0_12px_28px_rgba(32,20,76,0.14)]">
      <div className="flex items-center justify-between gap-4 border-b border-[#eceef7] bg-[#f8f8fd] px-3 py-2">
        <span className="font-semibold text-[#191c21]">{row.tooltipLabel}</span>
        <span className="font-bold text-[#4d15c9] tabular-nums">
          {formatNumber(row.totalLines)} lines
          {row.commits > 0 && (
            <span className="ml-1.5 font-medium text-[#5e5f6a]">
              · {formatNumber(row.commits)} {row.commits === 1 ? "commit" : "commits"}
            </span>
          )}
        </span>
      </div>
      {activeItems.length === 0 ? (
        <div className="px-3 py-2.5 text-[#777886]">{emptyBucketMessage}</div>
      ) : (
        <div className="space-y-0.5 p-2">
          {activeItems.map(({ meta, item }) => {
            const isTargeted = hasTargetedItem && hoveredSeriesId === meta.id;
            const isDimmed = hasTargetedItem && !isTargeted;
            return (
              <div
                key={meta.id}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-lg px-2 py-0.5 transition-opacity",
                  isTargeted && "bg-[#f2f3ff] font-semibold",
                  isDimmed && "opacity-50",
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span
                    className={cn(
                      "truncate text-[#191c21]",
                      isTargeted ? "font-semibold" : "font-medium",
                    )}
                  >
                    {meta.name}
                  </span>
                </span>
                <span className="shrink-0 space-x-1.5 tabular-nums">
                  <span className="font-medium text-[#0e6746]">+{formatNumber(item.added)}</span>
                  <span className="font-medium text-[#93000a]">−{formatNumber(item.removed)}</span>
                  <span className="font-semibold text-[#191c21]">
                    {formatNumber(item.total_lines)}
                  </span>
                  <span className="text-[11px] text-[#777886]">({formatNumber(item.commits)})</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Stacked bar chart for fixed-bucket activity distributions such as Weekday (`Mon`–`Sun`)
 * and Hour (`00`–`23`), matching the visual design and legend cross-highlighting of `DailyActivityChart`.
 *
 * @param props - Card copy, normalized buckets, series metadata, and optional formatting flags.
 * @returns Styled card containing a Recharts stacked bar chart and interactive legend.
 */
const COLLAPSED_LEGEND_LIMIT = 10;

export function BucketedActivityChart({
  title,
  subtitle,
  buckets,
  series,
  badge,
  isLoading = false,
  emptyMessage = "No activity recorded for the selected filters.",
  emptyBucketMessage = "No commits recorded in this period.",
  compactBarLabels = false,
  minScrollWidth,
}: BucketedActivityChartProps) {
  const { isDark } = useTheme();
  const [hoveredSeriesId, setHoveredSeriesId] = useState<string | null>(null);
  const [legendExpanded, setLegendExpanded] = useState(false);
  const hasAnyActivity = useMemo(() => buckets.some((bucket) => bucket.totalLines > 0), [buckets]);

  const activeSeries = useMemo(
    () =>
      series.filter((meta) =>
        buckets.some((bucket) => bucket.series.some((s) => s.id === meta.id && s.total_lines > 0)),
      ),
    [buckets, series],
  );
  const legendSeries = useMemo(() => {
    const totals = new Map<string, number>();
    for (const bucket of buckets) {
      for (const item of bucket.series) {
        totals.set(item.id, (totals.get(item.id) ?? 0) + item.total_lines);
      }
    }
    return [...activeSeries].sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0));
  }, [activeSeries, buckets]);
  const canCollapseLegend = legendSeries.length > COLLAPSED_LEGEND_LIMIT;
  const visibleLegendSeries =
    canCollapseLegend && !legendExpanded
      ? legendSeries.slice(0, COLLAPSED_LEGEND_LIMIT)
      : legendSeries;
  const hiddenLegendCount = legendSeries.length - visibleLegendSeries.length;

  const chartData = useMemo<BucketChartDatum[]>(() => {
    return buckets.map((bucket) => {
      const byId: Record<string, DailySeriesItem> = {};
      for (const item of bucket.series) {
        byId[item.id] = item;
      }
      const datum: BucketChartDatum = {
        key: bucket.key,
        axisLabel: bucket.axisLabel,
        tooltipLabel: bucket.tooltipLabel,
        totalLines: bucket.totalLines,
        commits: bucket.commits,
        __zeroTop: 0,
        __byId: byId,
      };
      for (const meta of activeSeries) {
        datum[meta.id] = byId[meta.id]?.total_lines ?? 0;
      }
      return datum;
    });
  }, [buckets, activeSeries]);

  const needsScroll = Boolean(minScrollWidth && buckets.length > 12);

  return (
    <section className="surface-card flex flex-col p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">{subtitle}</p>
        </div>
        {badge && (
          <span className="rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-[11px] font-medium text-[#4d15c9]">
            {badge}
          </span>
        )}
      </div>

      {isLoading ? (
        <Skeleton className="h-[270px] w-full rounded-xl" />
      ) : !hasAnyActivity ? (
        <div className="flex h-[260px] items-center justify-center rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] px-6 text-center text-sm text-[#5e5f6a]">
          {emptyMessage}
        </div>
      ) : (
        <>
          <div className={cn("pb-1", needsScroll && "overflow-x-auto overflow-y-hidden")}>
            <div
              style={{ minWidth: needsScroll ? minScrollWidth : undefined }}
              className="h-[270px] w-full"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 24, right: 10, left: 0, bottom: 8 }}
                  barCategoryGap={buckets.length > 12 ? "18%" : "24%"}
                  onMouseLeave={() => setHoveredSeriesId(null)}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? "#262b3d" : "#eceef7"}
                  />
                  <XAxis
                    dataKey="axisLabel"
                    tick={{
                      fill: isDark ? "#eef0f6" : "#191c21",
                      fontSize: buckets.length > 12 ? 10 : 11,
                      fontWeight: 600,
                    }}
                    tickLine={false}
                    axisLine={{ stroke: isDark ? "#262b3d" : "#e6e7f2" }}
                    interval={0}
                    height={28}
                  />
                  <YAxis
                    tick={{ fill: isDark ? "#98a0b8" : "#777886", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                    tickFormatter={(value: number) => formatNumber(value)}
                  />
                  <Tooltip
                    isAnimationActive={false}
                    wrapperStyle={{ pointerEvents: "none", zIndex: 30 }}
                    cursor={{
                      fill: isDark ? "#382f68" : "#dfe0ff",
                      fillOpacity: isDark ? 0.35 : 0.45,
                    }}
                    content={
                      <BucketTooltip
                        series={activeSeries}
                        hoveredSeriesId={hoveredSeriesId}
                        emptyBucketMessage={emptyBucketMessage}
                      />
                    }
                  />
                  {activeSeries.map((meta) => (
                    <Bar
                      key={meta.id}
                      dataKey={meta.id}
                      stackId="bucket"
                      fill={meta.color}
                      fillOpacity={
                        hoveredSeriesId !== null && hoveredSeriesId !== meta.id ? 0.35 : 1
                      }
                      maxBarSize={buckets.length > 12 ? 26 : 42}
                      isAnimationActive={false}
                      onMouseEnter={() => setHoveredSeriesId(meta.id)}
                      onMouseLeave={() =>
                        setHoveredSeriesId((prev) => (prev === meta.id ? null : prev))
                      }
                    />
                  ))}
                  <Bar
                    dataKey="__zeroTop"
                    stackId="bucket"
                    fill="transparent"
                    maxBarSize={buckets.length > 12 ? 26 : 42}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey="totalLines"
                      position="top"
                      offset={6}
                      formatter={(value: unknown) => {
                        if (typeof value !== "number" || value <= 0) {
                          return "";
                        }
                        return compactBarLabels ? formatCompactTotal(value) : formatNumber(value);
                      }}
                      style={{
                        fill: isDark ? "#eef0f6" : "#191c21",
                        fontSize: compactBarLabels ? 10 : 11,
                        fontWeight: 700,
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-[#f0f1f8] pt-3">
            {visibleLegendSeries.map((meta) => {
              const isTargeted = hoveredSeriesId === meta.id;
              const isDimmed = hoveredSeriesId !== null && !isTargeted;
              return (
                <div
                  key={meta.id}
                  onMouseEnter={() => setHoveredSeriesId(meta.id)}
                  onMouseLeave={() =>
                    setHoveredSeriesId((prev) => (prev === meta.id ? null : prev))
                  }
                  className={cn(
                    "flex cursor-default items-center gap-1.5 rounded-full px-2 py-0.5 text-xs transition-all",
                    isTargeted ? "bg-[#f2f3ff] text-[#4d15c9]" : "text-[#5e5f6a]",
                    isDimmed && "opacity-45",
                  )}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: meta.color }}
                    aria-hidden="true"
                  />
                  <span
                    className={cn("font-medium", isTargeted ? "text-[#4d15c9]" : "text-[#191c21]")}
                  >
                    {meta.name}
                  </span>
                </div>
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
          </div>
        </>
      )}
    </section>
  );
}
