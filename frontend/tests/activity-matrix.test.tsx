import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/context/ThemeContext";
import {
  buildActivityMatrixGrid,
  formatMatrixFullDate,
} from "@/components/charts/activityMatrix";
import { ActivityMatrixChart } from "@/components/charts/ActivityMatrixChart";
import type { DailyBucketItem } from "@/types/api";

const SAMPLE_DAYS: DailyBucketItem[] = [
  {
    date: "2026-03-10",
    weekday: "Tue",
    total_lines: 4000,
    series: [{ id: "dev-1", added: 3000, removed: 1000, total_lines: 4000, commits: 1 }],
  },
  {
    date: "2026-03-11",
    weekday: "Wed",
    total_lines: 300,
    series: [{ id: "dev-1", added: 200, removed: 100, total_lines: 300, commits: 3 }],
  },
  {
    date: "2026-03-12",
    weekday: "Thu",
    total_lines: 900,
    series: [{ id: "dev-1", added: 700, removed: 200, total_lines: 900, commits: 6 }],
  },
  {
    date: "2026-03-14",
    weekday: "Sat",
    total_lines: 1200,
    series: [{ id: "dev-1", added: 900, removed: 300, total_lines: 1200, commits: 15 }],
  },
];

describe("activityMatrix helpers and ActivityMatrixChart", () => {
  it("builds a Sunday-aligned 53-week trailing grid with accurate totals and levels", () => {
    const grid = buildActivityMatrixGrid("2025-12-16", "2026-12-15", SAMPLE_DAYS, "commits");

    expect(grid.weeks.length).toBeGreaterThanOrEqual(52);
    expect(grid.weeks.length).toBeLessThanOrEqual(54);
    for (const week of grid.weeks) {
      expect(week).toHaveLength(7);
    }

    const inWindowCells = grid.weeks.flat().filter((cell) => cell.inWindow);
    expect(inWindowCells).toHaveLength(365);
    expect(inWindowCells[0]?.date).toBe("2025-12-16");
    expect(inWindowCells[inWindowCells.length - 1]?.date).toBe("2026-12-15");

    expect(grid.totalCommits).toBe(25);
    expect(grid.totalLines).toBe(6400);
    expect(grid.activeDays).toBe(4);

    // Highest commit day (15 commits) receives level 4; empty day receives level 0.
    const mar14 = inWindowCells.find((cell) => cell.date === "2026-03-14");
    const mar13 = inWindowCells.find((cell) => cell.date === "2026-03-13");
    expect(mar14?.dayOfWeek).toBe(6); // Saturday
    expect(mar14?.level).toBe(4);
    expect(mar13?.level).toBe(0);
    expect(formatMatrixFullDate("2026-03-14")).toBe("Saturday, March 14, 2026");

    // Switching metric to "lines" gives level 4 to 2026-03-10 (4,000 lines, 1 commit).
    const linesGrid = buildActivityMatrixGrid("2025-12-16", "2026-12-15", SAMPLE_DAYS, "lines");
    const mar10Lines = linesGrid.weeks.flat().find((cell) => cell.date === "2026-03-10");
    expect(mar10Lines?.level).toBe(4);
  });

  it("renders tooltip on hover, toggles Commits vs Lines, and calls onSelectDay on click", async () => {
    const user = userEvent.setup();
    const onSelectDay = vi.fn();

    render(
      <ThemeProvider>
        <ActivityMatrixChart
          windowFrom="2026-03-01"
          windowTo="2026-03-21"
          days={SAMPLE_DAYS}
          selectedFrom="2026-03-14"
          selectedTo="2026-03-14"
          onSelectDay={onSelectDay}
        />
      </ThemeProvider>,
    );

    expect(screen.getByRole("heading", { name: "Activity matrix" })).toBeInTheDocument();
    expect(screen.getByText(/25 commits · 6,400 lines changed across 4 active days/i)).toBeInTheDocument();
    expect(screen.getByText("Less")).toBeInTheDocument();
    expect(screen.getByText("More")).toBeInTheDocument();

    const mar14Cell = screen.getByRole("button", {
      name: /Saturday, March 14, 2026: 15 commits, 1,200 lines changed/i,
    });
    const mar10Cell = screen.getByRole("button", {
      name: /Tuesday, March 10, 2026: 1 commit, 4,000 lines changed/i,
    });

    expect(mar14Cell).toHaveAttribute("aria-pressed", "true");
    expect(mar14Cell).toHaveAttribute("data-level", "4");
    expect(mar10Cell).toHaveAttribute("data-level", "1");

    await user.hover(mar14Cell);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveClass("fixed");
    expect(tooltip.closest(".overflow-x-auto")).toBeNull();
    expect(tooltip).toHaveTextContent("15 commits");
    expect(tooltip).toHaveTextContent("1,200 lines");
    expect(tooltip).toHaveTextContent("Saturday, March 14, 2026");

    // Toggle metric from Commits to Lines and confirm intensity levels swap accordingly.
    const linesBtn = screen.getByRole("button", { name: "Lines" });
    await user.click(linesBtn);
    expect(linesBtn).toHaveAttribute("aria-pressed", "true");
    expect(mar10Cell).toHaveAttribute("data-level", "4");

    await user.click(mar10Cell);
    expect(onSelectDay).toHaveBeenCalledWith("2026-03-10");
  });
});
