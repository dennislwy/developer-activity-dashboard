import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "@/App";
import { storeToken } from "@/lib/api";
import { FRONTEND_VERSION } from "@/lib/version";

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

describe("AccountMenu & forced self-service password change", () => {
  it("opens Change password only inside My account and enforces 8-16 character policy", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    const passwordPayloads: Array<{ current_password: string; new_password: string }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, "http://127.0.0.1:5173");
      const method = (init?.method ?? "GET").toUpperCase();

      if (parsed.pathname.endsWith("/me") && method === "GET") {
        return mockJson({
          id: "viewer-1",
          email: "viewer@acme.com",
          username: "acmeviewer",
          display_name: "Viewer User",
          role: "viewer",
          is_active: true,
          must_change_password: false,
        });
      }
      if (parsed.pathname.endsWith("/me/password") && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          current_password: string;
          new_password: string;
        };
        passwordPayloads.push(body);
        if (body.current_password !== "ViewerPass123!") {
          return mockJson(
            {
              error: {
                code: "invalid_current_password",
                message: "Current password is incorrect.",
              },
            },
            422,
          );
        }
        return mockJson({ status: "password_updated" });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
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
      if (parsed.pathname.endsWith("/analytics/daily")) {
        return mockJson({ stack_by: "developer", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      return mockJson({ items: [] });
    });

    renderAt("/dashboard");

    // Outer account menu popover has My account, About, Sign out — NOT an outer Change password item.
    await user.click(await screen.findByRole("button", { name: /Open account menu/i }));
    expect(screen.queryByRole("button", { name: /Change password/i })).not.toBeInTheDocument();

    // Opening My account reveals the Change password button.
    await user.click(screen.getByRole("button", { name: /My account/i }));
    const accountDialog = await screen.findByRole("dialog");
    await user.click(within(accountDialog).getByRole("button", { name: /Change password/i }));

    const dialog = await screen.findByRole("dialog");

    const currentInput = within(dialog).getByLabelText("Current password");
    const newInput = within(dialog).getByLabelText("New password");
    const confirmInput = within(dialog).getByLabelText("Confirm new password");

    // All three password fields start masked and toggle independently via their eye buttons.
    expect(currentInput).toHaveAttribute("type", "password");
    expect(newInput).toHaveAttribute("type", "password");
    expect(confirmInput).toHaveAttribute("type", "password");

    await user.click(within(dialog).getByRole("button", { name: "Show current password" }));
    expect(currentInput).toHaveAttribute("type", "text");
    expect(newInput).toHaveAttribute("type", "password");
    expect(confirmInput).toHaveAttribute("type", "password");
    await user.click(within(dialog).getByRole("button", { name: "Hide current password" }));
    expect(currentInput).toHaveAttribute("type", "password");

    await user.click(within(dialog).getByRole("button", { name: "Show new password" }));
    expect(currentInput).toHaveAttribute("type", "password");
    expect(newInput).toHaveAttribute("type", "text");
    expect(confirmInput).toHaveAttribute("type", "password");
    await user.click(within(dialog).getByRole("button", { name: "Hide new password" }));
    expect(newInput).toHaveAttribute("type", "password");

    await user.click(within(dialog).getByRole("button", { name: "Show confirm new password" }));
    expect(currentInput).toHaveAttribute("type", "password");
    expect(newInput).toHaveAttribute("type", "password");
    expect(confirmInput).toHaveAttribute("type", "text");
    await user.click(within(dialog).getByRole("button", { name: "Hide confirm new password" }));
    expect(confirmInput).toHaveAttribute("type", "password");

    // Policy rejects missing number or whitespace client-side while allowing symbols.
    await user.type(within(dialog).getByLabelText("Current password"), "WrongPass123!");
    await user.type(within(dialog).getByLabelText("New password"), "LettersOnly!");
    await user.type(within(dialog).getByLabelText("Confirm new password"), "LettersOnly!");
    await user.click(within(dialog).getByRole("button", { name: /Update password/i }));

    const policyAlert = await within(dialog).findByRole("alert");
    expect(policyAlert).toHaveTextContent(/8–16 characters/i);
    expect(passwordPayloads).toHaveLength(0);

    // Mismatch blocks submission cleanly as well.
    await user.clear(within(dialog).getByLabelText("New password"));
    await user.type(within(dialog).getByLabelText("New password"), "Q$PW2lF@nCl0ud");
    await user.clear(within(dialog).getByLabelText("Confirm new password"));
    await user.type(within(dialog).getByLabelText("Confirm new password"), "Different123!");
    await user.click(within(dialog).getByRole("button", { name: /Update password/i }));

    expect(
      await within(dialog).findByText(/New password and confirmation do not match/i),
    ).toBeInTheDocument();
    expect(passwordPayloads).toHaveLength(0);

    // Matching valid password (including symbols) submits and surfaces backend 422 error.
    await user.clear(within(dialog).getByLabelText("Confirm new password"));
    await user.type(within(dialog).getByLabelText("Confirm new password"), "Q$PW2lF@nCl0ud");
    await user.click(within(dialog).getByRole("button", { name: /Update password/i }));

    expect(await within(dialog).findByText(/Current password is incorrect/i)).toBeInTheDocument();
    expect(passwordPayloads).toHaveLength(1);

    // Valid current password updates successfully and shows confirmation state.
    await user.clear(within(dialog).getByLabelText("Current password"));
    await user.type(within(dialog).getByLabelText("Current password"), "ViewerPass123!");
    await user.click(within(dialog).getByRole("button", { name: /Update password/i }));

    await waitFor(() => {
      expect(passwordPayloads).toHaveLength(2);
    });
    expect(passwordPayloads[1]).toEqual({
      current_password: "ViewerPass123!",
      new_password: "Q$PW2lF@nCl0ud",
    });
    expect(await within(dialog).findByText("Password updated")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /^Done$/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  }, 30000);

  it("blocks Dashboard routes with ForcePasswordChangeGate when must_change_password is true", async () => {
    const user = userEvent.setup();
    storeToken("forced-jwt", true);

    const requestedPaths: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, "http://127.0.0.1:5173");
      const method = (init?.method ?? "GET").toUpperCase();
      requestedPaths.push(`${method} ${parsed.pathname}`);

      if (parsed.pathname.endsWith("/me") && method === "GET") {
        return mockJson({
          id: "viewer-2",
          email: "reset@acme.com",
          username: "resetuser",
          display_name: "Reset User",
          role: "viewer",
          is_active: true,
          must_change_password: true,
        });
      }
      if (parsed.pathname.endsWith("/me/password") && method === "POST") {
        return mockJson({ status: "password_updated" });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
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
      if (parsed.pathname.endsWith("/analytics/daily")) {
        return mockJson({ stack_by: "developer", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      return mockJson({ items: [] });
    });

    renderAt("/dashboard");

    // Non-dismissible forced password change screen appears without loading analytics first.
    const gate = await screen.findByRole("region", { name: /Password change required/i });
    expect(within(gate).getByText(/Reset User/)).toBeInTheDocument();
    expect(requestedPaths.some((entry) => entry.includes("/analytics/"))).toBe(false);

    await user.type(within(gate).getByLabelText("Temporary / current password"), "TempReset123");
    await user.type(within(gate).getByLabelText("New password"), "FinalPass456");
    await user.type(within(gate).getByLabelText("Confirm new password"), "FinalPass456");
    await user.click(within(gate).getByRole("button", { name: /Set new password & continue/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Dashboard$/i })).toBeInTheDocument();
    });
  });

  it("displays frontend and backend build versions in About Developer Activity", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, "http://127.0.0.1:5173");

      if (parsed.pathname.endsWith("/me")) {
        return mockJson({
          id: "viewer-1",
          email: "viewer@acme.com",
          username: "acmeviewer",
          display_name: "Viewer User",
          role: "viewer",
          is_active: true,
          must_change_password: false,
        });
      }
      if (parsed.pathname.endsWith("/healthz")) {
        return mockJson({
          status: "ok",
          database: "sqlite",
          timezone: "Asia/Kuala_Lumpur",
          version: "0.9.1-593a55a",
        });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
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
      if (parsed.pathname.endsWith("/analytics/daily")) {
        return mockJson({ stack_by: "developer", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      return mockJson({ items: [] });
    });

    renderAt("/dashboard");

    await user.click(await screen.findByRole("button", { name: /Open account menu/i }));
    await user.click(screen.getByRole("button", { name: /^About$/i }));

    const dialog = await screen.findByRole("dialog", { name: /About Developer Activity/i });
    expect(FRONTEND_VERSION).toMatch(/^\d+\.\d+\.\d+(-[0-9a-f]{7})?$/i);
    expect(within(dialog).getByText(FRONTEND_VERSION)).toBeInTheDocument();
    expect(await within(dialog).findByText("0.9.1-593a55a")).toBeInTheDocument();
  });
});
