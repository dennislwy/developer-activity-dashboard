import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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
        return mockJson({ items: [] });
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

    // Permanently delete Legacy Worker via confirmation dialog.
    await user.click(screen.getByRole("button", { name: "Delete Legacy Worker" }));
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
            added: 0,
            removed: 0,
            total_lines: 0,
            commits: 0,
            active_projects: 1,
            active_developers: 0,
          },
          developers: [],
          projects: [],
          data_as_of: null,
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
});
