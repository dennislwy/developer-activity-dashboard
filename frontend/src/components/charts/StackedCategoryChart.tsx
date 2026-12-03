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
import { formatNumber, wrapAxisLabel } from "@/lib/utils";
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
}

function WrappedCategoryTick({ x = 0, y = 0, payload }: WrappedCategoryTickProps) {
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
          fill="#5e5f6a"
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
}

function StackedTooltip({ active, payload, series }: CustomTooltipProps) {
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

  return (
    <div className="min-w-[230px] rounded-xl border border-[#d9d2f7] bg-white p-3 text-xs shadow-[0_12px_28px_rgba(32,20,76,0.14)]">
      <div className="mb-2 flex items-center justify-between gap-4 border-b border-[#eceef7] pb-1.5">
        <span className="font-semibold text-[#191c21]">{row.label}</span>
        <span className="font-bold text-[#4d15c9] tabular-nums">
          {formatNumber(row.totalLines)} lines
        </span>
      </div>
      <div className="space-y-1.5">
        {activeSeries.map(({ meta, stats }) => (
          <div key={meta.id} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: meta.color }}
              />
              <span className="truncate font-medium text-[#191c21]">{meta.name}</span>
            </span>
            <span className="shrink-0 space-x-1.5 tabular-nums">
              <span className="font-medium text-[#0e6746]">+{formatNumber(stats.added)}</span>
              <span className="font-medium text-[#93000a]">−{formatNumber(stats.removed)}</span>
              <span className="font-semibold text-[#191c21]">{formatNumber(stats.totalLines)}</span>
            </span>
          </div>
        ))}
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
export function StackedCategoryChart({
  title,
  subtitle,
  rows,
  series,
  isLoading = false,
  emptyMessage = "No code activity found for the selected filters.",
  onCategoryClick,
}: StackedCategoryChartProps) {
  const nonEmptyRows = rows.filter((row) => row.totalLines > 0);
  const activeSeries = series.filter((s) =>
    nonEmptyRows.some((row) => (row.segments[s.id]?.totalLines ?? 0) > 0),
  );

  const chartData: ChartDatum[] = nonEmptyRows.map((row) => {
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
  });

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
          <div className="overflow-x-auto pb-1">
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
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eceef7" />
                  <XAxis
                    dataKey="label"
                    tick={<WrappedCategoryTick />}
                    tickLine={false}
                    axisLine={{ stroke: "#e6e7f2" }}
                    interval={0}
                    height={xAxisHeight}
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
                    content={<StackedTooltip series={activeSeries} />}
                  />
                  {activeSeries.map((s) => (
                    <Bar
                      key={s.id}
                      dataKey={s.id}
                      stackId="lines"
                      fill={s.color}
                      maxBarSize={54}
                      isAnimationActive={false}
                      className={onCategoryClick ? "cursor-pointer" : undefined}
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
                      style={{ fill: "#191c21", fontSize: 11, fontWeight: 700 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#f0f1f8] pt-3">
            {activeSeries.map((s) => (
              <div key={s.id} className="flex items-center gap-1.5 text-xs text-[#5e5f6a]">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                <span className="font-medium text-[#191c21]">{s.name}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
