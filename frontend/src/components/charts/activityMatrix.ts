import { parseIsoDateUtc, shiftIsoDate } from "@/lib/dates";
import type { DailyBucketItem } from "@/types/api";

/**
 * Metric controlling cell colour intensity in `ActivityMatrixChart`.
 */
export type ActivityMatrixMetric = "commits" | "lines";

/**
 * Discrete heat-map intensity level from `0` (empty) through `4` (highest).
 */
export type ActivityMatrixLevel = 0 | 1 | 2 | 3 | 4;

/**
 * Single calendar slot inside a Sunday-to-Saturday week column.
 */
export interface ActivityMatrixCell {
  /** ISO calendar date (`YYYY-MM-DD`). */
  date: string;
  /** Preformatted full date for tooltips and accessible labels (e.g. `"Saturday, March 14, 2026"`). */
  formattedDate: string;
  /** `true` when this slot lies inside `[windowFrom, windowTo]`; `false` for leading/trailing padding. */
  inWindow: boolean;
  /** Sunday-based weekday index (`0` = Sunday .. `6` = Saturday). */
  dayOfWeek: number;
  /** Week column index (`0`-based from left to right). */
  weekIndex: number;
  /** Total commits recorded on this date. */
  commits: number;
  /** Total lines added + removed recorded on this date. */
  totalLines: number;
  /** Computed intensity level (`0`–`4`) for the selected metric. */
  level: ActivityMatrixLevel;
}

/**
 * Month heading positioned above the first week column where that month appears.
 */
export interface ActivityMatrixMonthLabel {
  /** Zero-based week column index where the label aligns. */
  weekIndex: number;
  /** Short month name (e.g. `"Dec"`, `"Jan"`). */
  label: string;
}

/**
 * Complete normalized grid ready for rendering in `ActivityMatrixChart`.
 */
export interface ActivityMatrixGrid {
  /** Inclusive start date (`YYYY-MM-DD`) of the displayed trailing window. */
  windowFrom: string;
  /** Inclusive end date (`YYYY-MM-DD`) of the displayed trailing window. */
  windowTo: string;
  /** Ordered Sunday-start week columns, each containing exactly 7 day cells (`Sun`–`Sat`). */
  weeks: ActivityMatrixCell[][];
  /** Non-overlapping month labels positioned above the week columns. */
  monthLabels: ActivityMatrixMonthLabel[];
  /** Sum of commits across all in-window days. */
  totalCommits: number;
  /** Sum of lines changed across all in-window days. */
  totalLines: number;
  /** Count of in-window days with at least one commit or line change. */
  activeDays: number;
}

const shortMonthFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

const fullDateFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Formats an ISO date (`YYYY-MM-DD`) for the matrix tooltip heading (e.g. `"Saturday, March 14, 2026"`).
 *
 * @param iso - Calendar date string (`YYYY-MM-DD`).
 * @returns Full weekday and date string in UTC.
 */
export function formatMatrixFullDate(iso: string): string {
  return fullDateFormatter.format(parseIsoDateUtc(iso));
}

/**
 * Computes quartile thresholds `[q1, q2, q3]` from positive daily metric values so levels `1..4`
 * stay balanced even when one outlier day has unusually high volume.
 *
 * @param positiveValues - Sorted or unsorted positive daily values (`> 0`).
 * @returns Three inclusive upper cutoffs for levels 1, 2, and 3.
 */
function computeQuartileThresholds(positiveValues: number[]): [number, number, number] {
  if (positiveValues.length === 0) {
    return [0, 0, 0];
  }
  const sorted = [...positiveValues].sort((a, b) => a - b);
  const maxVal = sorted[sorted.length - 1] ?? 1;
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] ?? maxVal;
  const q1 = at(0.25);
  const q2 = at(0.5);
  const q3 = at(0.75);

  // Fall back to proportional max quartiles when values cluster tightly (e.g. all 1s or tiny sample).
  if (q1 === q3) {
    return [maxVal * 0.25, maxVal * 0.5, maxVal * 0.75];
  }
  return [q1, q2, q3];
}

/**
 * Maps a raw daily count to a discrete intensity level (`0`–`4`) using precomputed thresholds.
 *
 * @param value - Daily metric value (commits or lines changed).
 * @param thresholds - Upper bounds for levels 1, 2, and 3.
 * @returns Heat-map level `0` through `4`.
 */
export function resolveActivityLevel(
  value: number,
  thresholds: [number, number, number],
): ActivityMatrixLevel {
  if (value <= 0) {
    return 0;
  }
  const [t1, t2, t3] = thresholds;
  if (value <= t1) {
    return 1;
  }
  if (value <= t2) {
    return 2;
  }
  if (value <= t3) {
    return 3;
  }
  return 4;
}

/**
 * Builds a Sunday-to-Saturday calendar heat-map grid covering `[windowFrom, windowTo]`.
 *
 * @param windowFrom - Inclusive start date (`YYYY-MM-DD`), typically `windowTo - 364 days`.
 * @param windowTo - Inclusive end date (`YYYY-MM-DD`).
 * @param days - Daily buckets returned by `GET /api/v1/analytics/daily`.
 * @param metric - Metric (`"commits"` or `"lines"`) driving colour intensity.
 * @returns Normalized week columns, month headers, and aggregate totals.
 */
export function buildActivityMatrixGrid(
  windowFrom: string,
  windowTo: string,
  days: DailyBucketItem[],
  metric: ActivityMatrixMetric,
): ActivityMatrixGrid {
  if (!windowFrom || !windowTo || windowTo < windowFrom) {
    return {
      windowFrom,
      windowTo,
      weeks: [],
      monthLabels: [],
      totalCommits: 0,
      totalLines: 0,
      activeDays: 0,
    };
  }

  const byDate = new Map<string, { commits: number; totalLines: number }>();
  for (const day of days) {
    let commits = 0;
    for (const item of day.series) {
      commits += item.commits;
    }
    byDate.set(day.date, { commits, totalLines: day.total_lines });
  }

  // First pass: collect positive values inside the window for quartile scaling and totals.
  const positiveValues: number[] = [];
  let totalCommits = 0;
  let totalLines = 0;
  let activeDays = 0;

  let cursor = windowFrom;
  while (cursor <= windowTo) {
    const entry = byDate.get(cursor);
    const commits = entry?.commits ?? 0;
    const lines = entry?.totalLines ?? 0;
    totalCommits += commits;
    totalLines += lines;
    if (commits > 0 || lines > 0) {
      activeDays += 1;
    }
    const metricValue = metric === "commits" ? commits : lines;
    if (metricValue > 0) {
      positiveValues.push(metricValue);
    }
    cursor = shiftIsoDate(cursor, 1);
  }

  const thresholds = computeQuartileThresholds(positiveValues);

  // Align grid boundaries to full Sunday-to-Saturday weeks like GitLab / GitHub contribution grids.
  const startDayOfWeek = parseIsoDateUtc(windowFrom).getUTCDay();
  const endDayOfWeek = parseIsoDateUtc(windowTo).getUTCDay();
  const gridStart = shiftIsoDate(windowFrom, -startDayOfWeek);
  const gridEnd = shiftIsoDate(windowTo, 6 - endDayOfWeek);

  const weeks: ActivityMatrixCell[][] = [];
  const rawMonthLabels: ActivityMatrixMonthLabel[] = [];
  let prevMonthKey = "";
  let currentDate = gridStart;
  let weekIndex = 0;

  while (currentDate <= gridEnd) {
    const column: ActivityMatrixCell[] = [];
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
      const inWindow = currentDate >= windowFrom && currentDate <= windowTo;
      const entry = inWindow ? byDate.get(currentDate) : undefined;
      const commits = entry?.commits ?? 0;
      const lines = entry?.totalLines ?? 0;
      const metricValue = metric === "commits" ? commits : lines;

      if (inWindow) {
        const monthKey = currentDate.slice(0, 7);
        if (monthKey !== prevMonthKey) {
          prevMonthKey = monthKey;
          rawMonthLabels.push({
            weekIndex,
            label: shortMonthFormatter.format(parseIsoDateUtc(`${monthKey}-01`)),
          });
        }
      }

      column.push({
        date: currentDate,
        formattedDate: inWindow ? formatMatrixFullDate(currentDate) : "",
        inWindow,
        dayOfWeek,
        weekIndex,
        commits,
        totalLines: lines,
        level: inWindow ? resolveActivityLevel(metricValue, thresholds) : 0,
      });

      currentDate = shiftIsoDate(currentDate, 1);
    }
    weeks.push(column);
    weekIndex += 1;
  }

  // Drop the very first month label when the second month starts within 2 columns to avoid text collision.
  const monthLabels: ActivityMatrixMonthLabel[] = [];
  for (let i = 0; i < rawMonthLabels.length; i += 1) {
    const current = rawMonthLabels[i];
    const next = rawMonthLabels[i + 1];
    if (i === 0 && next && next.weekIndex - current.weekIndex < 2) {
      continue;
    }
    monthLabels.push(current);
  }

  return {
    windowFrom,
    windowTo,
    weeks,
    monthLabels,
    totalCommits,
    totalLines,
    activeDays,
  };
}
