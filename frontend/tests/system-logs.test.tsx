import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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

describe("SystemLogsPage", () => {
  it("supports admin navigation, filtering, searching, pagination, and detail inspection", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    const logRequests: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, "http://127.0.0.1:5173");

      if (parsed.pathname.endsWith("/me")) {
        return mockJson({
          id: "admin-1",
          email: "admin@acme.com",
          username: "acmeadmin",
          display_name: "Admin User",
          role: "admin",
          is_active: true,
        });
      }

      if (parsed.pathname.endsWith("/system/logs")) {
        logRequests.push(parsed.search);
        const page = Number(parsed.searchParams.get("page") ?? "1");
        const level = parsed.searchParams.get("level");
        const source = parsed.searchParams.get("source");
        const query = parsed.searchParams.get("q");

        if (query === "timeout") {
          return mockJson({
            items: [
              {
                id: "log-err-1",
                created_at: "2026-12-28T06:00:00Z",
                level: "ERROR",
                category: "sync",
                event: "sync.run.failed",
                message: "Sync run failed due to timeout on api-gateway",
                actor_user_id: null,
                actor_label: "worker",
                source: "worker",
                request_method: null,
                request_path: null,
                status_code: null,
                ip_address: null,
                details: { project_id: "proj-42", attempt: 3 },
              },
            ],
            total: 1,
            page: 1,
            page_size: 25,
            total_pages: 1,
            counts: { total: 1, info: 0, warning: 0, error: 1 },
          });
        }

        if (page === 2) {
          return mockJson({
            items: [
              {
                id: "log-page-2",
                created_at: "2026-12-27T10:00:00Z",
                level: "INFO",
                category: "auth",
                event: "auth.logout",
                message: "User acmeadmin logged out",
                actor_user_id: "admin-1",
                actor_label: "acmeadmin (admin@acme.com)",
                source: "api",
                request_method: "POST",
                request_path: "/api/v1/auth/logout",
                status_code: 200,
                ip_address: "127.0.0.1",
                details: {},
              },
            ],
            total: 30,
            page: 2,
            page_size: 25,
            total_pages: 2,
            counts: { total: 30, info: 20, warning: 6, error: 4 },
          });
        }

        return mockJson({
          items: [
            {
              id: "log-1",
              created_at: "2026-12-28T07:00:00Z",
              level: level ?? "INFO",
              category: "auth",
              event: "auth.login.succeeded",
              message: "User acmeadmin logged in",
              actor_user_id: "admin-1",
              actor_label: "acmeadmin (admin@acme.com)",
              source: source ?? "api",
              request_method: "POST",
              request_path: "/api/v1/auth/login",
              status_code: 200,
              ip_address: "10.0.0.5",
              details: { role: "admin", remember_me: true },
            },
          ],
          total: 30,
          page: 1,
          page_size: 25,
          total_pages: 2,
          counts: { total: 30, info: 20, warning: 6, error: 4 },
        });
      }

      return mockJson({ items: [] });
    });

    renderAt("/logs");

    expect(await screen.findByRole("link", { name: /^System logs$/i })).toBeInTheDocument();
    expect(await screen.findByText("User acmeadmin logged in")).toBeInTheDocument();

    // Pagination advances to page 2.
    await user.click(screen.getByRole("button", { name: /Next/i }));
    expect(await screen.findByText("User acmeadmin logged out")).toBeInTheDocument();
    expect(logRequests.some((qs) => qs.includes("page=2"))).toBe(true);

    // Filtering by severity, category, and source updates query parameters.
    await user.click(screen.getByRole("tab", { name: /Errors/i }));
    await user.selectOptions(screen.getByLabelText("Filter by category"), "sync");
    await user.selectOptions(screen.getByLabelText("Filter by source"), "worker");
    await waitFor(() => {
      expect(
        logRequests.some(
          (qs) => qs.includes("level=ERROR") && qs.includes("category=sync") && qs.includes("source=worker"),
        ),
      ).toBe(true);
    });

    // Debounced search filters logs and detail modal renders structured JSON metadata.
    await user.type(screen.getByLabelText("Search system logs"), "timeout");
    expect(
      await screen.findByText("Sync run failed due to timeout on api-gateway"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Inspect$/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("sync.run.failed")).toBeInTheDocument();
    expect(within(dialog).getByText(/"project_id": "proj-42"/)).toBeInTheDocument();
  }, 30000);

  it("hides System logs link and redirects viewers away from /logs", async () => {
    storeToken("viewer-jwt", true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, "http://127.0.0.1:5173");

      if (parsed.pathname.endsWith("/me")) {
        return mockJson({
          id: "viewer-1",
          email: "viewer@acme.com",
          username: "viewer",
          display_name: "Viewer User",
          role: "viewer",
          is_active: true,
        });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
        return mockJson({
          from: "2026-12-22",
          to: "2026-12-28",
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
      if (parsed.pathname.endsWith("/analytics/daily")) {
        return mockJson({ stack_by: "developer", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      return mockJson({ items: [] });
    });

    renderAt("/logs");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Dashboard$/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("link", { name: /System logs/i })).not.toBeInTheDocument();
  });
});
