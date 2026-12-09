import { describe, expect, it, vi } from "vitest";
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

describe("DevelopersPage comparison sorting", () => {
  it("sorts Developer comparison columns by total lines, commits, and developer name", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url.endsWith("/me")) {
        return mockJson({
          id: "viewer-1",
          email: "viewer@acme.com",
          username: "viewer",
          display_name: "Viewer User",
          role: "viewer",
          is_active: true,
        });
      }
      if (url.includes("/developers")) {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Zara Lim",
              initials: "ZL",
              role: "Senior Engineer",
              color: "#4d15c9",
              avatar_color: "#4d15c9",
              is_active: true,
              identities: [],
            },
            {
              id: "dev-2",
              display_name: "Aaron Tan",
              initials: "AT",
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
        return mockJson({ items: [] });
      }
      if (url.includes("/analytics/summary")) {
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 1200,
            removed: 300,
            total_lines: 1500,
            commits: 30,
            active_projects: 2,
            active_developers: 2,
          },
          developers: [
            {
              developer_id: "dev-1",
              added: 900,
              removed: 100,
              total_lines: 1000,
              commits: 5,
              active_projects: 1,
              contribution_percent: 66.7,
            },
            {
              developer_id: "dev-2",
              added: 300,
              removed: 200,
              total_lines: 500,
              commits: 25,
              active_projects: 2,
              contribution_percent: 33.3,
            },
          ],
          projects: [],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      if (url.includes("/analytics/breakdown")) {
        return mockJson({ items: [] });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers");

    await waitFor(() => {
      expect(screen.getAllByRole("row")).toHaveLength(3);
    });

    const getFirstRowText = () => screen.getAllByRole("row")[1]?.textContent ?? "";

    // Default sort is Total lines desc -> Zara Lim (1,000 lines) is first.
    expect(getFirstRowText()).toContain("Zara Lim");

    // Sort by Commits desc -> Aaron Tan (25 commits) moves first.
    await user.click(screen.getByRole("button", { name: /^Commits$/i }));
    expect(getFirstRowText()).toContain("Aaron Tan");

    // Toggle Commits to asc -> Zara Lim (5 commits) moves first.
    await user.click(screen.getByRole("button", { name: /^Commits$/i }));
    expect(getFirstRowText()).toContain("Zara Lim");

    // Sort by Developer name (defaults to asc) -> Aaron Tan moves first.
    await user.click(screen.getByRole("button", { name: /^Developer$/i }));
    expect(getFirstRowText()).toContain("Aaron Tan");
  });

  it("renders Daily, Weekday, and Hour code activity charts on DeveloperDetailPage", async () => {
    storeToken("viewer-jwt", true);
    const requestedUrls: string[] = [];
    const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      requestedUrls.push(url);

      if (url.endsWith("/me")) {
        return mockJson({
          id: "viewer-1",
          email: "viewer@acme.com",
          username: "viewer",
          display_name: "Viewer User",
          role: "viewer",
          is_active: true,
        });
      }
      if (url.includes("/developers")) {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Zara Lim",
              initials: "ZL",
              role: "Senior Engineer",
              color: "#4d15c9",
              avatar_color: "#4d15c9",
              is_active: true,
              identities: [
                { id: "id-1", email_normalized: "zara@acme.com", gitlab_username: "zara" },
              ],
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
              description: "Primary backend service",
              web_url: "https://gitlab.com/acme/core-api",
              default_branch: "main",
              color: "#0e8a6d",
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
            added: 300,
            removed: 50,
            total_lines: 350,
            commits: 3,
            active_projects: 1,
            active_developers: 1,
          },
          developers: [],
          projects: [
            {
              project_id: "proj-1",
              added: 300,
              removed: 50,
              total_lines: 350,
              commits: 3,
              active_developers: 1,
              last_activity_at: "2026-12-01T08:00:00Z",
            },
          ],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      if (url.includes("/analytics/daily")) {
        return mockJson({
          stack_by: "project",
          timezone: "Asia/Kuala_Lumpur",
          days: [
            {
              date: "2026-11-26",
              weekday: "Thu",
              total_lines: 350,
              series: [
                { id: "proj-1", added: 300, removed: 50, total_lines: 350, commits: 3 },
              ],
            },
          ],
        });
      }
      if (url.includes("/analytics/time-distribution")) {
        return mockJson({
          stack_by: "project",
          timezone: "Asia/Kuala_Lumpur",
          weekdays: weekdayLabels.map((weekday, idx) => ({
            weekday_index: idx,
            weekday,
            total_lines: idx === 3 ? 350 : 0,
            commits: idx === 3 ? 3 : 0,
            series:
              idx === 3
                ? [{ id: "proj-1", added: 300, removed: 50, total_lines: 350, commits: 3 }]
                : [{ id: "proj-1", added: 0, removed: 0, total_lines: 0, commits: 0 }],
          })),
          hours: Array.from({ length: 24 }, (_, hour) => ({
            hour,
            label: `${String(hour).padStart(2, "0")}:00`,
            total_lines: hour === 14 ? 350 : 0,
            commits: hour === 14 ? 3 : 0,
            series:
              hour === 14
                ? [{ id: "proj-1", added: 300, removed: 50, total_lines: 350, commits: 3 }]
                : [{ id: "proj-1", added: 0, removed: 0, total_lines: 0, commits: 0 }],
          })),
        });
      }
      if (url.includes("/commits")) {
        return mockJson({ items: [], page: 1, page_size: 12, total: 0 });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers/dev-1");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Daily)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Weekday)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Hour)" })).toBeInTheDocument();
      expect(screen.getByText("Asia/Kuala_Lumpur")).toBeInTheDocument();
    });

    expect(
      requestedUrls.some(
        (u) =>
          u.includes("/analytics/time-distribution") &&
          u.includes("stack_by=project") &&
          u.includes("developer_ids=dev-1"),
      ),
    ).toBe(true);
  });
});
