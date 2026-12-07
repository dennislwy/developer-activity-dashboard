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
});
