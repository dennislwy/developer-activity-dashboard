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

describe("SyncPage", () => {
  it("displays repository sync status, inspects latest run, and queues manual sync", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";

      if (url.endsWith("/me")) {
        return mockJson({
          id: "admin-1",
          email: "admin@acme.local",
          username: "admin",
          display_name: "Admin User",
          role: "admin",
          is_active: true,
        });
      }
      if (url.endsWith("/sync/status")) {
        return mockJson({
          items: [
            {
              project_id: "proj-1",
              project_name: "Core API",
              repository_path: "acme/core-api",
              last_success_at: "2026-12-02T09:00:00Z",
              watermark_at: "2026-12-02T08:55:00Z",
              latest_run_id: "run-1",
              latest_run_status: "succeeded",
              latest_run_finished_at: "2026-12-02T09:00:00Z",
              latest_error: null,
            },
          ],
        });
      }
      if (url.endsWith("/sync/runs/run-1") && method === "GET") {
        return mockJson({
          id: "run-1",
          project_id: "proj-1",
          status: "succeeded",
          trigger: "manual",
          claimed_by: "worker-local",
          requested_at: "2026-12-02T08:59:00Z",
          started_at: "2026-12-02T08:59:05Z",
          finished_at: "2026-12-02T09:00:00Z",
          window_from: null,
          window_to: null,
          commits_imported: 12,
          commits_updated: 3,
          commits_unmapped: 0,
          error_message: null,
          attempt: 1,
          max_attempts: 3,
        });
      }
      if (url.endsWith("/sync/runs") && method === "POST") {
        return mockJson(
          {
            runs: [
              {
                id: "run-2",
                project_id: "proj-1",
                status: "queued",
                trigger: "manual",
                claimed_by: null,
                requested_at: "2026-12-03T00:50:00Z",
                started_at: null,
                finished_at: null,
                window_from: null,
                window_to: null,
                commits_imported: 0,
                commits_updated: 0,
                commits_unmapped: 0,
                error_message: null,
                attempt: 1,
                max_attempts: 3,
              },
            ],
          },
          202,
        );
      }
      if (url.endsWith("/sync/runs/run-2") && method === "GET") {
        return mockJson({
          id: "run-2",
          project_id: "proj-1",
          status: "succeeded",
          trigger: "manual",
          claimed_by: "worker-local",
          requested_at: "2026-12-03T00:50:00Z",
          started_at: "2026-12-03T00:50:01Z",
          finished_at: "2026-12-03T00:50:05Z",
          window_from: null,
          window_to: null,
          commits_imported: 1,
          commits_updated: 0,
          commits_unmapped: 0,
          error_message: null,
          attempt: 1,
          max_attempts: 3,
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/sync");

    await waitFor(() => {
      expect(screen.getByText("Core API")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Inspect run/i }));
    await waitFor(() => {
      expect(screen.getByText("worker-local")).toBeInTheDocument();
    });
    expect(screen.getByText("12")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /^Close$/i })[0]);

    // Select a calendar preset in the Dashboard-style sync window picker, then clear it.
    await user.click(screen.getByRole("button", { name: /Select sync window date range/i }));
    await user.click(screen.getByRole("button", { name: /Last 7 days/i }));
    expect(screen.getByRole("button", { name: /Clear sync window/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Clear sync window/i }));
    expect(screen.queryByRole("button", { name: /Clear sync window/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Sync now/i }));

    await waitFor(() => {
      expect(screen.getByText(/Queued 1 manual sync run/i)).toBeInTheDocument();
    });
  });

  it("redirects non-admin users away from /sync to /dashboard", async () => {
    storeToken("viewer-jwt", true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/me")) {
        return mockJson({
          id: "viewer-1",
          email: "viewer@acme.local",
          username: "viewer",
          display_name: "Viewer User",
          role: "viewer",
          is_active: true,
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
      return mockJson({ items: [] });
    });

    renderAt("/sync");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    });
  });
});
