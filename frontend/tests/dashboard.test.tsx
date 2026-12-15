import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "@/App";
import { storeToken } from "@/lib/api";
import { formatPercent } from "@/lib/utils";

function mockJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setupDashboardFetchMock(role: "admin" | "viewer") {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

    if (url.endsWith("/me")) {
      return mockJson({
        id: "user-1",
        email: role === "admin" ? "admin@acme.local" : "viewer@acme.local",
        username: role,
        display_name: role === "admin" ? "Admin User" : "Viewer User",
        role,
        is_active: true,
      });
    }
    if (url.includes("/developers")) {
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
          {
            id: "dev-2",
            display_name: "Bob Idle",
            initials: "BI",
            role: "Software Developer",
            color: "#0e8a6d",
            avatar_color: "#0e8a6d",
            is_active: true,
            identities: [],
          },
        ],
      });
    }
    if (url.includes("/projects")) {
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
    if (url.includes("/analytics/summary")) {
      return mockJson({
        from: "2026-11-26",
        to: "2026-12-02",
        timezone: "Asia/Kuala_Lumpur",
        totals: {
          added: 1250,
          removed: 350,
          total_lines: 1600,
          commits: 14,
          active_projects: 1,
          active_developers: 1,
        },
        developers: [
          {
            developer_id: "dev-1",
            added: 1250,
            removed: 350,
            total_lines: 1600,
            commits: 14,
            active_projects: 1,
            contribution_percent: 100,
          },
          {
            developer_id: "dev-2",
            added: 0,
            removed: 0,
            total_lines: 0,
            commits: 0,
            active_projects: 0,
            contribution_percent: 0,
          },
        ],
        projects: [
          {
            project_id: "proj-1",
            added: 1250,
            removed: 350,
            total_lines: 1600,
            commits: 14,
            active_developers: 1,
            last_activity_at: "2026-12-02T08:00:00Z",
          },
        ],
        data_as_of: "2026-12-02T09:00:00Z",
      });
    }
    if (url.includes("/analytics/breakdown")) {
      return mockJson({
        items: [
          {
            project_id: "proj-1",
            developer_id: "dev-1",
            added: 1250,
            removed: 350,
            total_lines: 1600,
            commits: 14,
          },
        ],
      });
    }
    if (url.includes("/analytics/daily")) {
      return mockJson({
        stack_by: "developer",
        timezone: "Asia/Kuala_Lumpur",
        days: [
          {
            date: "2026-12-02",
            weekday: "Wed",
            total_lines: 1600,
            series: [
              { id: "dev-1", added: 1250, removed: 350, total_lines: 1600, commits: 14 },
            ],
          },
        ],
      });
    }
    if (url.includes("/analytics/time-distribution")) {
      const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
      return mockJson({
        stack_by: "developer",
        timezone: "Asia/Kuala_Lumpur",
        weekdays: weekdayLabels.map((weekday, idx) => ({
          weekday_index: idx,
          weekday,
          total_lines: idx === 2 ? 1600 : 0,
          commits: idx === 2 ? 14 : 0,
          series:
            idx === 2
              ? [{ id: "dev-1", added: 1250, removed: 350, total_lines: 1600, commits: 14 }]
              : [],
        })),
        hours: Array.from({ length: 24 }, (_, hour) => ({
          hour,
          label: `${String(hour).padStart(2, "0")}:00`,
          total_lines: hour === 10 ? 1600 : 0,
          commits: hour === 10 ? 14 : 0,
          series:
            hour === 10
              ? [{ id: "dev-1", added: 1250, removed: 350, total_lines: 1600, commits: 14 }]
              : [],
        })),
      });
    }
    if (url.includes("/sync/status")) {
      return mockJson({ items: [] });
    }
    return mockJson({ items: [] });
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

describe("DashboardPage and role navigation", () => {
  it("renders KPI totals, developer contribution, and admin Integrations link", async () => {
    const user = userEvent.setup();
    storeToken("test-jwt", true);
    const fetchSpy = setupDashboardFetchMock("admin");

    renderAt("/dashboard");

    await waitFor(() => {
      expect(screen.getByText("1,600")).toBeInTheDocument();
    });

    expect(screen.getAllByText("+1,250").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("−350").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Alice Tan").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Bob Idle")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lines changed" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Developer contribution" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Code activity (Daily)" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Code activity (Weekly)" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Code activity (Weekday)" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Code activity (Hour)" })).toBeInTheDocument();
    expect(screen.getByText("100.0%")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Integrations/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Sync$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Users$/i })).toBeInTheDocument();

    // Switching chart stack dimension to By repository switches to Repository breakdown and stack_by=project.
    const byRepoBtn = screen.getByRole("button", { name: /By repository/i });
    const linesChangedHeading = screen.getByRole("heading", { name: "Lines changed" });
    expect(
      byRepoBtn.compareDocumentPosition(linesChangedHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(byRepoBtn);
    expect(byRepoBtn).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("dad_dashboard_stack_by")).toBe("project");
    const repoBreakdownHeading = screen.getByRole("heading", { name: "Repository breakdown" });
    const linesChangedAfterToggle = screen.getByRole("heading", { name: "Lines changed" });
    expect(
      repoBreakdownHeading.compareDocumentPosition(linesChangedAfterToggle) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Developer contribution" })).not.toBeInTheDocument();
    expect(screen.getByText("acme/core-api")).toBeInTheDocument();
    expect(screen.getByText("1 repo")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: /Search repository breakdown/i })).toBeInTheDocument();
    const linesLabel = screen.getByText("· 1,600 lines");
    const activeDevsStack = screen.getByLabelText("1 active developer");
    expect(
      linesLabel.compareDocumentPosition(activeDevsStack) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await waitFor(() => {
      const requested = fetchSpy.mock.calls.map(([input]) =>
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      );
      expect(
        requested.some((u) => u.includes("/analytics/daily") && u.includes("stack_by=project")),
      ).toBe(true);
      expect(
        requested.some(
          (u) => u.includes("/analytics/time-distribution") && u.includes("stack_by=project"),
        ),
      ).toBe(true);
    });

    // Selecting "Last 14 days" (>= 14 days) shows Code activity (Weekly) before Code activity (Weekday).
    await user.click(screen.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last 14 days" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Weekly)" })).toBeInTheDocument();
    });
    const dashboardWeeklyHeading = screen.getByRole("heading", { name: "Code activity (Weekly)" });
    const dashboardWeekdayHeading = screen.getByRole("heading", {
      name: "Code activity (Weekday)",
    });
    expect(
      dashboardWeeklyHeading.compareDocumentPosition(dashboardWeekdayHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Switching to a range longer than 2 months ("Last year") auto-switches Daily -> Monthly and keeps Weekly.
    await user.click(screen.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last year" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Monthly)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Weekly)" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("heading", { name: "Code activity (Daily)" })).not.toBeInTheDocument();

    // Switching back to "Last 7 days" restores Code activity (Daily) and hides Weekly.
    await user.click(screen.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last 7 days" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Daily)" })).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Code activity (Weekly)" }),
      ).not.toBeInTheDocument();
    });

    // Re-mounting Dashboard restores the remembered By repository preference.
    const remount = renderAt("/dashboard");
    await waitFor(() => {
      const remountedByRepo = remount.getAllByRole("button", { name: /By repository/i }).at(-1);
      expect(remountedByRepo).toHaveAttribute("aria-pressed", "true");
    });
    expect(remount.getAllByRole("heading", { name: "Repository breakdown" }).length).toBeGreaterThanOrEqual(1);
    remount.unmount();
  });

  it("hides System Integrations and Sync links for viewer role", async () => {
    storeToken("test-jwt", true);
    setupDashboardFetchMock("viewer");

    renderAt("/dashboard");

    await waitFor(() => {
      expect(screen.getByText("1,600")).toBeInTheDocument();
    });

    expect(screen.queryByRole("link", { name: /Integrations/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Sync$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Users$/i })).not.toBeInTheDocument();
  });

  it("paginates and searches full-width Repository breakdown above Lines changed with collapsed legend", async () => {
    const user = userEvent.setup();
    storeToken("test-jwt", true);

    const manyProjects = Array.from({ length: 11 }, (_, idx) => {
      const n = idx + 1;
      return {
        id: `proj-${n}`,
        connection_id: "conn-1",
        gitlab_project_id: 200 + n,
        name: `Repo ${String(n).padStart(2, "0")}`,
        repository_path: `acme/repo-${String(n).padStart(2, "0")}`,
        description: null,
        web_url: `https://gitlab.com/acme/repo-${n}`,
        default_branch: "main",
        color: "#2f6fed",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      };
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/me")) {
        return mockJson({
          id: "user-1",
          email: "admin@acme.local",
          username: "admin",
          display_name: "Admin User",
          role: "admin",
          is_active: true,
        });
      }
      if (url.includes("/developers")) {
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
      if (url.includes("/projects")) {
        return mockJson({ items: manyProjects });
      }
      if (url.includes("/analytics/summary")) {
        const projectStats = manyProjects.map((p, idx) => {
          const added = (11 - idx) * 100;
          return {
            project_id: p.id,
            added,
            removed: 20,
            total_lines: added + 20,
            commits: 2,
            active_developers: 1,
            last_activity_at: "2026-12-02T08:00:00Z",
          };
        });
        const totalLines = projectStats.reduce((sum, item) => sum + item.total_lines, 0);
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: totalLines - 220,
            removed: 220,
            total_lines: totalLines,
            commits: 22,
            active_projects: 11,
            active_developers: 1,
          },
          developers: [
            {
              developer_id: "dev-1",
              added: totalLines - 220,
              removed: 220,
              total_lines: totalLines,
              commits: 22,
              active_projects: 11,
              contribution_percent: 100,
            },
          ],
          projects: projectStats,
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      if (url.includes("/analytics/breakdown")) {
        return mockJson({
          items: manyProjects.map((p, idx) => {
            const added = (11 - idx) * 100;
            return {
              project_id: p.id,
              developer_id: "dev-1",
              added,
              removed: 20,
              total_lines: added + 20,
              commits: 2,
            };
          }),
        });
      }
      if (url.includes("/analytics/daily")) {
        return mockJson({ stack_by: "project", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      if (url.includes("/analytics/time-distribution")) {
        return mockJson({
          stack_by: "project",
          timezone: "Asia/Kuala_Lumpur",
          weekdays: [],
          hours: [],
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/dashboard");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /By repository/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /By repository/i }));

    await waitFor(() => {
      expect(screen.getByText("11 repos")).toBeInTheDocument();
    });
    expect(screen.getByText("Showing 1–9 of 11")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("acme/repo-01")).toBeInTheDocument();
    expect(screen.queryByText("acme/repo-11")).not.toBeInTheDocument();

    // Grid flows vertically column by column (3 rows x 3 columns on xl for 9 items).
    const repoList = screen.getByText("acme/repo-01").closest("ul");
    expect(repoList).toHaveClass("md:grid-flow-col");
    expect(repoList?.style.getPropertyValue("--grid-rows-xl")).toBe("3");
    expect(repoList?.style.getPropertyValue("--grid-rows-md")).toBe("5");

    // Collapsible legend on Lines changed collapses beyond 10 series.
    const expandLegendBtn = screen.getByRole("button", { name: "+1 more" });
    await user.click(expandLegendBtn);
    expect(screen.getByRole("button", { name: "Show less" })).toBeInTheDocument();

    // Paginate to page 2.
    await user.click(screen.getByRole("button", { name: /Next/i }));
    expect(screen.getByText("Showing 10–11 of 11")).toBeInTheDocument();
    expect(screen.getByText("acme/repo-11")).toBeInTheDocument();

    // Filter with inline search resets to page 1 and narrows results.
    const searchInput = screen.getByRole("searchbox", { name: /Search repository breakdown/i });
    await user.type(searchInput, "repo-11");
    expect(screen.getByText("1 repo")).toBeInTheDocument();
    expect(screen.getByText("acme/repo-11")).toBeInTheDocument();
    expect(screen.queryByText("Page 1 of 2")).not.toBeInTheDocument();
  });

  it("formats contribution percentages with 1 decimal place", () => {
    expect(formatPercent(0)).toBe("0.0");
    expect(formatPercent(0.04)).toBe("0.0");
    expect(formatPercent(0.06)).toBe("0.1");
    expect(formatPercent(0.1)).toBe("0.1");
    expect(formatPercent(42.54)).toBe("42.5");
    expect(formatPercent(100)).toBe("100.0");
  });

  it("scrolls content to the top when clicking a page in the side nav", async () => {
    const user = userEvent.setup();
    storeToken("test-jwt", true);
    setupDashboardFetchMock("admin");
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});

    renderAt("/dashboard");

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /^Commit activity$/i })).toBeInTheDocument();
    });

    scrollToSpy.mockClear();
    await user.click(screen.getByRole("link", { name: /^Commit activity$/i }));

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "auto" });
    });

    // Clicking even the currently active side-nav link still resets scroll to the top.
    scrollToSpy.mockClear();
    await user.click(screen.getByRole("link", { name: /^Commit activity$/i }));

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "auto" });
    });
  });

  it("collapses and expands the desktop sidebar smoothly while keeping labels mounted", async () => {
    const user = userEvent.setup();
    storeToken("test-jwt", true);
    setupDashboardFetchMock("admin");

    renderAt("/dashboard");

    const toggleBtn = await screen.findByRole("button", { name: "Collapse sidebar" });
    const sidebar = toggleBtn.closest("aside");
    expect(sidebar).toHaveClass("w-[280px]");
    expect(sidebar).toHaveClass("ease-in-out");
    expect(sidebar).toHaveClass("z-30");
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");

    await user.click(toggleBtn);
    await user.unhover(sidebar!);

    const expandBtn = screen.getByRole("button", { name: "Expand sidebar" });
    expect(sidebar).toHaveClass("w-[80px]");
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Projects (1)" })).toBeInTheDocument();
    expect(localStorage.getItem("dad_sidebar_collapsed")).toBe("true");

    // Hovering over the expand button or collapsed sidebar temporarily expands it as an overlay.
    await user.hover(expandBtn);
    expect(sidebar).toHaveClass("w-[280px]");
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");

    await user.unhover(sidebar!);
    expect(sidebar).toHaveClass("w-[80px]");

    await user.click(expandBtn);
    expect(sidebar).toHaveClass("w-[280px]");
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});
