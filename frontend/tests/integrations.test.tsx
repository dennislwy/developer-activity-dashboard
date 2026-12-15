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

describe("IntegrationsPage", () => {
  it("allows admin to test a GitLab connection and handles 409 delete errors cleanly", async () => {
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
      if (url.includes("/integrations/providers")) {
        return mockJson({
          items: [
            {
              provider: "gitlab",
              name: "GitLab",
              category: "Source control",
              description: "Sync commit history and diff statistics from GitLab repositories.",
              configured_count: 1,
              connected_count: 1,
              status: "connected",
            },
          ],
        });
      }
      if (url.endsWith("/integrations/gitlab/conn-1/test") && method === "POST") {
        return mockJson({
          connection_id: "conn-1",
          ok: true,
          status: "connected",
          gitlab_version: "17.6.1-ee",
          checked_at: "2026-12-02T10:00:00Z",
          error: null,
        });
      }
      if (url.endsWith("/integrations/gitlab/conn-1") && method === "DELETE") {
        return mockJson(
          {
            error: {
              code: "connection_in_use",
              message: "Connection is referenced by active projects.",
            },
          },
          409,
        );
      }
      if (url.includes("/integrations/gitlab")) {
        return mockJson({
          items: [
            {
              id: "conn-1",
              provider: "gitlab",
              name: "GitLab Cloud",
              base_url: "https://gitlab.com",
              status: "connected",
              is_active: true,
              last_verified_at: "2026-12-02T09:00:00Z",
              last_error: null,
              has_credential: true,
              created_at: "2026-11-01T00:00:00Z",
              updated_at: "2026-12-02T09:00:00Z",
            },
          ],
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/integrations");

    const configureBtn = await screen.findByRole("button", { name: /Configure/i });
    await user.click(configureBtn);

    await waitFor(() => {
      expect(screen.getByText("GitLab Cloud")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^Test$/i }));
    await waitFor(() => {
      expect(screen.getByText(/GitLab Cloud verified \(GitLab 17\.6\.1-ee\)/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Delete GitLab Cloud/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/linked to tracked projects\. Remove those projects first/i),
      ).toBeInTheDocument();
    });
  });

  it("redirects non-admin users away from /integrations to /dashboard", async () => {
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

    renderAt("/integrations");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    });
  });

  it("supports searching and sorting Tracked repositories & sync health columns", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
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
      if (url.endsWith("/integrations/providers")) {
        return mockJson({ items: [] });
      }
      if (url.endsWith("/integrations/gitlab")) {
        return mockJson({ items: [] });
      }
      if (url.includes("/sync/status")) {
        return mockJson({
          items: [
            {
              project_id: "proj-a",
              project_name: "Alpha API",
              repository_path: "acme/alpha-api",
              last_success_at: "2026-12-01T08:00:00Z",
              watermark_at: "2026-12-01T07:55:00Z",
              latest_run_id: "run-a",
              latest_run_status: "succeeded",
              latest_run_finished_at: "2026-12-01T08:00:00Z",
              latest_error: null,
            },
            {
              project_id: "proj-b",
              project_name: "Beta Worker",
              repository_path: "acme/beta-worker",
              last_success_at: "2026-12-05T10:00:00Z",
              watermark_at: "2026-12-05T09:55:00Z",
              latest_run_id: "run-b",
              latest_run_status: "succeeded",
              latest_run_finished_at: "2026-12-05T10:00:00Z",
              latest_error: null,
            },
            {
              project_id: "proj-c",
              project_name: "Gamma Sync",
              repository_path: "acme/gamma-sync",
              last_success_at: null,
              watermark_at: null,
              latest_run_id: "run-c",
              latest_run_status: "failed",
              latest_run_finished_at: "2026-12-04T10:00:00Z",
              latest_error: "GitLab HTTP 429",
            },
          ],
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/integrations");

    await waitFor(() => {
      expect(screen.getAllByRole("row")).toHaveLength(4);
    });

    const getFirstRowText = () => screen.getAllByRole("row")[1]?.textContent ?? "";

    // Default sort is Repository asc -> Alpha API is first.
    expect(getFirstRowText()).toContain("Alpha API");

    // Sort by Status -> Failed (Gamma Sync) moves first.
    await user.click(screen.getByRole("button", { name: /^Status$/i }));
    expect(getFirstRowText()).toContain("Gamma Sync");

    // Sort by Last synced desc -> Beta Worker (5 Dec) moves first.
    await user.click(screen.getByRole("button", { name: /^Last synced$/i }));
    expect(getFirstRowText()).toContain("Beta Worker");

    // Sort by Latest error desc -> Gamma Sync moves first.
    await user.click(screen.getByRole("button", { name: /^Latest error$/i }));
    expect(getFirstRowText()).toContain("Gamma Sync");

    // Search filters down to Beta Worker only.
    await user.type(
      screen.getByRole("searchbox", { name: /Search tracked repositories/i }),
      "beta-worker",
    );
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(getFirstRowText()).toContain("Beta Worker");
  });

  it("supports syncing GitLab group metadata and bulk-tracking a group from Configure GitLab", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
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
      if (url.includes("/integrations/providers")) {
        return mockJson({
          items: [
            {
              provider: "gitlab",
              name: "GitLab",
              category: "Developer Tools",
              description: "Connect GitLab repositories.",
              configured_count: 1,
              connected_count: 1,
              status: "connected",
            },
          ],
        });
      }
      if (url.endsWith("/integrations/gitlab") && method === "GET") {
        return mockJson({
          items: [
            {
              id: "conn-1",
              provider: "gitlab",
              name: "GSF GitLab",
              base_url: "https://gitlab.com",
              status: "connected",
              is_active: true,
              last_verified_at: "2026-12-09T05:00:00Z",
              last_error: null,
              has_credential: true,
              created_at: "2026-11-01T00:00:00Z",
              updated_at: "2026-12-09T05:00:00Z",
            },
          ],
        });
      }
      if (url.includes("/projects") && !url.includes("/integrations/") && method === "GET") {
        return mockJson({
          items: [
            {
              id: "proj-501",
              connection_id: "conn-1",
              gitlab_project_id: 501,
              gitlab_group_id: 21,
              name: "Central.Core",
              repository_path: "gsftech/ecacentral/Central.Core",
              description: null,
              web_url: "https://gitlab.com/gsftech/ecacentral/Central.Core",
              default_branch: "main",
              color: "#0072B2",
              is_active: true,
              archived: false,
              marked_for_deletion: false,
            },
          ],
        });
      }
      if (url.endsWith("/projects/proj-501") && method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (url.includes("/integrations/gitlab/conn-1/sync-metadata") && method === "POST") {
        return mockJson({
          connection_id: "conn-1",
          groups_synced: 43,
          projects_updated: 3,
          projects_moved: 1,
        });
      }
      if (url.includes("/integrations/gitlab/conn-1/groups") && method === "GET") {
        return mockJson({
          items: [
            {
              gitlab_group_id: 20,
              parent_gitlab_group_id: null,
              name: "GSFTech",
              path: "gsftech",
              full_path: "gsftech",
              description: null,
              web_url: "https://gitlab.com/groups/gsftech",
              tracked_project_count: 1,
            },
            {
              gitlab_group_id: 21,
              parent_gitlab_group_id: 20,
              name: "ecaCentral",
              path: "ecacentral",
              full_path: "gsftech/ecacentral",
              description: null,
              web_url: "https://gitlab.com/groups/gsftech/ecacentral",
              tracked_project_count: 1,
            },
            {
              gitlab_group_id: 22,
              parent_gitlab_group_id: 21,
              name: "Research",
              path: "research",
              full_path: "gsftech/ecacentral/research",
              description: null,
              web_url: "https://gitlab.com/groups/gsftech/ecacentral/research",
              tracked_project_count: 0,
            },
          ],
        });
      }
      if (url.includes("/integrations/gitlab/conn-1/projects") && method === "GET") {
        return mockJson({
          items: [
            {
              gitlab_project_id: 501,
              gitlab_group_id: 21,
              name: "Central.Core",
              repository_path: "gsftech/ecacentral/Central.Core",
              description: null,
              web_url: "https://gitlab.com/gsftech/ecacentral/Central.Core",
              default_branch: "main",
              archived: false,
              marked_for_deletion: false,
              already_tracked: true,
            },
            {
              gitlab_project_id: 502,
              gitlab_group_id: 22,
              name: "Research.Lab",
              repository_path: "gsftech/ecacentral/research/Research.Lab",
              description: null,
              web_url: "https://gitlab.com/gsftech/ecacentral/research/Research.Lab",
              default_branch: "main",
              archived: false,
              marked_for_deletion: false,
              already_tracked: false,
            },
            {
              gitlab_project_id: 503,
              gitlab_group_id: 21,
              name: "Central.Archived",
              repository_path: "gsftech/ecacentral/Central.Archived",
              description: null,
              web_url: "https://gitlab.com/gsftech/ecacentral/Central.Archived",
              default_branch: "main",
              archived: true,
              marked_for_deletion: false,
              already_tracked: false,
            },
          ],
        });
      }
      if (url.includes("/integrations/gitlab/conn-1/groups/21/track") && method === "POST") {
        return mockJson({
          gitlab_group_id: 21,
          tracked_count: 1,
          already_tracked_count: 1,
          skipped_count: 0,
          created_project_ids: ["new-proj-1"],
        });
      }
      if (url.includes("/integrations/gitlab/conn-1/groups/22/track") && method === "POST") {
        return mockJson({
          gitlab_group_id: 22,
          tracked_count: 1,
          already_tracked_count: 0,
          skipped_count: 0,
          created_project_ids: ["new-proj-2"],
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/integrations");

    const configureBtn = await screen.findByRole("button", { name: /Configure/i });
    await user.click(configureBtn);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Sync groups/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Sync groups/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Synced 43 group\(s\) for GSF GitLab: 3 project\(s\) updated \(1 moved\)/i),
      ).toBeInTheDocument();
    });

    // Combined single tab replaces the old separate Groups and Repositories tabs.
    await user.click(screen.getByRole("button", { name: /Group & repositories tracking/i }));
    await waitFor(() => {
      expect(screen.getByText("ecaCentral")).toBeInTheDocument();
    });

    // Counts summary sits below the tree rows (2 groups, 2 of 3 repos with archived skipped).
    const groupRowLabel = screen.getByText("ecaCentral");
    const countsSummary = screen.getByText(/Showing/i);
    expect(
      groupRowLabel.compareDocumentPosition(countsSummary) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("1/2 repos")).toBeInTheDocument();
    expect(screen.getByText("1 subgroup")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Track remaining \(1\)/i })).toBeInTheDocument();

    // Remove tracked repositories directly from the tracked group (inline 2-step confirmation).
    await user.click(
      screen.getByRole("button", { name: /Remove tracked repositories from ecaCentral/i }),
    );
    await user.click(screen.getByRole("button", { name: /Confirm remove \(1\)/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Removed 1 tracked repository from gsftech\/ecacentral/i),
      ).toBeInTheDocument();
    });
    expect(
      fetchSpy.mock.calls.some(([input, init]) => {
        const reqUrl =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        return reqUrl.endsWith("/projects/proj-501") && (init?.method ?? "GET") === "DELETE";
      }),
    ).toBe(true);

    // Expanding ecaCentral reveals the nested Research subgroup and Central.Core tracked repo.
    await user.click(screen.getByRole("button", { name: "Expand ecaCentral" }));
    expect(screen.getByText("Research")).toBeInTheDocument();
    expect(screen.getByText("Central.Core")).toBeInTheDocument();
    expect(screen.queryByText("Central.Archived")).not.toBeInTheDocument();

    // Hiding tracked hides Central.Core while keeping untracked Research visible.
    const hideTrackedCheckbox = screen.getByRole("checkbox", {
      name: /Hide tracked groups & repos/i,
    });
    await user.click(hideTrackedCheckbox);
    expect(screen.queryByText("Central.Core")).not.toBeInTheDocument();
    expect(screen.getByText("Research")).toBeInTheDocument();

    // Toggling bulk-tracking options updates live scope and POST payload flags.
    const includeSubgroupsCheckbox = screen.getByRole("checkbox", {
      name: /Include nested subgroups/i,
    });
    const skipInactiveCheckbox = screen.getByRole("checkbox", {
      name: /Skip archived & deletion-scheduled repositories/i,
    });
    await user.click(includeSubgroupsCheckbox);
    await user.click(skipInactiveCheckbox);
    expect(screen.getByText("Central.Archived")).toBeInTheDocument();

    // Track the untracked Research subgroup with both checkboxes unchecked.
    await user.click(screen.getByRole("button", { name: /Track group/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Tracked 1 new repository from gsftech\/ecacentral\/research/i),
      ).toBeInTheDocument();
    });

    const trackCall = fetchSpy.mock.calls.find(([input, init]) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      return url.includes("/groups/22/track") && (init?.method ?? "GET") === "POST";
    });
    expect(trackCall).toBeDefined();
    expect(JSON.parse(String(trackCall?.[1]?.body))).toEqual({
      include_subgroups: false,
      exclude_archived: false,
      exclude_marked_for_deletion: false,
    });
  });
});
