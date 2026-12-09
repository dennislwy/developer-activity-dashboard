import { describe, expect, it } from "vitest";
import {
  buildCalendarGridDays,
  buildDatePresets,
  formatFieldRange,
  getMondayOfWeek,
} from "@/lib/dates";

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
});
