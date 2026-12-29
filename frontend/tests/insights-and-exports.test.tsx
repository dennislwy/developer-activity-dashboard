import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "@/App";
import { storeToken } from "@/lib/api";

function mockJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockCsv(body: string, filename: string): Response {
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function setupInsightsFetchMock(requestedUrls: string[]) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const rawUrl =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    requestedUrls.push(rawUrl);

    if (rawUrl.endsWith("/me")) {
      return mockJson({
        id: "admin-1",
        email: "admin@acme.com",
        username: "acmeadmin",
        display_name: "Admin User",
        role: "admin",
        is_active: true,
      });
    }
    if (rawUrl.includes("/developers")) {
      return mockJson({
        items: [
          {
            id: "dev-1",
            display_name: "Alice Tan",
            initials: "AT",
            role: "Staff Engineer",
            color: "#4d15c9",
            avatar_color: "#4d15c9",
            is_active: true,
            identities: [],
          },
        ],
      });
    }
    if (rawUrl.includes("/projects/groups")) {
      return mockJson({ items: [] });
    }
    if (rawUrl.includes("/projects")) {
      return mockJson({
        items: [
          {
            id: "proj-1",
            connection_id: "conn-1",
            gitlab_project_id: 101,
            name: "Core API",
            repository_path: "acme/core-api",
            description: "Backend service",
            web_url: "https://gitlab.com/acme/core-api",
            default_branch: "main",
            color: "#2f6fed",
            is_active: true,
            created_at: "2026-11-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          },
        ],
      });
    }
    if (rawUrl.includes("/analytics/summary/export.csv")) {
      return mockCsv("Developer,Commits\nAlice Tan,10\n", "summary-developers.csv");
    }
    if (rawUrl.includes("/analytics/summary")) {
      return mockJson({
        from: "2026-11-01",
        to: "2026-11-07",
        timezone: "UTC",
        totals: {
          added: 900,
          removed: 300,
          total_lines: 1200,
          commits: 10,
          active_projects: 1,
          active_developers: 1,
        },
        developers: [
          {
            developer_id: "dev-1",
            added: 900,
            removed: 300,
            total_lines: 1200,
            commits: 10,
            active_projects: 1,
            contribution_percent: 100,
          },
        ],
        projects: [
          {
            project_id: "proj-1",
            added: 900,
            removed: 300,
            total_lines: 1200,
            commits: 10,
            active_developers: 1,
            last_activity_at: "2026-11-07T10:00:00Z",
          },
        ],
        data_as_of: "2026-11-07T12:00:00Z",
        comparison: {
          previous_from: "2026-10-25",
          previous_to: "2026-10-31",
          period_days: 7,
          previous_totals: {
            added: 600,
            removed: 200,
            total_lines: 800,
            commits: 8,
            active_projects: 1,
            active_developers: 1,
          },
          deltas: {
            added: { current: 900, previous: 600, diff: 300, percent: 50.0 },
            removed: { current: 300, previous: 200, diff: 100, percent: 50.0 },
            total_lines: { current: 1200, previous: 800, diff: 400, percent: 50.0 },
            commits: { current: 10, previous: 8, diff: 2, percent: 25.0 },
            active_projects: { current: 1, previous: 1, diff: 0, percent: 0.0 },
            active_developers: { current: 1, previous: 1, diff: 0, percent: 0.0 },
          },
          developers: [
            {
              id: "dev-1",
              previous_total_lines: 800,
              previous_commits: 8,
              total_lines_diff: 400,
              total_lines_delta_percent: 50.0,
              commits_diff: 2,
              commits_delta_percent: 25.0,
            },
          ],
          projects: [
            {
              id: "proj-1",
              previous_total_lines: 800,
              previous_commits: 8,
              total_lines_diff: 400,
              total_lines_delta_percent: 50.0,
              commits_diff: 2,
              commits_delta_percent: 25.0,
            },
          ],
        },
      });
    }
    if (rawUrl.includes("/analytics/files")) {
      return mockJson({
        indexed_commits: 10,
        total_commits: 10,
        total_file_lines: 1200,
        languages: [
          {
            language: "Python",
            extensions: [".py"],
            color: "#3776ab",
            added: 600,
            removed: 200,
            total_lines: 800,
            commits: 7,
            files_count: 4,
            share_percent: 66.7,
          },
          {
            language: "TypeScript",
            extensions: [".ts", ".tsx"],
            color: "#3178c6",
            added: 300,
            removed: 100,
            total_lines: 400,
            commits: 5,
            files_count: 3,
            share_percent: 33.3,
          },
        ],
        hotspots: [
          {
            project_id: "proj-1",
            project_name: "Core API",
            repository_path: "acme/core-api",
            file_path: "backend/app/service.py",
            directory: "backend/app",
            language: "Python",
            language_color: "#3776ab",
            added: 450,
            removed: 150,
            total_lines: 600,
            commits: 4,
            active_developers: 1,
            contributors: [{ developer_id: "dev-1", total_lines: 600, commits: 4 }],
          },
          {
            project_id: "proj-1",
            project_name: "Core API",
            repository_path: "acme/core-api",
            file_path: "frontend/src/App.tsx",
            directory: "frontend/src",
            language: "TypeScript",
            language_color: "#3178c6",
            added: 200,
            removed: 100,
            total_lines: 300,
            commits: 6,
            active_developers: 1,
            contributors: [{ developer_id: "dev-1", total_lines: 300, commits: 6 }],
          },
        ],
        directories: [
          {
            project_id: "proj-1",
            project_name: "Core API",
            directory: "backend/app",
            added: 600,
            removed: 200,
            total_lines: 800,
            commits: 7,
            files_count: 4,
            active_developers: 1,
            contributors: [{ developer_id: "dev-1", total_lines: 800, commits: 7 }],
          },
        ],
      });
    }
    if (rawUrl.includes("/analytics/commit-insights")) {
      return mockJson({
        max_commit_lines: rawUrl.includes("max_commit_lines=1000") ? 1000 : null,
        summary: {
          total_commits: 10,
          added: 900,
          removed: 300,
          total_lines: 1200,
          net_lines: 600,
          addition_ratio_percent: 75.0,
          deletion_ratio_percent: 25.0,
          avg_lines_per_commit: 120.0,
          median_lines_per_commit: 95.0,
          p90_lines_per_commit: 280.0,
          max_commit_lines_observed: 420,
          outlier_commits_excluded: rawUrl.includes("max_commit_lines=1000") ? 2 : 0,
        },
        size_buckets: [
          { key: "xs", label: "Tiny", range_label: "0–10 lines", commits: 1, total_lines: 8, added: 6, removed: 2, percent_commits: 10.0 },
          { key: "s", label: "Small", range_label: "11–50 lines", commits: 3, total_lines: 100, added: 75, removed: 25, percent_commits: 30.0 },
          { key: "m", label: "Medium", range_label: "51–200 lines", commits: 4, total_lines: 492, added: 369, removed: 123, percent_commits: 40.0 },
          { key: "l", label: "Large", range_label: "201–500 lines", commits: 2, total_lines: 600, added: 450, removed: 150, percent_commits: 20.0 },
          { key: "xl", label: "Extra large", range_label: "501+ lines", commits: 0, total_lines: 0, added: 0, removed: 0, percent_commits: 0.0 },
        ],
      });
    }
    if (rawUrl.includes("/system/logs/export.csv")) {
      return mockCsv("Date,Time,Level,Event\n2026-12-28,08:00:00,ERROR,sync.run.failed\n", "system-logs.csv");
    }
    if (rawUrl.includes("/system/logs")) {
      return mockJson({
        items: [],
        total: 0,
        page: 1,
        page_size: 25,
        total_pages: 1,
        counts: { total: 0, info: 0, warning: 0, error: 0 },
      });
    }
    if (rawUrl.includes("/analytics/breakdown")) {
      return mockJson({ items: [] });
    }
    if (rawUrl.includes("/analytics/daily")) {
      return mockJson({ stack_by: "developer", timezone: "UTC", days: [] });
    }
    if (rawUrl.includes("/analytics/time-distribution")) {
      return mockJson({ stack_by: "developer", timezone: "UTC", weekdays: [], hours: [] });
    }
    if (rawUrl.includes("/commits")) {
      return mockJson({ items: [], page: 1, page_size: 12, total: 0 });
    }
    return mockJson({ items: [] });
  });
}

describe("Analytics insights, period deltas, URL filters, and CSV exports", () => {
  beforeAll(() => {
    URL.createObjectURL = vi.fn(() => "blob:csv");
    URL.revokeObjectURL = vi.fn();
  });

  it("hydrates filters from URL params, renders deltas, language & commit insights, and exports summary CSV", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);
    const requestedUrls: string[] = [];
    setupInsightsFetchMock(requestedUrls);

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      renderAt("/dashboard?from=2026-11-01&to=2026-11-07&max_commit_lines=1000&stack_by=project");

      await waitFor(() => {
        expect(screen.getByText("1,200")).toBeInTheDocument();
        expect(screen.getByText("Python")).toBeInTheDocument();
        expect(screen.getByText("Additions 75.0%")).toBeInTheDocument();
      });

      // Period-over-period delta badges on KPI cards.
      expect(screen.getAllByText("+50.0%").length).toBeGreaterThanOrEqual(3);
      expect(screen.getAllByText("vs prev 7d").length).toBeGreaterThanOrEqual(1);

      // Language breakdown & commit insights cards render data from /analytics/files and /analytics/commit-insights.
      expect(
        screen.getByRole("heading", { name: "Language & file-type breakdown" }),
      ).toBeInTheDocument();
      expect(screen.getByText("TypeScript")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Commit size & code churn" })).toBeInTheDocument();
      expect(screen.getByText("2 outliers > 1,000 lines hidden")).toBeInTheDocument();

      // URL hydrated outlier cap and forwarded max_commit_lines=1000 to backend queries.
      expect(screen.getByText(/Outlier cap ≤ 1,000 lines/i)).toBeInTheDocument();
      expect(
        requestedUrls.some(
          (u) => u.includes("/analytics/summary") && u.includes("max_commit_lines=1000"),
        ),
      ).toBe(true);

      // Share button copies full shareable URL including active filters.
      await user.click(screen.getByRole("button", { name: /Share/i }));
      await waitFor(() => {
        expect(writeText).toHaveBeenCalledTimes(1);
      });
      const copiedUrl = String(writeText.mock.calls[0]?.[0] ?? "");
      expect(copiedUrl).toContain("from=2026-11-01");
      expect(copiedUrl).toContain("to=2026-11-07");
      expect(copiedUrl).toContain("max_commit_lines=1000");
      expect(copiedUrl).toContain("stack_by=project");

      // Export summary CSV calls /analytics/summary/export.csv with group_by=project.
      await user.click(screen.getByRole("button", { name: /Export summary CSV/i }));
      await waitFor(() => {
        expect(
          requestedUrls.some(
            (u) => u.includes("/analytics/summary/export.csv") && u.includes("group_by=project"),
          ),
        ).toBe(true);
      });
    } finally {
      clickSpy.mockRestore();
    }
  });

  it("renders HotspotsCard on ProjectDetailPage with files/folders tabs and lines/commits sorting", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);
    const requestedUrls: string[] = [];
    setupInsightsFetchMock(requestedUrls);

    renderAt("/projects/proj-1");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code hotspots" })).toBeInTheDocument();
      expect(screen.getByText("backend/app/service.py")).toBeInTheDocument();
    });

    expect(screen.getByText("frontend/src/App.tsx")).toBeInTheDocument();
    expect(screen.getAllByLabelText("1 active developer").length).toBeGreaterThanOrEqual(2);

    // Switch sort to By commits (App.tsx has 6 commits vs service.py's 4).
    await user.click(screen.getByRole("button", { name: "By commits" }));
    const fileCells = screen.getAllByText(/backend\/app\/service\.py|frontend\/src\/App\.tsx/);
    expect(fileCells[0]).toHaveTextContent("frontend/src/App.tsx");

    // Switch to Top folders tab.
    await user.click(screen.getByRole("tab", { name: /Top folders/i }));
    expect(screen.getByText("backend/app")).toBeInTheDocument();
    expect(screen.getAllByLabelText("1 active developer").length).toBeGreaterThanOrEqual(1);
  });

  it("exports filtered system logs CSV from SystemLogsPage", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);
    const requestedUrls: string[] = [];
    setupInsightsFetchMock(requestedUrls);

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      renderAt("/logs");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "System logs" })).toBeInTheDocument();
      });

      await user.click(screen.getByRole("button", { name: /Export CSV/i }));
      await waitFor(() => {
        expect(requestedUrls.some((u) => u.includes("/system/logs/export.csv"))).toBe(true);
      });
    } finally {
      clickSpy.mockRestore();
    }
  });
});
