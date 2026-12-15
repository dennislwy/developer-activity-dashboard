import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "@/App";
import { storeToken } from "@/lib/api";
import type { Project } from "@/types/api";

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

describe("ProjectsPage lifecycle controls", () => {
  it("allows admins to edit, pause, show paused, and delete projects with confirmation", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    let projects: Project[] = [
      {
        id: "proj-1",
        connection_id: "conn-1",
        gitlab_project_id: 101,
        name: "Core API",
        repository_path: "acme/core-api",
        description: "Primary backend service",
        web_url: "https://gitlab.com/acme/core-api",
        default_branch: "main",
        color: "#4d15c9",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "proj-2",
        connection_id: "conn-1",
        gitlab_project_id: 102,
        name: "Legacy Worker",
        repository_path: "acme/legacy-worker",
        description: "Archived background job",
        web_url: "https://gitlab.com/acme/legacy-worker",
        default_branch: "main",
        color: "#2f6fed",
        is_active: false,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";

      if (url.endsWith("/me")) {
        return mockJson({
          id: "admin-1",
          email: "admin@acme.com",
          username: "admin",
          display_name: "System Administrator",
          role: "admin",
          is_active: true,
        });
      }
      if (url.includes("/developers")) {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Dennis",
              initials: "DE",
              role: "Software Developer",
              color: "#4d15c9",
              avatar_color: null,
              is_active: true,
              identities: [],
            },
            {
              id: "dev-2",
              display_name: "Ali",
              initials: "AL",
              role: "Software Developer",
              color: "#159b89",
              avatar_color: null,
              is_active: true,
              identities: [],
            },
          ],
        });
      }
      if (url.includes("/analytics/breakdown")) {
        return mockJson({
          items: [
            {
              project_id: "proj-usp",
              developer_id: "dev-1",
              added: 300,
              removed: 20,
              total_lines: 320,
              commits: 3,
            },
            {
              project_id: "proj-usp",
              developer_id: "dev-2",
              added: 200,
              removed: 30,
              total_lines: 230,
              commits: 2,
            },
            {
              project_id: "proj-usp-auth",
              developer_id: "dev-1",
              added: 180,
              removed: 20,
              total_lines: 200,
              commits: 12,
            },
          ],
        });
      }
      if (url.includes("/projects") && method === "GET") {
        const includeInactive = url.includes("include_inactive=true");
        return mockJson({
          items: includeInactive ? projects : projects.filter((p) => p.is_active),
        });
      }
      if (url.includes("/projects/") && method === "PATCH") {
        const projectId = url.split("/projects/")[1].split("?")[0];
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        projects = projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                name: typeof body.name === "string" ? body.name : p.name,
                description:
                  body.description !== undefined
                    ? (body.description as string | null)
                    : p.description,
                default_branch:
                  typeof body.default_branch === "string" ? body.default_branch : p.default_branch,
                color: typeof body.color === "string" ? body.color : p.color,
                is_active: typeof body.is_active === "boolean" ? body.is_active : p.is_active,
              }
            : p,
        );
        const updated = projects.find((p) => p.id === projectId);
        return mockJson(updated ?? {});
      }
      if (url.includes("/projects/") && method === "DELETE") {
        const projectId = url.split("/projects/")[1].split("?")[0];
        projects = projects.filter((p) => p.id !== projectId);
        return new Response(null, { status: 204 });
      }
      if (url.includes("/analytics/summary")) {
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 1000,
            removed: 200,
            total_lines: 1200,
            commits: 10,
            active_projects: projects.filter((p) => p.is_active).length,
            active_developers: 1,
          },
          developers: [],
          projects: [
            {
              project_id: "proj-1",
              added: 1000,
              removed: 200,
              total_lines: 1200,
              commits: 10,
              active_developers: 1,
              last_activity_at: "2026-12-02T08:00:00Z",
            },
          ],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects");

    await waitFor(() => {
      expect(screen.getAllByText("Core API").length).toBeGreaterThanOrEqual(1);
    });

    // Inactive project is hidden until admin clicks "Show paused".
    expect(screen.queryByText("Legacy Worker")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Add repository/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Show paused/i }));
    await waitFor(() => {
      expect(screen.getAllByText("Legacy Worker").length).toBeGreaterThanOrEqual(1);
    });

    // Edit Core API display name.
    await user.click(screen.getByRole("button", { name: "Edit Core API" }));
    const nameInput = screen.getByLabelText(/Display name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Core Platform API");
    await user.click(screen.getByRole("button", { name: /Save changes/i }));

    await waitFor(() => {
      expect(screen.getByText(/Saved changes to "Core Platform API"/i)).toBeInTheDocument();
    });

    // Pause Core Platform API directly from card action.
    await user.click(screen.getByRole("button", { name: "Pause Core Platform API" }));
    await waitFor(() => {
      expect(screen.getByText(/Paused "Core Platform API"/i)).toBeInTheDocument();
    });

    // Permanently delete Legacy Worker via confirmation dialog (managed from comparison table since it has 0 commits).
    const cardsSection = screen.getByRole("region", { name: "Tracked projects" });
    expect(within(cardsSection).queryByText("Legacy Worker")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete row Legacy Worker" }));
    expect(screen.getByText(/Delete permanently/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Delete permanently/i }));

    await waitFor(() => {
      expect(screen.getByText(/Deleted "Legacy Worker"/i)).toBeInTheDocument();
    });
  });

  it("keeps ProjectsPage read-only for viewer accounts", async () => {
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
              color: "#4d15c9",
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
            added: 200,
            removed: 50,
            total_lines: 250,
            commits: 3,
            active_projects: 1,
            active_developers: 1,
          },
          developers: [],
          projects: [
            {
              project_id: "proj-1",
              added: 200,
              removed: 50,
              total_lines: 250,
              commits: 3,
              active_developers: 1,
              last_activity_at: "2026-12-02T08:00:00Z",
            },
          ],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects");

    await waitFor(() => {
      expect(screen.getAllByText("Core API").length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.queryByRole("link", { name: /Add repository/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Show paused/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit Core API/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete Core API/i })).not.toBeInTheDocument();
  });

  it("supports search, column sorting, and pagination in Project comparison", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    const projects: Project[] = Array.from({ length: 14 }, (_, idx) => {
      const num = String(idx + 1).padStart(2, "0");
      return {
        id: `proj-${num}`,
        connection_id: "conn-1",
        gitlab_project_id: 100 + idx,
        name: `Service ${num}`,
        repository_path: `acme/service-${num}`,
        description: idx === 13 ? "Special search match" : "Regular service",
        web_url: `https://gitlab.com/acme/service-${num}`,
        default_branch: "main",
        color: "#4d15c9",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      };
    });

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
      if (url.includes("/projects")) {
        return mockJson({ items: projects });
      }
      if (url.includes("/analytics/summary")) {
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 1400,
            removed: 0,
            total_lines: 1400,
            commits: 140,
            active_projects: 14,
            active_developers: 1,
          },
          developers: [],
          projects: projects.map((p, idx) => ({
            project_id: p.id,
            added: (idx + 1) * 100,
            removed: 0,
            total_lines: (idx + 1) * 100,
            commits: 14 - idx,
            active_developers: 1,
            last_activity_at: `2026-12-${String(Math.min(idx + 1, 28)).padStart(2, "0")}T08:00:00Z`,
          })),
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects");

    await waitFor(() => {
      expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    });

    // Default sort is Total lines desc -> Service 14 is first row on page 1.
    const getFirstTableRowText = () =>
      screen.getAllByRole("row")[1]?.textContent ?? "";
    expect(getFirstTableRowText()).toContain("Service 14");

    // Navigate to page 2 -> Service 02 and Service 01 appear.
    await user.click(screen.getByRole("button", { name: /^Next$/i }));
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(getFirstTableRowText()).toContain("Service 02");

    // Sort by Commits desc -> Service 01 (14 commits) jumps to row 1 and resets to Page 1.
    await user.click(screen.getByRole("button", { name: /^Commits$/i }));
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(getFirstTableRowText()).toContain("Service 01");

    // Search narrows table to Service 14 only.
    await user.type(screen.getByRole("searchbox", { name: /Search projects/i }), "service-14");
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(getFirstTableRowText()).toContain("Service 14");
  });

  it("hides zero-commit active projects from cards and Project comparison while showing paused projects when enabled", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    const projects: Project[] = [
      {
        id: "proj-active",
        connection_id: "conn-1",
        gitlab_project_id: 201,
        name: "Active Service",
        repository_path: "acme/active-service",
        description: "Has recent commits",
        web_url: "https://gitlab.com/acme/active-service",
        default_branch: "main",
        color: "#4d15c9",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "proj-idle",
        connection_id: "conn-1",
        gitlab_project_id: 202,
        name: "Idle Service",
        repository_path: "acme/idle-service",
        description: "No commits in range",
        web_url: "https://gitlab.com/acme/idle-service",
        default_branch: "main",
        color: "#2f6fed",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "proj-paused",
        connection_id: "conn-1",
        gitlab_project_id: 203,
        name: "Paused Service",
        repository_path: "acme/paused-service",
        description: "Paused repository with no commits in range",
        web_url: "https://gitlab.com/acme/paused-service",
        default_branch: "main",
        color: "#0e6746",
        is_active: false,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/me")) {
        return mockJson({
          id: "admin-1",
          email: "admin@acme.com",
          username: "admin",
          display_name: "System Administrator",
          role: "admin",
          is_active: true,
        });
      }
      if (url.includes("/projects")) {
        const includeInactive = url.includes("include_inactive=true");
        return mockJson({
          items: includeInactive ? projects : projects.filter((p) => p.is_active),
        });
      }
      if (url.includes("/analytics/summary")) {
        return mockJson({
          from: "2026-12-08",
          to: "2026-12-08",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 120,
            removed: 30,
            total_lines: 150,
            commits: 5,
            active_projects: 1,
            active_developers: 1,
          },
          developers: [],
          projects: [
            {
              project_id: "proj-active",
              added: 120,
              removed: 30,
              total_lines: 150,
              commits: 5,
              active_developers: 1,
              last_activity_at: "2026-12-08T08:00:00Z",
            },
          ],
          data_as_of: "2026-12-08T09:00:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects");

    const cardsSection = await screen.findByRole("region", { name: "Tracked projects" });
    await waitFor(() => {
      expect(within(cardsSection).getByText("Active Service")).toBeInTheDocument();
    });

    // Zero-commit active project is excluded from both cards and Project comparison.
    expect(within(cardsSection).queryByText("Idle Service")).not.toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Active Service")).toBeInTheDocument();
    expect(within(table).queryByText("Idle Service")).not.toBeInTheDocument();
    expect(within(table).queryByText("Paused Service")).not.toBeInTheDocument();

    // Enabling "Show paused" exposes paused projects in Project comparison (still hidden from cards).
    await user.click(screen.getByRole("button", { name: /Show paused/i }));
    await waitFor(() => {
      expect(within(screen.getByRole("table")).getByText("Paused Service")).toBeInTheDocument();
    });
    expect(within(cardsSection).queryByText("Paused Service")).not.toBeInTheDocument();
    expect(within(screen.getByRole("table")).queryByText("Idle Service")).not.toBeInTheDocument();
  });

  it("renders Daily, Weekday, and Hour code activity charts on ProjectDetailPage", async () => {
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
              display_name: "Dennis",
              initials: "DE",
              role: "Software Developer",
              color: "#4d15c9",
              avatar_color: "#4d15c9",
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
              description: "Primary backend service",
              web_url: "https://gitlab.com/acme/core-api",
              default_branch: "main",
              color: "#4d15c9",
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
            added: 400,
            removed: 100,
            total_lines: 500,
            commits: 4,
            active_projects: 1,
            active_developers: 1,
          },
          developers: [
            {
              developer_id: "dev-1",
              added: 400,
              removed: 100,
              total_lines: 500,
              commits: 4,
              active_projects: 1,
              contribution_percent: 100,
            },
          ],
          projects: [],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      if (url.includes("/analytics/daily")) {
        return mockJson({
          stack_by: "developer",
          timezone: "Asia/Kuala_Lumpur",
          days: [
            {
              date: "2026-11-26",
              weekday: "Thu",
              total_lines: 500,
              series: [
                { id: "dev-1", added: 400, removed: 100, total_lines: 500, commits: 4 },
              ],
            },
          ],
        });
      }
      if (url.includes("/analytics/time-distribution")) {
        return mockJson({
          stack_by: "developer",
          timezone: "Asia/Kuala_Lumpur",
          weekdays: weekdayLabels.map((weekday, idx) => ({
            weekday_index: idx,
            weekday,
            total_lines: idx === 3 ? 500 : 0,
            commits: idx === 3 ? 4 : 0,
            series:
              idx === 3
                ? [{ id: "dev-1", added: 400, removed: 100, total_lines: 500, commits: 4 }]
                : [{ id: "dev-1", added: 0, removed: 0, total_lines: 0, commits: 0 }],
          })),
          hours: Array.from({ length: 24 }, (_, hour) => ({
            hour,
            label: `${String(hour).padStart(2, "0")}:00`,
            total_lines: hour === 10 ? 500 : 0,
            commits: hour === 10 ? 4 : 0,
            series:
              hour === 10
                ? [{ id: "dev-1", added: 400, removed: 100, total_lines: 500, commits: 4 }]
                : [{ id: "dev-1", added: 0, removed: 0, total_lines: 0, commits: 0 }],
          })),
        });
      }
      if (url.includes("/commits")) {
        return mockJson({ items: [], page: 1, page_size: 12, total: 0 });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects/proj-1");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Daily)" })).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Code activity (Weekly)" }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Weekday)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Hour)" })).toBeInTheDocument();
      expect(screen.getByText("Asia/Kuala_Lumpur")).toBeInTheDocument();
    });

    expect(
      requestedUrls.some(
        (u) =>
          u.includes("/analytics/time-distribution") &&
          u.includes("stack_by=developer") &&
          u.includes("project_ids=proj-1"),
      ),
    ).toBe(true);

    // Selecting "Last 14 days" (>= 14 days) shows Code activity (Weekly) before Code activity (Weekday).
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last 14 days" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Weekly)" })).toBeInTheDocument();
    });
    const projectWeeklyHeading = screen.getByRole("heading", { name: "Code activity (Weekly)" });
    const projectWeekdayHeading = screen.getByRole("heading", { name: "Code activity (Weekday)" });
    expect(
      projectWeeklyHeading.compareDocumentPosition(projectWeekdayHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Selecting "Last year" (> 2 months) switches Code activity (Daily) to Code activity (Monthly) and keeps Weekly.
    await user.click(screen.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last year" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Monthly)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Weekly)" })).toBeInTheDocument();
    });
  });

  it("groups multi-namespace projects on ProjectsPage and opens ProjectGroupDetailPage", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    const syncedGroups = [
      {
        id: "g-root",
        connection_id: "conn-1",
        gitlab_group_id: 10,
        parent_gitlab_group_id: null,
        name: "GSFTech",
        path: "gsftech",
        full_path: "gsftech",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech",
      },
      {
        id: "g-cloud",
        connection_id: "conn-1",
        gitlab_group_id: 20,
        parent_gitlab_group_id: 10,
        name: "Cloud",
        path: "cloud",
        full_path: "gsftech/cloud",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech/cloud",
      },
      {
        id: "g-ecacentral",
        connection_id: "conn-1",
        gitlab_group_id: 21,
        parent_gitlab_group_id: 20,
        name: "ecaCentral",
        path: "ecacentral",
        full_path: "gsftech/cloud/ecacentral",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech/cloud/ecacentral",
      },
      {
        id: "g-usp",
        connection_id: "conn-1",
        gitlab_group_id: 30,
        parent_gitlab_group_id: 10,
        name: "Unified Security Platform",
        path: "unified-security-platform",
        full_path: "gsftech/unified-security-platform",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech/unified-security-platform",
      },
    ];

    const projects: Project[] = [
      {
        id: "proj-central",
        connection_id: "conn-1",
        gitlab_project_id: 501,
        gitlab_group_id: 21,
        name: "Gsf.Central.Core",
        repository_path: "gsftech/cloud/ecacentral/Gsf.Central.Core",
        description: null,
        web_url: "https://gitlab.com/gsftech/cloud/ecacentral/Gsf.Central.Core",
        default_branch: "main",
        color: "#4d15c9",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "proj-usp",
        connection_id: "conn-1",
        gitlab_project_id: 502,
        gitlab_group_id: 30,
        name: "Gsf.Usp.Server",
        repository_path: "gsftech/unified-security-platform/Gsf.Usp.Server",
        description: null,
        web_url: "https://gitlab.com/gsftech/unified-security-platform/Gsf.Usp.Server",
        default_branch: "main",
        color: "#159b89",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "proj-usp-auth",
        connection_id: "conn-1",
        gitlab_project_id: 503,
        gitlab_group_id: 30,
        name: "Gsf.Usp.Auth",
        repository_path: "gsftech/unified-security-platform/Gsf.Usp.Auth",
        description: null,
        web_url: "https://gitlab.com/gsftech/unified-security-platform/Gsf.Usp.Auth",
        default_branch: "main",
        color: "#2f6fed",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "proj-usp-idle",
        connection_id: "conn-1",
        gitlab_project_id: 504,
        gitlab_group_id: 30,
        name: "Gsf.Usp.Idle",
        repository_path: "gsftech/unified-security-platform/Gsf.Usp.Idle",
        description: null,
        web_url: "https://gitlab.com/gsftech/unified-security-platform/Gsf.Usp.Idle",
        default_branch: "main",
        color: "#d97706",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];

    const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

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
              display_name: "Dennis",
              initials: "DE",
              role: "Software Developer",
              color: "#4d15c9",
              avatar_color: null,
              is_active: true,
              identities: [],
            },
            {
              id: "dev-2",
              display_name: "Ali",
              initials: "AL",
              role: "Software Developer",
              color: "#159b89",
              avatar_color: null,
              is_active: true,
              identities: [],
            },
          ],
        });
      }
      if (url.includes("/analytics/breakdown")) {
        return mockJson({
          items: [
            {
              project_id: "proj-usp",
              developer_id: "dev-1",
              added: 300,
              removed: 20,
              total_lines: 320,
              commits: 3,
            },
            {
              project_id: "proj-usp",
              developer_id: "dev-2",
              added: 200,
              removed: 30,
              total_lines: 230,
              commits: 2,
            },
            {
              project_id: "proj-usp-auth",
              developer_id: "dev-1",
              added: 180,
              removed: 20,
              total_lines: 200,
              commits: 12,
            },
          ],
        });
      }
      if (url.includes("/projects/groups")) {
        return mockJson({ items: syncedGroups });
      }
      if (url.includes("/projects")) {
        return mockJson({ items: projects });
      }
      if (url.includes("/analytics/summary")) {
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 900,
            removed: 100,
            total_lines: 1000,
            commits: 8,
            active_projects: 2,
            active_developers: 2,
          },
          developers: [],
          projects: [
            {
              project_id: "proj-central",
              added: 400,
              removed: 50,
              total_lines: 450,
              commits: 3,
              active_developers: 1,
              last_activity_at: "2026-12-02T08:00:00Z",
            },
            {
              project_id: "proj-usp",
              added: 500,
              removed: 50,
              total_lines: 550,
              commits: 5,
              active_developers: 2,
              last_activity_at: "2026-12-02T09:00:00Z",
            },
            {
              project_id: "proj-usp-auth",
              added: 180,
              removed: 20,
              total_lines: 200,
              commits: 12,
              active_developers: 1,
              last_activity_at: "2026-12-02T07:00:00Z",
            },
            {
              project_id: "proj-usp-idle",
              added: 0,
              removed: 0,
              total_lines: 0,
              commits: 0,
              active_developers: 0,
              last_activity_at: null,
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
              date: "2026-12-02",
              weekday: "Wed",
              total_lines: 550,
              series: [
                { id: "proj-usp", added: 500, removed: 50, total_lines: 550, commits: 5 },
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
            total_lines: idx === 2 ? 550 : 0,
            commits: idx === 2 ? 5 : 0,
            series:
              idx === 2
                ? [{ id: "proj-usp", added: 500, removed: 50, total_lines: 550, commits: 5 }]
                : [],
          })),
          hours: Array.from({ length: 24 }, (_, hour) => ({
            hour,
            label: `${String(hour).padStart(2, "0")}:00`,
            total_lines: hour === 9 ? 550 : 0,
            commits: hour === 9 ? 5 : 0,
            series:
              hour === 9
                ? [{ id: "proj-usp", added: 500, removed: 50, total_lines: 550, commits: 5 }]
                : [],
          })),
        });
      }
      if (url.includes("/commits")) {
        return mockJson({ items: [], page: 1, page_size: 12, total: 0 });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects");

    await waitFor(() => {
      expect(screen.getByText("Active product groups")).toBeInTheDocument();
      expect(screen.getAllByText("Unified Security Platform").length).toBeGreaterThanOrEqual(1);
    });

    // Product group cards show last commit date & time, active devs avatar stack, and no duplicate Group details link.
    const cardsRegion = screen.getByRole("region", { name: "Tracked projects" });
    expect(within(cardsRegion).queryByRole("link", { name: /Group details/i })).not.toBeInTheDocument();
    expect(within(cardsRegion).getAllByText(/\d{1,2} \w+ \d{4} · \d{2}:\d{2}/).length).toBeGreaterThanOrEqual(1);
    await waitFor(() => {
      expect(within(cardsRegion).getByLabelText("2 active developers")).toBeInTheDocument();
    });

    // Grouped Project comparison renders deduplicated group avatar stack before expanding.
    const projectsTable = screen.getByRole("table");
    await waitFor(() => {
      expect(within(projectsTable).getByRole("link", { name: "Dennis" })).toBeInTheDocument();
      expect(within(projectsTable).getByRole("link", { name: "Ali" })).toBeInTheDocument();
    });

    // Switch to Flat view to see individual repo rows directly with per-repo avatar stacks.
    await user.click(screen.getByRole("button", { name: /^Flat$/i }));
    expect(screen.getByText("Gsf.Usp.Server")).toBeInTheDocument();
    expect(screen.getByText("Gsf.Central.Core")).toBeInTheDocument();
    expect(within(projectsTable).getAllByRole("link", { name: "Dennis" }).length).toBe(2);

    // Navigate directly to Group Detail page and verify all charts, Lines changed, and preserved cards.
    const detailRender = renderAt("/projects/groups/g-30");
    const detailScope = within(detailRender.container);
    await waitFor(() => {
      expect(detailScope.getByRole("heading", { name: "Lines changed" })).toBeInTheDocument();
      expect(detailScope.getByRole("heading", { name: "Developer contribution" })).toBeInTheDocument();
      expect(detailScope.getByRole("heading", { name: "Code activity (Daily)" })).toBeInTheDocument();
      expect(
        detailScope.queryByRole("heading", { name: "Code activity (Weekly)" }),
      ).not.toBeInTheDocument();
      expect(detailScope.getByRole("heading", { name: "Code activity (Weekday)" })).toBeInTheDocument();
      expect(detailScope.getByRole("heading", { name: "Code activity (Hour)" })).toBeInTheDocument();
      expect(detailScope.getByRole("heading", { name: "Subgroups & repositories" })).toBeInTheDocument();
      expect(detailScope.getByRole("heading", { name: "Recent commits" })).toBeInTheDocument();
      expect(detailScope.getByText("Asia/Kuala_Lumpur")).toBeInTheDocument();
    });

    // Zero-commit repository is hidden from Subgroups & repositories, and active devs render as an avatar stack.
    const repoTable = detailScope.getAllByRole("table")[0];
    expect(within(repoTable).getByText("Gsf.Usp.Server")).toBeInTheDocument();
    expect(within(repoTable).getByText("Gsf.Usp.Auth")).toBeInTheDocument();
    expect(within(repoTable).queryByText("Gsf.Usp.Idle")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(within(repoTable).getAllByRole("link", { name: "Dennis" }).length).toBe(2);
      expect(within(repoTable).getByRole("link", { name: "Ali" })).toHaveAttribute(
        "href",
        "/developers/dev-2",
      );
    });

    // Default sort is Total lines desc -> Gsf.Usp.Server (550 lines) first.
    expect(within(repoTable).getAllByRole("row")[1]?.textContent ?? "").toContain("Gsf.Usp.Server");

    // Sort by Commits desc -> Gsf.Usp.Auth (12 commits) moves first.
    await user.click(within(repoTable).getByRole("button", { name: /^Commits$/i }));
    expect(within(repoTable).getAllByRole("row")[1]?.textContent ?? "").toContain("Gsf.Usp.Auth");

    // Search repositories filters down to Gsf.Usp.Server only.
    await user.type(detailScope.getByRole("searchbox", { name: /Search repositories/i }), "server");
    expect(within(repoTable).getAllByRole("row")).toHaveLength(2);
    expect(within(repoTable).getAllByRole("row")[1]?.textContent ?? "").toContain("Gsf.Usp.Server");

    // Stack toggle lists By developer first, then By repository, and persists the user's choice.
    const stackGroup = detailScope.getByRole("group", { name: "Chart stack dimension" });
    const stackButtons = within(stackGroup).getAllByRole("button");
    expect(stackButtons.map((btn) => btn.textContent?.trim())).toEqual([
      "By developer",
      "By repository",
    ]);
    expect(stackButtons[0]).toHaveAttribute("aria-pressed", "true");

    await user.click(stackButtons[1]);
    expect(stackButtons[1]).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("dad_project_group_stack_by")).toBe("project");

    // Option B in By repository mode places full-width Repository breakdown above Lines changed above Daily chart.
    const groupRepoBreakdown = detailScope.getByRole("heading", { name: "Repository breakdown" });
    const groupLinesChanged = detailScope.getByRole("heading", { name: "Lines changed" });
    const groupDailyChart = detailScope.getByRole("heading", { name: "Code activity (Daily)" });
    expect(
      groupRepoBreakdown.compareDocumentPosition(groupLinesChanged) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      groupLinesChanged.compareDocumentPosition(groupDailyChart) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(detailScope.getByText("2 repos")).toBeInTheDocument();
    expect(
      detailScope.getByRole("searchbox", { name: /Search repository breakdown/i }),
    ).toBeInTheDocument();
    expect(detailScope.getByRole("heading", { name: "Subgroups & repositories" })).toBeInTheDocument();
    expect(detailScope.getByRole("heading", { name: "Recent commits" })).toBeInTheDocument();

    // Selecting "Last 14 days" (>= 14 days) shows Code activity (Weekly) before Code activity (Weekday).
    await user.click(detailScope.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last 14 days" }));
    await waitFor(() => {
      expect(
        detailScope.getByRole("heading", { name: "Code activity (Weekly)" }),
      ).toBeInTheDocument();
    });
    const groupWeeklyHeading = detailScope.getByRole("heading", { name: "Code activity (Weekly)" });
    const groupWeekdayHeading = detailScope.getByRole("heading", {
      name: "Code activity (Weekday)",
    });
    expect(
      groupWeeklyHeading.compareDocumentPosition(groupWeekdayHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Selecting "Last year" (> 2 months) switches group Code activity (Daily) to Monthly and keeps Weekly.
    await user.click(detailScope.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last year" }));
    await waitFor(() => {
      expect(
        detailScope.getByRole("heading", { name: "Code activity (Monthly)" }),
      ).toBeInTheDocument();
      expect(
        detailScope.getByRole("heading", { name: "Code activity (Weekly)" }),
      ).toBeInTheDocument();
    });

    // Re-mounting ProjectGroupDetailPage restores the remembered By repository choice.
    const secondDetailRender = renderAt("/projects/groups/g-30");
    const secondScope = within(secondDetailRender.container);
    await waitFor(() => {
      expect(
        secondScope.getByRole("button", { name: /By repository/i }),
      ).toHaveAttribute("aria-pressed", "true");
    });
    secondDetailRender.unmount();
  });

  it("allows admins to configure file exclusion rules on ProjectGroupDetailPage", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    const groupPatchPayloads: unknown[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";

      if (url.endsWith("/me")) {
        return mockJson({
          id: "admin-1",
          email: "admin@acme.com",
          username: "admin",
          display_name: "Admin User",
          role: "admin",
          is_active: true,
        });
      }
      if (url.includes("/developers")) {
        return mockJson({ items: [] });
      }
      if (url.includes("/projects/groups/grp-30") && method === "PATCH") {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        groupPatchPayloads.push(body);
        return mockJson({
          id: "grp-30",
          connection_id: "conn-1",
          gitlab_group_id: 30,
          parent_gitlab_group_id: 10,
          name: "Unified Security Platform",
          path: "unified-security-platform",
          full_path: "gsftech/unified-security-platform",
          description: null,
          web_url: "https://gitlab.example.com/gsftech/unified-security-platform",
          file_exclusion_mode: body.file_exclusion_mode,
          file_exclusion_patterns: body.file_exclusion_patterns,
          exclude_gitlab_generated_override: body.exclude_gitlab_generated_override,
          affected_projects: 2,
          recalculated_commits: 45,
          updated_commits: 6,
        });
      }
      if (url.includes("/projects/groups")) {
        return mockJson({
          items: [
            {
              id: "grp-30",
              connection_id: "conn-1",
              gitlab_group_id: 30,
              parent_gitlab_group_id: 10,
              name: "Unified Security Platform",
              path: "unified-security-platform",
              full_path: "gsftech/unified-security-platform",
              description: null,
              web_url: "https://gitlab.example.com/gsftech/unified-security-platform",
              file_exclusion_mode: "inherit",
              file_exclusion_patterns: [],
              exclude_gitlab_generated_override: null,
            },
          ],
        });
      }
      if (url.includes("/projects")) {
        return mockJson({
          items: [
            {
              id: "p-1",
              connection_id: "conn-1",
              gitlab_project_id: 301,
              gitlab_group_id: 30,
              name: "Gsf.Usp.Auth",
              repository_path: "gsftech/unified-security-platform/Gsf.Usp.Auth",
              description: null,
              web_url: "https://gitlab.example.com/gsftech/unified-security-platform/Gsf.Usp.Auth",
              default_branch: "main",
              color: "#4d15c9",
              is_active: true,
              created_at: "2026-11-01T00:00:00Z",
              updated_at: "2026-11-01T00:00:00Z",
            },
          ],
        });
      }
      if (url.includes("/analytics/summary")) {
        return mockJson({
          from: "2026-12-01",
          to: "2026-12-10",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 0,
            removed: 0,
            total_lines: 0,
            commits: 0,
            active_projects: 0,
            active_developers: 0,
          },
          developers: [],
          projects: [],
          data_as_of: null,
        });
      }
      if (url.includes("/analytics/daily")) {
        return mockJson({ stack_by: "developer", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      if (url.includes("/analytics/time-distribution")) {
        return mockJson({
          stack_by: "developer",
          timezone: "Asia/Kuala_Lumpur",
          weekdays: [],
          hours: [],
        });
      }
      if (url.includes("/analytics/breakdown")) {
        return mockJson({ items: [] });
      }
      if (url.includes("/commits")) {
        return mockJson({ items: [], page: 1, page_size: 12, total: 0 });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects/groups/g-30");

    const rulesButton = await screen.findByRole("button", { name: /File exclusion rules/i });
    await user.click(rulesButton);

    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText(/Inheritance mode/i), "extend");
    await user.type(within(dialog).getByLabelText(/Additional group glob patterns/i), "CustomGen/");
    await user.click(within(dialog).getByRole("button", { name: /Save & recalculate/i }));

    await waitFor(() => {
      expect(groupPatchPayloads).toEqual([
        {
          file_exclusion_mode: "extend",
          file_exclusion_patterns: ["CustomGen/"],
          exclude_gitlab_generated_override: null,
        },
      ]);
    });
    expect(
      await screen.findByText(/recalculated 45 indexed commits across 2 repositories \(6 updated\)/i),
    ).toBeInTheDocument();
  });
});
