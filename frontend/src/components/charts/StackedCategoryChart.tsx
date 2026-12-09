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
import { cn, formatNumber, wrapAxisLabel } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Stack series metadata (developer or project) rendered inside `StackedCategoryChart`.
 */
export interface StackedSeriesMeta {
  /** Stable entity UUID. */
  id: string;
  /** Display name rendered in legends and tooltips. */
  name: string;
  /** Fixed hex colour assigned to this series. */
  color: string;
}

/**
 * Per-series detailed metrics carried for rich tooltip rendering.
 */
export interface StackedSegmentMetrics {
  /** Lines added in this segment. */
  added: number;
  /** Lines removed in this segment. */
  removed: number;
  /** Combined lines changed (`added + removed`). */
  totalLines: number;
  /** Commit count in this segment. */
  commits: number;
}

/**
 * Single X-axis category bar row passed to `StackedCategoryChart`.
 */
export interface StackedCategoryRow {
  /** Category entity UUID (project or developer). */
  id: string;
  /** Label shown on the X-axis. */
  label: string;
  /** Combined total lines across all stacked segments. */
  totalLines: number;
  /** Per-series detailed metrics keyed by series ID. */
  segments: Record<string, StackedSegmentMetrics>;
}

/**
 * Props accepted by `StackedCategoryChart`.
 */
export interface StackedCategoryChartProps {
  /** Card title. */
  title: string;
  /** Card subtitle explaining the stacking dimension. */
  subtitle: string;
  /** Ordered category rows plotted on the X-axis. */
  rows: StackedCategoryRow[];
  /** Ordered stack series plotted in each bar. */
  series: StackedSeriesMeta[];
  /** Whether data is currently loading. */
  isLoading?: boolean;
  /** Message displayed when no rows have activity. */
  emptyMessage?: string;
  /** Optional click handler invoked when a category bar is clicked. */
  onCategoryClick?: (categoryId: string) => void;
}

interface ChartDatum {
  id: string;
  label: string;
  totalLines: number;
  __zeroTop: number;
  __segments: Record<string, StackedSegmentMetrics>;
  [seriesKey: string]: unknown;
}

interface WrappedCategoryTickProps {
  x?: number;
  y?: number;
  payload?: { value?: string };
  isDark: boolean;
}

function WrappedCategoryTick({ x = 0, y = 0, payload, isDark }: WrappedCategoryTickProps) {
  const label = payload?.value ?? "";
  if (!label) {
    return null;
  }
  const lines = wrapAxisLabel(label);

  return (
    <g transform={`translate(${x},${y})`}>
      <title>{label}</title>
      {lines.map((line, index) => (
        <text
          key={`${line}-${index}`}
          x={0}
          y={13 + index * 14}
          textAnchor="middle"
          fill={isDark ? "#a7adc2" : "#5e5f6a"}
          fontSize={11}
          fontWeight={500}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartDatum }>;
  series: StackedSeriesMeta[];
  hoveredSeriesId: string | null;
}

function StackedTooltip({ active, payload, series, hoveredSeriesId }: CustomTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) {
    return null;
  }

  const activeSeries = series
    .map((s) => ({ meta: s, stats: row.__segments[s.id] }))
    .filter((entry): entry is { meta: StackedSeriesMeta; stats: StackedSegmentMetrics } =>
      Boolean(entry.stats && entry.stats.totalLines > 0),
    )
    .sort((a, b) => b.stats.totalLines - a.stats.totalLines);

  const hasTargetedItem =
    hoveredSeriesId !== null && activeSeries.some(({ meta }) => meta.id === hoveredSeriesId);

  return (
    <div className="min-w-[255px] overflow-hidden rounded-xl border border-[#d9d2f7] bg-white text-xs shadow-[0_12px_28px_rgba(32,20,76,0.14)]">
      <div className="flex items-center justify-between gap-4 border-b border-[#eceef7] bg-[#f8f8fd] px-3 py-2">
        <span className="font-semibold text-[#191c21]">{row.label}</span>
        <span className="font-bold text-[#4d15c9] tabular-nums">
          {formatNumber(row.totalLines)} lines
        </span>
      </div>
      <div className="space-y-0.5 p-2">
        {activeSeries.map(({ meta, stats }) => {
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
                <span className="font-medium text-[#0e6746]">+{formatNumber(stats.added)}</span>
                <span className="font-medium text-[#93000a]">−{formatNumber(stats.removed)}</span>
                <span className="font-semibold text-[#191c21]">{formatNumber(stats.totalLines)}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Recharts stacked column chart comparing projects or developers with totals and rich tooltips.
 *
 * @param props - Chart heading, category rows, series definitions, loading state, and click handler.
 * @returns Styled card containing a responsive stacked bar chart and legend.
 */
const COLLAPSED_LEGEND_LIMIT = 10;

export function StackedCategoryChart({
  title,
  subtitle,
  rows,
  series,
  isLoading = false,
  emptyMessage = "No code activity found for the selected filters.",
  onCategoryClick,
}: StackedCategoryChartProps) {
  const { isDark } = useTheme();
  const [hoveredSeriesId, setHoveredSeriesId] = useState<string | null>(null);
  const [legendExpanded, setLegendExpanded] = useState(false);
  const nonEmptyRows = useMemo(() => rows.filter((row) => row.totalLines > 0), [rows]);
  const activeSeries = useMemo(
    () =>
      series.filter((s) =>
        nonEmptyRows.some((row) => (row.segments[s.id]?.totalLines ?? 0) > 0),
      ),
    [nonEmptyRows, series],
  );
  const legendSeries = useMemo(() => {
    const totals = new Map<string, number>();
    for (const s of activeSeries) {
      let sum = 0;
      for (const row of nonEmptyRows) {
        sum += row.segments[s.id]?.totalLines ?? 0;
      }
      totals.set(s.id, sum);
    }
    return [...activeSeries].sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0));
  }, [activeSeries, nonEmptyRows]);
  const canCollapseLegend = legendSeries.length > COLLAPSED_LEGEND_LIMIT;
  const visibleLegendSeries =
    canCollapseLegend && !legendExpanded
      ? legendSeries.slice(0, COLLAPSED_LEGEND_LIMIT)
      : legendSeries;
  const hiddenLegendCount = legendSeries.length - visibleLegendSeries.length;

  const chartData: ChartDatum[] = useMemo(
    () =>
      nonEmptyRows.map((row) => {
        const datum: ChartDatum = {
          id: row.id,
          label: row.label,
          totalLines: row.totalLines,
          __zeroTop: 0,
          __segments: row.segments,
        };
        for (const s of activeSeries) {
          datum[s.id] = row.segments[s.id]?.totalLines ?? 0;
        }
        return datum;
      }),
    [nonEmptyRows, activeSeries],
  );

  const maxLineCount = chartData.reduce(
    (max, row) => Math.max(max, wrapAxisLabel(row.label).length),
    1,
  );
  const xAxisHeight = 16 + maxLineCount * 14;
  const slotWidth = maxLineCount > 1 ? 132 : 104;
  const minChartWidth = Math.max(chartData.length * slotWidth, 480);
  const needsScroll = chartData.length * slotWidth > 540;
  const chartHeight = 265 + maxLineCount * 14;

  return (
    <section className="surface-card flex flex-col p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">{subtitle}</p>
        </div>
        {needsScroll && chartData.length > 0 && (
          <span className="rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-[11px] font-medium text-[#4d15c9]">
            Scroll horizontally for all {chartData.length} items
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3 py-4">
          <Skeleton className="h-[250px] w-full rounded-xl" />
          <div className="flex gap-3">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-24" />
          </div>
        </div>
      ) : chartData.length === 0 ? (
        <div className="flex h-[260px] items-center justify-center rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] px-6 text-center text-sm text-[#5e5f6a]">
          {emptyMessage}
        </div>
      ) : (
        <>
          <div className={cn("pb-1", needsScroll && "overflow-x-auto overflow-y-hidden")}>
            <div
              style={{
                minWidth: needsScroll ? minChartWidth : undefined,
                height: chartHeight,
              }}
              className="w-full"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 24, right: 16, left: 0, bottom: 8 }}
                  barCategoryGap="24%"
                  onMouseLeave={() => setHoveredSeriesId(null)}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? "#262b3d" : "#eceef7"}
                  />
                  <XAxis
                    dataKey="label"
                    tick={<WrappedCategoryTick isDark={isDark} />}
                    tickLine={false}
                    axisLine={{ stroke: isDark ? "#262b3d" : "#e6e7f2" }}
                    interval={0}
                    height={xAxisHeight}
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
                      <StackedTooltip series={activeSeries} hoveredSeriesId={hoveredSeriesId} />
                    }
                  />
                  {activeSeries.map((s) => (
                    <Bar
                      key={s.id}
                      dataKey={s.id}
                      stackId="lines"
                      fill={s.color}
                      fillOpacity={hoveredSeriesId !== null && hoveredSeriesId !== s.id ? 0.35 : 1}
                      maxBarSize={54}
                      isAnimationActive={false}
                      className={onCategoryClick ? "cursor-pointer" : undefined}
                      onMouseEnter={() => setHoveredSeriesId(s.id)}
                      onMouseLeave={() =>
                        setHoveredSeriesId((prev) => (prev === s.id ? null : prev))
                      }
                      onClick={(barData) => {
                        const targetId = (barData as { id?: string } | undefined)?.id;
                        if (onCategoryClick && targetId) {
                          onCategoryClick(targetId);
                        }
                      }}
                    />
                  ))}
                  {/* Zero-height cap bar positions the combined total label above every stack regardless of which series sits on top. */}
                  <Bar
                    dataKey="__zeroTop"
                    stackId="lines"
                    fill="transparent"
                    maxBarSize={54}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey="totalLines"
                      position="top"
                      offset={6}
                      formatter={(value: unknown) =>
                        typeof value === "number" && value > 0 ? formatNumber(value) : ""
                      }
                      style={{
                        fill: isDark ? "#eef0f6" : "#191c21",
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-[#f0f1f8] pt-3">
            {visibleLegendSeries.map((s) => {
              const isTargeted = hoveredSeriesId === s.id;
              const isDimmed = hoveredSeriesId !== null && !isTargeted;
              return (
                <div
                  key={s.id}
                  onMouseEnter={() => setHoveredSeriesId(s.id)}
                  onMouseLeave={() =>
                    setHoveredSeriesId((prev) => (prev === s.id ? null : prev))
                  }
                  className={cn(
                    "flex cursor-default items-center gap-1.5 rounded-full px-2 py-0.5 text-xs transition-all",
                    isTargeted ? "bg-[#f2f3ff] text-[#4d15c9]" : "text-[#5e5f6a]",
                    isDimmed && "opacity-45",
                  )}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: s.color }}
                    aria-hidden="true"
                  />
                  <span className={cn("font-medium", isTargeted ? "text-[#4d15c9]" : "text-[#191c21]")}>
                    {s.name}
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
