import {
  formatMonthHeading,
  formatShortDay,
  formatSummaryDate,
  getMondayOfWeek,
  parseIsoDateUtc,
} from "@/lib/dates";
import type {
  DailyBucketItem,
  DailySeriesItem,
  HourBucketItem,
  WeekdayBucketItem,
} from "@/types/api";

const shortMonthFormatter = new Intl.DateTimeFormat("en-MY", {
  month: "short",
  timeZone: "UTC",
});

const shortMonthYearFormatter = new Intl.DateTimeFormat("en-MY", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

const shortDayYearFormatter = new Intl.DateTimeFormat("en-MY", {
  day: "numeric",
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

const FULL_WEEKDAY_NAMES: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};

/**
 * Normalized bucket passed into `BucketedActivityChart`.
 */
export interface ActivityBucket {
  /** Unique key for the bucket (e.g. `"Mon"` or `"09"`). */
  key: string;
  /** Short label rendered along the X-axis. */
  axisLabel: string;
  /** Descriptive heading shown in the hover tooltip. */
  tooltipLabel: string;
  /** Combined added + removed lines across all stacked entities in this bucket. */
  totalLines: number;
  /** Total commits across all stacked entities in this bucket. */
  commits: number;
  /** Per-entity breakdown values stacked inside this bucket. */
  series: DailySeriesItem[];
}

/**
 * Converts backend weekday distribution buckets into normalized chart buckets.
 *
 * @param weekdays - Zero-filled Monday-to-Sunday buckets from `/analytics/time-distribution`.
 * @returns Normalized buckets ready for `BucketedActivityChart`.
 */
export function mapWeekdayBuckets(weekdays: WeekdayBucketItem[]): ActivityBucket[] {
  return weekdays.map((item) => ({
    key: item.weekday,
    axisLabel: item.weekday,
    tooltipLabel: FULL_WEEKDAY_NAMES[item.weekday] ?? item.weekday,
    totalLines: item.total_lines,
    commits: item.commits,
    series: item.series,
  }));
}

/**
 * Converts backend hourly distribution buckets (`0`–`23`) into normalized chart buckets.
 *
 * @param hours - Zero-filled local hour buckets from `/analytics/time-distribution`.
 * @returns Normalized buckets with compact 2-digit X-axis labels and full hour ranges in tooltips.
 */
export function mapHourBuckets(hours: HourBucketItem[]): ActivityBucket[] {
  return hours.map((item) => {
    const hh = String(item.hour).padStart(2, "0");
    return {
      key: hh,
      axisLabel: hh,
      tooltipLabel: `${hh}:00 – ${hh}:59`,
      totalLines: item.total_lines,
      commits: item.commits,
      series: item.series,
    };
  });
}

/**
 * Rolls daily zero-filled analytics buckets up into chronological Monday-start calendar-week buckets.
 *
 * @param days - Daily buckets returned by `GET /api/v1/analytics/daily`.
 * @returns Chronological weekly buckets ready for `BucketedActivityChart`.
 */
export function mapWeeklyBuckets(days: DailyBucketItem[]): ActivityBucket[] {
  if (days.length === 0) {
    return [];
  }

  const years = new Set(days.map((day) => day.date.slice(0, 4)));
  const spansMultipleYears = years.size > 1;
  const byWeek = new Map<
    string,
    {
      firstDayIso: string;
      lastDayIso: string;
      totalLines: number;
      commits: number;
      seriesMap: Map<string, DailySeriesItem>;
    }
  >();

  for (const day of days) {
    const weekKey = getMondayOfWeek(day.date);
    let bucket = byWeek.get(weekKey);
    if (!bucket) {
      bucket = {
        firstDayIso: day.date,
        lastDayIso: day.date,
        totalLines: 0,
        commits: 0,
        seriesMap: new Map(),
      };
      byWeek.set(weekKey, bucket);
    } else {
      bucket.lastDayIso = day.date;
    }

    bucket.totalLines += day.total_lines;
    for (const item of day.series) {
      bucket.commits += item.commits;
      const existing = bucket.seriesMap.get(item.id);
      if (existing) {
        existing.added += item.added;
        existing.removed += item.removed;
        existing.total_lines += item.total_lines;
        existing.commits += item.commits;
      } else {
        bucket.seriesMap.set(item.id, { ...item });
      }
    }
  }

  return Array.from(byWeek.entries()).map(([weekKey, acc]) => {
    const axisLabel = spansMultipleYears
      ? shortDayYearFormatter.format(parseIsoDateUtc(acc.firstDayIso))
      : formatShortDay(acc.firstDayIso);

    let tooltipLabel: string;
    if (acc.firstDayIso === acc.lastDayIso) {
      tooltipLabel = formatSummaryDate(acc.firstDayIso);
    } else if (acc.firstDayIso.slice(0, 4) === acc.lastDayIso.slice(0, 4)) {
      tooltipLabel = `${formatShortDay(acc.firstDayIso)} – ${formatSummaryDate(acc.lastDayIso)}`;
    } else {
      tooltipLabel = `${formatSummaryDate(acc.firstDayIso)} – ${formatSummaryDate(acc.lastDayIso)}`;
    }

    return {
      key: weekKey,
      axisLabel,
      tooltipLabel,
      totalLines: acc.totalLines,
      commits: acc.commits,
      series: Array.from(acc.seriesMap.values()),
    };
  });
}

/**
 * Rolls daily zero-filled analytics buckets up into chronological calendar-month buckets
 * (`YYYY-MM`) for multi-month ranges.
 *
 * @param days - Daily buckets returned by `GET /api/v1/analytics/daily`.
 * @returns Chronological monthly buckets ready for `BucketedActivityChart`.
 */
export function mapMonthlyBuckets(days: DailyBucketItem[]): ActivityBucket[] {
  if (days.length === 0) {
    return [];
  }

  const years = new Set(days.map((day) => day.date.slice(0, 4)));
  const spansMultipleYears = years.size > 1;
  const byMonth = new Map<
    string,
    { totalLines: number; commits: number; seriesMap: Map<string, DailySeriesItem> }
  >();

  for (const day of days) {
    const monthKey = day.date.slice(0, 7);
    let bucket = byMonth.get(monthKey);
    if (!bucket) {
      bucket = { totalLines: 0, commits: 0, seriesMap: new Map() };
      byMonth.set(monthKey, bucket);
    }
    bucket.totalLines += day.total_lines;
    for (const item of day.series) {
      bucket.commits += item.commits;
      const existing = bucket.seriesMap.get(item.id);
      if (existing) {
        existing.added += item.added;
        existing.removed += item.removed;
        existing.total_lines += item.total_lines;
        existing.commits += item.commits;
      } else {
        bucket.seriesMap.set(item.id, { ...item });
      }
    }
  }

  return Array.from(byMonth.entries()).map(([monthKey, acc]) => {
    const monthStartIso = `${monthKey}-01`;
    const monthDate = parseIsoDateUtc(monthStartIso);
    const axisLabel = spansMultipleYears
      ? shortMonthYearFormatter.format(monthDate)
      : shortMonthFormatter.format(monthDate);
    return {
      key: monthKey,
      axisLabel,
      tooltipLabel: formatMonthHeading(monthStartIso),
      totalLines: acc.totalLines,
      commits: acc.commits,
      series: Array.from(acc.seriesMap.values()),
    };
  });
}
