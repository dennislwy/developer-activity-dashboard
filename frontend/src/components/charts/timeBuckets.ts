import type { DailySeriesItem, HourBucketItem, WeekdayBucketItem } from "@/types/api";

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
