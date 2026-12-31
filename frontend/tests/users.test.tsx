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

describe("UsersPage", () => {
  it("lists users, creates a new admin user, and disables deleting current admin", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    const accounts = [
      {
        id: "admin-1",
        email: "admin@acme.com",
        username: "acmeadmin",
        display_name: "System Administrator",
        role: "admin",
        is_active: true,
        last_login_at: "2026-12-09T08:30:00Z",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "viewer-1",
        email: "viewer@acme.com",
        username: "acmeviewer",
        display_name: "Read Only Viewer",
        role: "viewer",
        is_active: true,
        last_login_at: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";

      if (url.endsWith("/me")) {
        return mockJson(accounts[0]);
      }
      if (url.includes("/users") && method === "GET") {
        return mockJson({ items: accounts });
      }
      if (url.endsWith("/users") && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          email: string;
          username: string;
          display_name: string;
          role: string;
          is_active: boolean;
        };
        const created = {
          id: "admin-2",
          email: body.email.toLowerCase(),
          username: body.username.toLowerCase(),
          display_name: body.display_name,
          role: body.role,
          is_active: body.is_active ?? true,
          last_login_at: null,
          created_at: "2026-12-03T00:00:00Z",
          updated_at: "2026-12-03T00:00:00Z",
        };
        accounts.push(created);
        return mockJson(created, 201);
      }
      return mockJson({ items: [] });
    });

    renderAt("/users");

    await waitFor(() => {
      expect(screen.getByText("admin@acme.com")).toBeInTheDocument();
    });

    expect(screen.getByRole("columnheader", { name: /Last login/i })).toBeInTheDocument();
    expect(screen.getByText(/9 Dec 2026 · \d{2}:\d{2}/)).toBeInTheDocument();
    expect(screen.getByText("Never")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Delete acmeadmin/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Delete acmeviewer/i })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /Add user/i }));
    await user.type(screen.getByLabelText(/Display name/i), "Alice Tan");
    await user.type(screen.getByLabelText(/^Email$/i), "alice@acme.com");
    await user.type(screen.getByLabelText(/^Username$/i), "alice");

    // Password violating policy (too short and missing a number) is rejected client-side before POST /users runs.
    await user.type(screen.getByLabelText(/^Password/i), "short!");
    await user.click(screen.getByRole("button", { name: /Create user/i }));
    const policyAlert = await screen.findByRole("alert");
    expect(policyAlert).toHaveTextContent(/8–16 characters/i);

    await user.clear(screen.getByLabelText(/^Password/i));
    await user.type(screen.getByLabelText(/^Password/i), "StrongPass123");
    await user.click(screen.getByRole("button", { name: /Create user/i }));

    await waitFor(() => {
      expect(screen.getByText(/Created admin account "alice"/i)).toBeInTheDocument();
    });
  }, 30000);

  it("redirects non-admin users away from /users to /dashboard", async () => {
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

    renderAt("/users");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    });
  });
});
