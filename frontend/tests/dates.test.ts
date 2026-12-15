import { describe, expect, it } from "vitest";
import {
  buildCalendarGridDays,
  buildDatePresets,
  formatFieldRange,
  getMondayOfWeek,
  isDateRangeAtLeastDays,
  isDateRangeMoreThanTwoMonths,
} from "@/lib/dates";
import { mapMonthlyBuckets, mapWeeklyBuckets } from "@/components/charts/timeBuckets";

describe("date utilities", () => {
  it("computes Monday start dates across weekdays including Sunday", () => {
    // 2026-12-02 is Wednesday
    expect(getMondayOfWeek("2026-12-02")).toBe("2026-11-30");
    // 2026-11-30 is Monday
    expect(getMondayOfWeek("2026-11-30")).toBe("2026-11-30");
    // 2026-12-06 is Sunday -> Monday of that same week is 2026-11-30
    expect(getMondayOfWeek("2026-12-06")).toBe("2026-11-30");
  });

  it("builds all eleven Monday-based presets relative to reference today", () => {
    const presets = buildDatePresets("2026-12-02");
    expect(presets.map((p) => p.id)).toEqual([
      "today",
      "yesterday",
      "last7",
      "last14",
      "last30",
      "this-week",
      "this-month",
      "this-year",
      "last-week",
      "last-month",
      "last-year",
    ]);

    const byId = Object.fromEntries(presets.map((p) => [p.id, p]));
    expect(byId.today).toMatchObject({ from: "2026-12-02", to: "2026-12-02" });
    expect(byId.yesterday).toMatchObject({ from: "2026-12-01", to: "2026-12-01" });
    expect(byId.last7).toMatchObject({ from: "2026-11-26", to: "2026-12-02" });
    expect(byId.last14).toMatchObject({ from: "2026-11-19", to: "2026-12-02" });
    expect(byId.last30).toMatchObject({ from: "2026-11-03", to: "2026-12-02" });
    expect(byId["this-week"]).toMatchObject({ from: "2026-11-30", to: "2026-12-02" });
    expect(byId["this-month"]).toMatchObject({ from: "2026-12-01", to: "2026-12-02" });
    expect(byId["this-year"]).toMatchObject({ from: "2026-01-01", to: "2026-12-02" });
    expect(byId["last-week"]).toMatchObject({ from: "2026-11-23", to: "2026-11-29" });
    expect(byId["last-month"]).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(byId["last-year"]).toMatchObject({ from: "2025-01-01", to: "2025-12-31" });
  });

  it("builds a 42-cell Monday-start calendar grid", () => {
    // December 2026 starts on Tuesday (2026-12-01), so grid starts Monday 2026-11-30.
    const days = buildCalendarGridDays("2026-12-01");
    expect(days).toHaveLength(42);
    expect(days[0]).toBe("2026-11-30");
    expect(days[1]).toBe("2026-12-01");
  });

  it("formats trigger field ranges as DD-MMM-YYYY – DD-MMM-YYYY", () => {
    expect(formatFieldRange("2026-11-26", "2026-12-02")).toBe("26-Nov-2026 – 02-Dec-2026");
  });

  it("detects when an inclusive date range spans more than 2 calendar months", () => {
    // Exactly 2 calendar months -> false
    expect(isDateRangeMoreThanTwoMonths("2026-01-01", "2026-02-28")).toBe(false);
    expect(isDateRangeMoreThanTwoMonths("2026-07-01", "2026-08-31")).toBe(false);
    expect(isDateRangeMoreThanTwoMonths("2026-01-15", "2026-03-14")).toBe(false);
    // More than 2 calendar months -> true
    expect(isDateRangeMoreThanTwoMonths("2026-01-01", "2026-03-01")).toBe(true);
    expect(isDateRangeMoreThanTwoMonths("2026-07-01", "2026-09-01")).toBe(true);
    expect(isDateRangeMoreThanTwoMonths("2026-01-15", "2026-03-15")).toBe(true);
    expect(isDateRangeMoreThanTwoMonths("2025-01-01", "2025-12-31")).toBe(true);
  });

  it("rolls daily buckets into chronological monthly buckets", () => {
    const monthly = mapMonthlyBuckets([
      {
        date: "2025-12-10",
        weekday: "Wed",
        total_lines: 100,
        series: [{ id: "dev-1", added: 80, removed: 20, total_lines: 100, commits: 2 }],
      },
      {
        date: "2025-12-20",
        weekday: "Sat",
        total_lines: 50,
        series: [{ id: "dev-1", added: 40, removed: 10, total_lines: 50, commits: 1 }],
      },
      {
        date: "2026-01-05",
        weekday: "Mon",
        total_lines: 200,
        series: [{ id: "dev-2", added: 150, removed: 50, total_lines: 200, commits: 3 }],
      },
    ]);

    expect(monthly).toHaveLength(2);
    expect(monthly[0]).toMatchObject({
      key: "2025-12",
      tooltipLabel: "December 2025",
      totalLines: 150,
      commits: 3,
    });
    expect(monthly[0]?.series).toEqual([
      { id: "dev-1", added: 120, removed: 30, total_lines: 150, commits: 3 },
    ]);
    expect(monthly[1]).toMatchObject({
      key: "2026-01",
      tooltipLabel: "January 2026",
      totalLines: 200,
      commits: 3,
    });
    // Cross-year ranges include the 2-digit year on axis labels to avoid ambiguity.
    expect(monthly[0]?.axisLabel).toMatch(/25/);
    expect(monthly[1]?.axisLabel).toMatch(/26/);
  });

  it("checks inclusive calendar-day spans with isDateRangeAtLeastDays", () => {
    expect(isDateRangeAtLeastDays("2026-12-02", "2026-12-14", 14)).toBe(false); // 13 days
    expect(isDateRangeAtLeastDays("2026-12-02", "2026-12-15", 14)).toBe(true); // 14 days
    expect(isDateRangeAtLeastDays("2026-11-16", "2026-12-15", 14)).toBe(true); // 30 days
    expect(isDateRangeAtLeastDays("2026-12-15", "2026-12-02", 14)).toBe(false);
    expect(isDateRangeAtLeastDays("", "2026-12-15", 14)).toBe(false);
  });

  it("rolls daily buckets into Monday-start weekly buckets", () => {
    const weekly = mapWeeklyBuckets([
      {
        date: "2025-12-31", // Wed (week of Mon 2025-12-29)
        weekday: "Wed",
        total_lines: 60,
        series: [{ id: "dev-1", added: 50, removed: 10, total_lines: 60, commits: 1 }],
      },
      {
        date: "2026-01-02", // Fri (same week of Mon 2025-12-29)
        weekday: "Fri",
        total_lines: 40,
        series: [{ id: "dev-1", added: 30, removed: 10, total_lines: 40, commits: 2 }],
      },
      {
        date: "2026-01-05", // Mon (week of Mon 2026-01-05)
        weekday: "Mon",
        total_lines: 120,
        series: [{ id: "dev-2", added: 100, removed: 20, total_lines: 120, commits: 3 }],
      },
    ]);

    expect(weekly).toHaveLength(2);
    expect(weekly[0]).toMatchObject({
      key: "2025-12-29",
      totalLines: 100,
      commits: 3,
    });
    expect(weekly[0]?.series).toEqual([
      { id: "dev-1", added: 80, removed: 20, total_lines: 100, commits: 3 },
    ]);
    expect(weekly[0]?.tooltipLabel).toBe("31 Dec 2025 – 2 Jan 2026");
    expect(weekly[0]?.axisLabel).toMatch(/25/);

    expect(weekly[1]).toMatchObject({
      key: "2026-01-05",
      tooltipLabel: "5 Jan 2026",
      totalLines: 120,
      commits: 3,
    });
    expect(weekly[1]?.axisLabel).toMatch(/26/);
  });
});
