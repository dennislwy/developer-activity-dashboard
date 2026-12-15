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

describe("Dark theme support", () => {
  it("toggles between light and dark theme from the topbar and AccountMenu and persists preference", async () => {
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

    renderAt("/dashboard");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Switch to dark theme/i })).toBeInTheDocument();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    // Toggle to dark theme via topbar icon button.
    await user.click(screen.getByRole("button", { name: /Switch to dark theme/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("dad_theme")).toBe("dark");
    expect(screen.getByRole("button", { name: /Switch to light theme/i })).toBeInTheDocument();

    // Open Account menu and switch to Light, then System.
    await user.click(screen.getByRole("button", { name: /Open account menu/i }));
    await user.click(screen.getByRole("button", { name: /^Light$/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("dad_theme")).toBe("light");

    await user.click(screen.getByRole("button", { name: /^System$/i }));
    expect(localStorage.getItem("dad_theme")).toBe("system");
  });

  it("allows toggling dark theme on the LoginPage", async () => {
    const user = userEvent.setup();
    renderAt("/login");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Switch to dark theme/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Switch to dark theme/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("dad_theme")).toBe("dark");
  });
});
