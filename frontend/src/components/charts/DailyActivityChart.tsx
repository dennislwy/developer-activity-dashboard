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
import { formatShortDay, formatSummaryDate, isDateRangeMoreThanTwoMonths } from "@/lib/dates";
import { cn, formatNumber } from "@/lib/utils";
import type { DailyBucketItem, DailySeriesItem } from "@/types/api";
import { BucketedActivityChart } from "@/components/charts/BucketedActivityChart";
import { mapMonthlyBuckets } from "@/components/charts/timeBuckets";
import type { StackedSeriesMeta } from "@/components/charts/StackedCategoryChart";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Props accepted by `DailyActivityChart`.
 */
export interface DailyActivityChartProps {
  /** Card title (shown in Daily mode). */
  title: string;
  /** Card subtitle (shown in Daily mode). */
  subtitle: string;
  /** Optional card title when auto-switched to Monthly mode (defaults to `"Code activity (Monthly)"`). */
  monthlyTitle?: string;
  /** Optional card subtitle when auto-switched to Monthly mode. */
  monthlySubtitle?: string;
  /** Optional inclusive start date (`YYYY-MM-DD`); with `to`, switches to Monthly when range exceeds 2 months. */
  from?: string;
  /** Optional inclusive end date (`YYYY-MM-DD`); with `from`, switches to Monthly when range exceeds 2 months. */
  to?: string;
  /** Zero-filled calendar day buckets returned by `GET /api/v1/analytics/daily`. */
  days: DailyBucketItem[];
  /** Metadata (name and fixed colour) for each stackable entity. */
  series: StackedSeriesMeta[];
  /** Whether data is currently loading. */
  isLoading?: boolean;
  /** Message displayed when there is no activity across the date range. */
  emptyMessage?: string;
}

interface DailyChartDatum {
  date: string;
  weekday: string;
  totalLines: number;
  __zeroTop: number;
  __byId: Record<string, DailySeriesItem>;
  [seriesKey: string]: unknown;
}

interface TwoLineTickProps {
  x?: number;
  y?: number;
  payload?: { value?: string };
  weekdayByDate: Record<string, string>;
  isDark: boolean;
}

function TwoLineDateTick({ x = 0, y = 0, payload, weekdayByDate, isDark }: TwoLineTickProps) {
  const iso = payload?.value ?? "";
  if (!iso) {
    return null;
  }
  const dayLabel = formatShortDay(iso);
  const weekday = weekdayByDate[iso] ?? "";

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={12}
        textAnchor="middle"
        fill={isDark ? "#eef0f6" : "#191c21"}
        fontSize={11}
        fontWeight={600}
      >
        {dayLabel}
      </text>
      <text
        x={0}
        y={26}
        textAnchor="middle"
        fill={isDark ? "#98a0b8" : "#777886"}
        fontSize={10}
        fontWeight={500}
      >
        {weekday}
      </text>
    </g>
  );
}

interface DailyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: DailyChartDatum }>;
  series: StackedSeriesMeta[];
  hoveredSeriesId: string | null;
}

function DailyTooltip({ active, payload, series, hoveredSeriesId }: DailyTooltipProps) {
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
    <div className="min-w-[255px] overflow-hidden rounded-xl border border-[#d9d2f7] bg-white text-xs shadow-[0_12px_28px_rgba(32,20,76,0.14)]">
      <div className="flex items-center justify-between gap-4 border-b border-[#eceef7] bg-[#f8f8fd] px-3 py-2">
        <span className="font-semibold text-[#191c21]">
          {formatSummaryDate(row.date)} ({row.weekday})
        </span>
        <span className="font-bold text-[#4d15c9] tabular-nums">
          {formatNumber(row.totalLines)} lines
        </span>
      </div>
      {activeItems.length === 0 ? (
        <div className="px-3 py-2.5 text-[#777886]">No commits recorded on this day.</div>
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
 * Daily stacked bar chart rendering every calendar day in range with two-line date ticks and horizontal scroll.
 *
 * @param props - Heading, daily buckets, stack series metadata, and loading/empty state props.
 * @returns Styled card containing a scrollable Recharts daily bar chart and legend.
 */
const COLLAPSED_LEGEND_LIMIT = 10;

export function DailyActivityChart({
  title,
  subtitle,
  monthlyTitle = "Code activity (Monthly)",
  monthlySubtitle,
  from,
  to,
  days,
  series,
  isLoading = false,
  emptyMessage = "No daily activity recorded for the selected filters.",
}: DailyActivityChartProps) {
  const { isDark } = useTheme();
  const [hoveredSeriesId, setHoveredSeriesId] = useState<string | null>(null);
  const [legendExpanded, setLegendExpanded] = useState(false);
  const showMonthly = useMemo(
    () => Boolean(from && to && isDateRangeMoreThanTwoMonths(from, to)),
    [from, to],
  );
  const monthlyBuckets = useMemo(
    () => (showMonthly ? mapMonthlyBuckets(days) : []),
    [showMonthly, days],
  );
  const hasAnyActivity = useMemo(() => days.some((day) => day.total_lines > 0), [days]);
  const activeSeries = useMemo(
    () =>
      series.filter((meta) =>
        days.some((day) => day.series.some((s) => s.id === meta.id && s.total_lines > 0)),
      ),
    [days, series],
  );
  const legendSeries = useMemo(() => {
    const totals = new Map<string, number>();
    for (const day of days) {
      for (const item of day.series) {
        totals.set(item.id, (totals.get(item.id) ?? 0) + item.total_lines);
      }
    }
    return [...activeSeries].sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0));
  }, [activeSeries, days]);
  const canCollapseLegend = legendSeries.length > COLLAPSED_LEGEND_LIMIT;
  const visibleLegendSeries =
    canCollapseLegend && !legendExpanded
      ? legendSeries.slice(0, COLLAPSED_LEGEND_LIMIT)
      : legendSeries;
  const hiddenLegendCount = legendSeries.length - visibleLegendSeries.length;

  const { weekdayByDate, chartData } = useMemo(() => {
    const weekdays: Record<string, string> = {};
    const rows: DailyChartDatum[] = days.map((day) => {
      weekdays[day.date] = day.weekday;
      const byId: Record<string, DailySeriesItem> = {};
      for (const item of day.series) {
        byId[item.id] = item;
      }
      const datum: DailyChartDatum = {
        date: day.date,
        weekday: day.weekday,
        totalLines: day.total_lines,
        __zeroTop: 0,
        __byId: byId,
      };
      for (const meta of activeSeries) {
        datum[meta.id] = byId[meta.id]?.total_lines ?? 0;
      }
      return datum;
    });
    return { weekdayByDate: weekdays, chartData: rows };
  }, [days, activeSeries]);

  const needsScroll = days.length > 14;
  const minChartWidth = Math.max(days.length * 52, 620);

  if (showMonthly) {
    const resolvedMonthlySubtitle =
      monthlySubtitle ?? subtitle.replace(/each (?:calendar )?day/i, "each calendar month");
    return (
      <BucketedActivityChart
        title={monthlyTitle}
        subtitle={resolvedMonthlySubtitle}
        buckets={monthlyBuckets}
        series={series}
        isLoading={isLoading}
        emptyMessage="No monthly activity recorded for the selected filters."
        emptyBucketMessage="No commits recorded in this month."
        minScrollWidth={monthlyBuckets.length > 12 ? monthlyBuckets.length * 64 : undefined}
      />
    );
  }

  return (
    <section className="surface-card flex flex-col p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">{subtitle}</p>
        </div>
        {needsScroll && hasAnyActivity && (
          <span className="rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-[11px] font-medium text-[#4d15c9]">
            Scroll horizontally for all {days.length} days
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
            <div style={{ minWidth: needsScroll ? minChartWidth : undefined }} className="h-[285px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 24, right: 12, left: 0, bottom: 20 }}
                  barCategoryGap="24%"
                  onMouseLeave={() => setHoveredSeriesId(null)}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? "#262b3d" : "#eceef7"}
                  />
                  <XAxis
                    dataKey="date"
                    tick={<TwoLineDateTick weekdayByDate={weekdayByDate} isDark={isDark} />}
                    tickLine={false}
                    axisLine={{ stroke: isDark ? "#262b3d" : "#e6e7f2" }}
                    interval={0}
                    height={40}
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
                      <DailyTooltip series={activeSeries} hoveredSeriesId={hoveredSeriesId} />
                    }
                  />
                  {activeSeries.map((meta) => (
                    <Bar
                      key={meta.id}
                      dataKey={meta.id}
                      stackId="daily"
                      fill={meta.color}
                      fillOpacity={
                        hoveredSeriesId !== null && hoveredSeriesId !== meta.id ? 0.35 : 1
                      }
                      maxBarSize={42}
                      isAnimationActive={false}
                      onMouseEnter={() => setHoveredSeriesId(meta.id)}
                      onMouseLeave={() =>
                        setHoveredSeriesId((prev) => (prev === meta.id ? null : prev))
                      }
                    />
                  ))}
                  <Bar
                    dataKey="__zeroTop"
                    stackId="daily"
                    fill="transparent"
                    maxBarSize={42}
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
                  <span className={cn("font-medium", isTargeted ? "text-[#4d15c9]" : "text-[#191c21]")}>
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
