import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@/context/ThemeContext";
import { StackedCategoryChart } from "@/components/charts/StackedCategoryChart";
import { DailyActivityChart } from "@/components/charts/DailyActivityChart";
import { BucketedActivityChart } from "@/components/charts/BucketedActivityChart";

vi.mock("recharts", async () => {
  const actual = await vi.importActual<typeof import("recharts")>("recharts");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <div style={{ width: 640, height: 300 }}>{children}</div>
    ),
  };
});

const SERIES = [
  { id: "dev-1", name: "Alice Tan", color: "#4d15c9" },
  { id: "dev-2", name: "Bob Lim", color: "#0e8a6d" },
];

describe("Clickable chart legends", () => {
  it("toggles series visibility and recalculates totals in StackedCategoryChart", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <StackedCategoryChart
          title="Lines changed"
          subtitle="Stacked by developer"
          series={SERIES}
          rows={[
            {
              id: "proj-1",
              label: "Core API",
              totalLines: 150,
              segments: {
                "dev-1": { added: 80, removed: 20, totalLines: 100, commits: 2 },
                "dev-2": { added: 40, removed: 10, totalLines: 50, commits: 1 },
              },
            },
          ]}
        />
      </ThemeProvider>,
    );

    const aliceBtn = screen.getByRole("button", { name: "Alice Tan" });
    const bobBtn = screen.getByRole("button", { name: "Bob Lim" });
    expect(aliceBtn).toHaveAttribute("aria-pressed", "true");
    expect(bobBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Show all" })).not.toBeInTheDocument();

    // Hide Alice Tan -> only Bob Lim (50) remains, Show all appears.
    await user.click(aliceBtn);
    expect(aliceBtn).toHaveAttribute("aria-pressed", "false");
    expect(aliceBtn).toHaveAttribute("title", "Show Alice Tan");
    expect(screen.getByRole("button", { name: "Show all" })).toBeInTheDocument();

    // Hide Bob Lim too -> both pressed=false; click Show all restores both.
    await user.click(bobBtn);
    expect(bobBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(aliceBtn).toHaveAttribute("aria-pressed", "true");
    expect(bobBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Show all" })).not.toBeInTheDocument();
  });

  it("toggles series visibility in DailyActivityChart", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <DailyActivityChart
          title="Code activity (Daily)"
          subtitle="Lines changed each calendar day, stacked by developer"
          from="2026-12-01"
          to="2026-12-02"
          series={SERIES}
          days={[
            {
              date: "2026-12-01",
              weekday: "Tue",
              total_lines: 150,
              series: [
                { id: "dev-1", added: 80, removed: 20, total_lines: 100, commits: 2 },
                { id: "dev-2", added: 40, removed: 10, total_lines: 50, commits: 1 },
              ],
            },
          ]}
        />
      </ThemeProvider>,
    );

    const aliceBtn = screen.getByRole("button", { name: "Alice Tan" });
    expect(aliceBtn).toHaveAttribute("aria-pressed", "true");

    await user.click(aliceBtn);
    expect(aliceBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Show all" })).toBeInTheDocument();

    await user.click(aliceBtn);
    expect(aliceBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Show all" })).not.toBeInTheDocument();
  });

  it("toggles series visibility in BucketedActivityChart", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <BucketedActivityChart
          title="Code activity (Weekday)"
          subtitle="Lines changed by weekday"
          series={SERIES}
          buckets={[
            {
              key: "mon",
              axisLabel: "Mon",
              tooltipLabel: "Monday",
              totalLines: 150,
              commits: 3,
              series: [
                { id: "dev-1", added: 80, removed: 20, total_lines: 100, commits: 2 },
                { id: "dev-2", added: 40, removed: 10, total_lines: 50, commits: 1 },
              ],
            },
          ]}
        />
      </ThemeProvider>,
    );

    const bobBtn = screen.getByRole("button", { name: "Bob Lim" });
    await user.click(bobBtn);
    expect(bobBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Show all" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(bobBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Show all" })).not.toBeInTheDocument();
  });
});
