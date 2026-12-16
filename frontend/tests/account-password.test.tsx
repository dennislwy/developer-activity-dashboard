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

describe("AccountMenu self-service password change", () => {
  it("allows any signed-in user to validate and update their password from the account menu", async () => {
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

    await user.click(await screen.findByRole("button", { name: /Open account menu/i }));
    await user.click(screen.getByRole("button", { name: /Change password/i }));

    const dialog = await screen.findByRole("dialog");

    // Client-side mismatch blocks submission without hitting the backend.
    await user.type(within(dialog).getByLabelText("Current password"), "WrongPass123!");
    await user.type(within(dialog).getByLabelText("New password"), "NewSecretPass123!");
    await user.type(within(dialog).getByLabelText("Confirm new password"), "DifferentPass123!");
    await user.click(within(dialog).getByRole("button", { name: /Update password/i }));

    expect(
      await within(dialog).findByText(/New password and confirmation do not match/i),
    ).toBeInTheDocument();
    expect(passwordPayloads).toHaveLength(0);

    // Matching confirm password submits and displays backend 422 error without logging out.
    await user.clear(within(dialog).getByLabelText("Confirm new password"));
    await user.type(within(dialog).getByLabelText("Confirm new password"), "NewSecretPass123!");
    await user.click(within(dialog).getByRole("button", { name: /Update password/i }));

    expect(await within(dialog).findByText(/Current password is incorrect/i)).toBeInTheDocument();
    expect(passwordPayloads).toHaveLength(1);

    // Correct current password updates successfully and shows confirmation state.
    await user.clear(within(dialog).getByLabelText("Current password"));
    await user.type(within(dialog).getByLabelText("Current password"), "ViewerPass123!");
    await user.click(within(dialog).getByRole("button", { name: /Update password/i }));

    await waitFor(() => {
      expect(passwordPayloads).toHaveLength(2);
    });
    expect(passwordPayloads[1]).toEqual({
      current_password: "ViewerPass123!",
      new_password: "NewSecretPass123!",
    });
    expect(await within(dialog).findByText("Password updated")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /^Done$/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
