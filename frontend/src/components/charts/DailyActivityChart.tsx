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
import { formatShortDay, formatSummaryDate } from "@/lib/dates";
import { formatNumber } from "@/lib/utils";
import type { DailyBucketItem, DailySeriesItem } from "@/types/api";
import type { StackedSeriesMeta } from "@/components/charts/StackedCategoryChart";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Props accepted by `DailyActivityChart`.
 */
export interface DailyActivityChartProps {
  /** Card title. */
  title: string;
  /** Card subtitle. */
  subtitle: string;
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
}

function TwoLineDateTick({ x = 0, y = 0, payload, weekdayByDate }: TwoLineTickProps) {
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
        fill="#191c21"
        fontSize={11}
        fontWeight={600}
      >
        {dayLabel}
      </text>
      <text x={0} y={26} textAnchor="middle" fill="#777886" fontSize={10} fontWeight={500}>
        {weekday}
      </text>
    </g>
  );
}

interface DailyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: DailyChartDatum }>;
  series: StackedSeriesMeta[];
}

function DailyTooltip({ active, payload, series }: DailyTooltipProps) {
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

  return (
    <div className="min-w-[235px] rounded-xl border border-[#d9d2f7] bg-white p-3 text-xs shadow-[0_12px_28px_rgba(32,20,76,0.14)]">
      <div className="mb-2 flex items-center justify-between gap-4 border-b border-[#eceef7] pb-1.5">
        <span className="font-semibold text-[#191c21]">
          {formatSummaryDate(row.date)} ({row.weekday})
        </span>
        <span className="font-bold text-[#4d15c9] tabular-nums">
          {formatNumber(row.totalLines)} lines
        </span>
      </div>
      {activeItems.length === 0 ? (
        <div className="text-[#777886]">No commits recorded on this day.</div>
      ) : (
        <div className="space-y-1.5">
          {activeItems.map(({ meta, item }) => (
            <div key={meta.id} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                <span className="truncate font-medium text-[#191c21]">{meta.name}</span>
              </span>
              <span className="shrink-0 space-x-1.5 tabular-nums">
                <span className="font-medium text-[#0e6746]">+{formatNumber(item.added)}</span>
                <span className="font-medium text-[#93000a]">−{formatNumber(item.removed)}</span>
                <span className="font-semibold text-[#191c21]">
                  {formatNumber(item.total_lines)}
                </span>
              </span>
            </div>
          ))}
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
export function DailyActivityChart({
  title,
  subtitle,
  days,
  series,
  isLoading = false,
  emptyMessage = "No daily activity recorded for the selected filters.",
}: DailyActivityChartProps) {
  const hasAnyActivity = days.some((day) => day.total_lines > 0);
  const activeSeries = series.filter((meta) =>
    days.some((day) => day.series.some((s) => s.id === meta.id && s.total_lines > 0)),
  );

  const weekdayByDate: Record<string, string> = {};
  const chartData: DailyChartDatum[] = days.map((day) => {
    weekdayByDate[day.date] = day.weekday;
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

  const needsScroll = days.length > 14;
  const minChartWidth = Math.max(days.length * 52, 620);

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
          <div className="overflow-x-auto pb-1">
            <div style={{ minWidth: needsScroll ? minChartWidth : undefined }} className="h-[285px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 24, right: 12, left: 0, bottom: 20 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eceef7" />
                  <XAxis
                    dataKey="date"
                    tick={<TwoLineDateTick weekdayByDate={weekdayByDate} />}
                    tickLine={false}
                    axisLine={{ stroke: "#e6e7f2" }}
                    interval={0}
                    height={40}
                  />
                  <YAxis
                    tick={{ fill: "#777886", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                    tickFormatter={(value: number) => formatNumber(value)}
                  />
                  <Tooltip
                    cursor={{ fill: "#f2f3ff", fillOpacity: 0.6 }}
                    content={<DailyTooltip series={activeSeries} />}
                  />
                  {activeSeries.map((meta) => (
                    <Bar
                      key={meta.id}
                      dataKey={meta.id}
                      stackId="daily"
                      fill={meta.color}
                      maxBarSize={42}
                      isAnimationActive={false}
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
                      style={{ fill: "#191c21", fontSize: 11, fontWeight: 700 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#f0f1f8] pt-3">
            {activeSeries.map((meta) => (
              <div key={meta.id} className="flex items-center gap-1.5 text-xs text-[#5e5f6a]">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: meta.color }}
                  aria-hidden="true"
                />
                <span className="font-medium text-[#191c21]">{meta.name}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
