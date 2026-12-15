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

describe("CommitsPage sortable Commit log", () => {
  it("requests server-side sorting when clicking Commit log column headers", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    const commitRequests: URL[] = [];

    const allCommits = [
      {
        project_id: "proj-1",
        developer_id: "dev-1",
        sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        short_sha: "aaaaaaa",
        title: "Alpha feature",
        committed_at: "2026-12-01T08:00:00Z",
        added: 500,
        removed: 10,
        total_lines: 510,
        branches: ["main"],
        web_url: "https://gitlab.com/acme/core-api/-/commit/aaaaaaa",
      },
      {
        project_id: "proj-2",
        developer_id: "dev-2",
        sha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        short_sha: "bbbbbbb",
        title: "Zeta hotfix",
        committed_at: "2026-12-02T09:00:00Z",
        added: 20,
        removed: 300,
        total_lines: 320,
        branches: ["develop"],
        web_url: "https://gitlab.com/acme/web-ui/-/commit/bbbbbbb",
      },
    ];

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
      if (parsed.pathname.endsWith("/developers")) {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Alice Tan",
              initials: "AT",
              role: "Engineer",
              color: "#4d15c9",
              avatar_color: "#4d15c9",
              is_active: true,
              identities: [],
            },
            {
              id: "dev-2",
              display_name: "Bob Lim",
              initials: "BL",
              role: "Engineer",
              color: "#0e8a6d",
              avatar_color: "#0e8a6d",
              is_active: true,
              identities: [],
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/projects")) {
        return mockJson({
          items: [
            {
              id: "proj-1",
              connection_id: "conn-1",
              gitlab_project_id: 101,
              name: "Core API",
              repository_path: "acme/core-api",
              description: null,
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
              name: "Web UI",
              repository_path: "acme/web-ui",
              description: null,
              web_url: "https://gitlab.com/acme/web-ui",
              default_branch: "main",
              color: "#2f6fed",
              is_active: true,
              created_at: "2026-11-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/commits")) {
        commitRequests.push(parsed);
        const sortBy = parsed.searchParams.get("sort_by") ?? "committed_at";
        const sortDir = parsed.searchParams.get("sort_dir") ?? "desc";
        const factor = sortDir === "asc" ? 1 : -1;
        const sorted = [...allCommits].sort((a, b) => {
          if (sortBy === "added") return (a.added - b.added) * factor;
          if (sortBy === "commit") return a.title.localeCompare(b.title) * factor;
          return a.committed_at.localeCompare(b.committed_at) * factor;
        });
        return mockJson({ items: sorted, page: 1, page_size: 12, total: sorted.length });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 520,
            removed: 310,
            total_lines: 830,
            commits: 2,
            active_projects: 2,
            active_developers: 2,
          },
          developers: [],
          projects: [],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/commits");

    await waitFor(() => {
      expect(screen.getAllByRole("row")).toHaveLength(3);
    });

    const getFirstRowText = () => screen.getAllByRole("row")[1]?.textContent ?? "";

    // Default sort is committed_at desc -> Zeta hotfix (2 Dec) is first.
    expect(getFirstRowText()).toContain("Zeta hotfix");

    // Click Added -> sorts desc (Alpha feature with +500 moves first).
    await user.click(screen.getByRole("button", { name: /^Added$/i }));
    await waitFor(() => {
      expect(getFirstRowText()).toContain("Alpha feature");
    });
    expect(commitRequests.at(-1)?.searchParams.get("sort_by")).toBe("added");
    expect(commitRequests.at(-1)?.searchParams.get("sort_dir")).toBe("desc");

    // Click Added again -> toggles to asc (Zeta hotfix with +20 moves first).
    await user.click(screen.getByRole("button", { name: /^Added$/i }));
    await waitFor(() => {
      expect(getFirstRowText()).toContain("Zeta hotfix");
    });
    expect(commitRequests.at(-1)?.searchParams.get("sort_by")).toBe("added");
    expect(commitRequests.at(-1)?.searchParams.get("sort_dir")).toBe("asc");

    // Click Commit -> defaults to asc (Alpha feature moves first).
    await user.click(screen.getByRole("button", { name: /^Commit$/i }));
    await waitFor(() => {
      expect(getFirstRowText()).toContain("Alpha feature");
    });
    expect(commitRequests.at(-1)?.searchParams.get("sort_by")).toBe("commit");
    expect(commitRequests.at(-1)?.searchParams.get("sort_dir")).toBe("asc");
  });

  it("supports debounced search in Recent commits on ProjectDetailPage", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    const commitRequests: URL[] = [];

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
      if (parsed.pathname.endsWith("/projects")) {
        return mockJson({
          items: [
            {
              id: "proj-1",
              connection_id: "conn-1",
              gitlab_project_id: 101,
              name: "Core API",
              repository_path: "acme/core-api",
              description: null,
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
      if (parsed.pathname.endsWith("/developers")) {
        return mockJson({ items: [] });
      }
      if (parsed.pathname.endsWith("/commits")) {
        commitRequests.push(parsed);
        const q = (parsed.searchParams.get("q") ?? "").toLowerCase();
        const items = [
          {
            project_id: "proj-1",
            developer_id: null,
            sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            short_sha: "aaaaaaa",
            title: "Fix auth token refresh",
            committed_at: "2026-12-01T08:00:00Z",
            added: 20,
            removed: 5,
            total_lines: 25,
            branches: ["main"],
            web_url: "https://gitlab.com/acme/core-api/-/commit/aaaaaaa",
          },
          {
            project_id: "proj-1",
            developer_id: null,
            sha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            short_sha: "bbbbbbb",
            title: "Add metrics endpoint",
            committed_at: "2026-12-02T08:00:00Z",
            added: 80,
            removed: 10,
            total_lines: 90,
            branches: ["develop"],
            web_url: "https://gitlab.com/acme/core-api/-/commit/bbbbbbb",
          },
        ].filter((c) => !q || c.title.toLowerCase().includes(q));
        return mockJson({ items, page: 1, page_size: 12, total: items.length });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 100,
            removed: 15,
            total_lines: 115,
            commits: 2,
            active_projects: 1,
            active_developers: 0,
          },
          developers: [],
          projects: [],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      if (parsed.pathname.endsWith("/analytics/daily")) {
        return mockJson({ stack_by: "developer", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects/proj-1");

    await waitFor(() => {
      expect(screen.getByText("Fix auth token refresh")).toBeInTheDocument();
    });

    await user.type(screen.getByRole("searchbox", { name: /Search commits/i }), "metrics");

    await waitFor(() => {
      expect(commitRequests.some((req) => req.searchParams.get("q") === "metrics")).toBe(true);
    });
    expect(screen.getByText("Add metrics endpoint")).toBeInTheDocument();
    expect(screen.queryByText("Fix auth token refresh")).not.toBeInTheDocument();
  });

  it("shows project name and developer avatar in Sync & Activity recent commits and opens commit details on click", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    const detailSha = "cccccccccccccccccccccccccccccccccccccccc";
    const detailRequests: string[] = [];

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
      if (parsed.pathname.endsWith("/sync/status")) {
        return mockJson({
          items: [
            {
              project_id: "proj-1",
              project_name: "Core API",
              repository_path: "acme/core-api",
              last_success_at: "2026-12-09T07:51:00Z",
              latest_run_status: "succeeded",
              latest_error: null,
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/developers")) {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Alice Tan",
              initials: "AT",
              role: "Engineer",
              color: "#4d15c9",
              avatar_color: null,
              is_active: true,
              identities: [],
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/projects/groups")) {
        return mockJson({ items: [] });
      }
      if (parsed.pathname.endsWith("/projects")) {
        return mockJson({
          items: [
            {
              id: "proj-1",
              connection_id: "conn-1",
              gitlab_project_id: 101,
              name: "Core API",
              repository_path: "acme/core-api",
              description: null,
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
      if (parsed.pathname.endsWith(`/projects/proj-1/commits/${detailSha}`)) {
        detailRequests.push(parsed.pathname);
        return mockJson({
          project_id: "proj-1",
          project_name: "Core API",
          repository_path: "acme/core-api",
          developer_id: "dev-1",
          developer_name: "Alice Tan",
          sha: detailSha,
          short_sha: "ccccccc",
          title: "Fix notification commit modal",
          message: "Fix notification commit modal\n\nOpen detail modal on click.",
          author_name: "Alice Tan",
          author_email: "alice@acme.com",
          authored_at: "2026-12-09T06:50:00Z",
          committed_at: "2026-12-09T06:54:00Z",
          parent_count: 1,
          added: 42,
          removed: 7,
          total_lines: 49,
          branches: ["develop"],
          web_url: `https://gitlab.com/acme/core-api/-/commit/${detailSha}`,
        });
      }
      if (parsed.pathname.endsWith("/commits")) {
        return mockJson({
          items: [
            {
              project_id: "proj-1",
              developer_id: "dev-1",
              sha: detailSha,
              short_sha: "ccccccc",
              title: "Fix notification commit modal",
              committed_at: "2026-12-09T06:54:00Z",
              added: 42,
              removed: 7,
              total_lines: 49,
              branches: ["develop"],
              web_url: `https://gitlab.com/acme/core-api/-/commit/${detailSha}`,
            },
          ],
          page: 1,
          page_size: Number(parsed.searchParams.get("page_size") ?? 5),
          total: 1,
        });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
        return mockJson({
          from: "2026-12-03",
          to: "2026-12-09",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 42,
            removed: 7,
            total_lines: 49,
            commits: 1,
            active_projects: 1,
            active_developers: 1,
          },
          developers: [],
          projects: [],
          data_as_of: "2026-12-09T07:55:00Z",
        });
      }
      if (parsed.pathname.endsWith("/analytics/daily")) {
        return mockJson({ stack_by: "project", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      if (parsed.pathname.endsWith("/analytics/time-distribution")) {
        return mockJson({
          stack_by: "developer",
          timezone: "Asia/Kuala_Lumpur",
          weekdays: [],
          hours: [],
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects");

    const bellButton = await screen.findByRole("button", {
      name: /Open sync status and activity notifications/i,
    });
    await user.click(bellButton);

    const commitButton = await screen.findByRole("button", {
      name: /Fix notification commit modal/i,
    });
    const recentCommitsHeading = screen.getByText(/^Recent commits$/i);
    const syncStatusHeading = screen.getByText(/^Repository sync status$/i);
    expect(
      recentCommitsHeading.compareDocumentPosition(syncStatusHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(commitButton).toHaveTextContent("AT");
    expect(commitButton).toHaveTextContent("Core API");
    expect(commitButton).toHaveTextContent("ccccccc");
    expect(commitButton).not.toHaveTextContent("Alice Tan");
    expect(screen.getByTitle("Alice Tan")).toHaveTextContent("AT");

    await user.click(commitButton);

    await waitFor(() => {
      expect(detailRequests).toEqual([`/api/v1/projects/proj-1/commits/${detailSha}`]);
    });
    const dialog = await screen.findByRole("dialog");
    const projectLink = await within(dialog).findByRole("link", { name: "Core API" });
    expect(projectLink).toHaveAttribute("href", "/projects/proj-1");
    expect(within(dialog).getByText(/\(acme\/core-api\)/)).toBeInTheDocument();
    expect(within(dialog).getByText(detailSha)).toBeInTheDocument();
    expect(within(dialog).getByText(/Open detail modal on click\./i)).toBeInTheDocument();

    await user.click(projectLink);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(await screen.findByRole("heading", { name: "Core API" })).toBeInTheDocument();
  });

  it("loads 5 recent commits initially in Sync & Activity and expands by 5 with View more up to 20", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    const requestedPageSizes: number[] = [];
    const allCommits = Array.from({ length: 25 }, (_, index) => {
      const n = index + 1;
      const sha = n.toString(16).padStart(40, "0");
      return {
        project_id: "proj-1",
        developer_id: "dev-1",
        sha,
        short_sha: sha.slice(0, 7),
        title: `Commit #${n}`,
        committed_at: "2026-12-09T06:54:00Z",
        added: 10,
        removed: 2,
        total_lines: 12,
        branches: ["develop"],
        web_url: `https://gitlab.com/acme/core-api/-/commit/${sha}`,
      };
    });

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
      if (parsed.pathname.endsWith("/sync/status")) {
        return mockJson({ items: [] });
      }
      if (parsed.pathname.endsWith("/developers")) {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Alice Tan",
              initials: "AT",
              role: "Engineer",
              color: "#4d15c9",
              avatar_color: null,
              is_active: true,
              identities: [],
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/projects/groups")) {
        return mockJson({ items: [] });
      }
      if (parsed.pathname.endsWith("/projects")) {
        return mockJson({
          items: [
            {
              id: "proj-1",
              connection_id: "conn-1",
              gitlab_project_id: 101,
              name: "Core API",
              repository_path: "acme/core-api",
              description: null,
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
      if (parsed.pathname.endsWith("/commits")) {
        const size = Number(parsed.searchParams.get("page_size") ?? 12);
        requestedPageSizes.push(size);
        return mockJson({
          items: allCommits.slice(0, size),
          page: 1,
          page_size: size,
          total: allCommits.length,
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/projects");

    const bellButton = await screen.findByRole("button", {
      name: /Open sync status and activity notifications/i,
    });
    await user.click(bellButton);

    expect(await screen.findByText("Commit #5")).toBeInTheDocument();
    expect(screen.queryByText("Commit #6")).not.toBeInTheDocument();

    const viewMore = screen.getByRole("button", { name: /^View more$/i });
    await user.click(viewMore);
    expect(await screen.findByText("Commit #10")).toBeInTheDocument();
    expect(screen.queryByText("Commit #11")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^View more$/i }));
    expect(await screen.findByText("Commit #15")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^View more$/i }));
    expect(await screen.findByText("Commit #20")).toBeInTheDocument();
    expect(screen.queryByText("Commit #21")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^View more$/i })).not.toBeInTheDocument();

    expect(requestedPageSizes).toEqual([5, 10, 15, 20]);
  });

  it("allows admins to map an unmapped commit author directly from CommitDetailModal", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    const detailSha = "dddddddddddddddddddddddddddddddddddddddd";
    let mapped = false;
    const identityRequests: Array<{ path: string; email: string }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, "http://127.0.0.1:5173");
      const method = (init?.method ?? "GET").toUpperCase();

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
      if (parsed.pathname.endsWith("/developers/dev-1/identities") && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}"));
        identityRequests.push({ path: parsed.pathname, email: body.email });
        mapped = true;
        return mockJson(
          {
            id: "id-new",
            developer_id: "dev-1",
            email_normalized: body.email,
            gitlab_user_id: null,
            created_at: "2026-12-09T00:00:00Z",
          },
          201,
        );
      }
      if (parsed.pathname.endsWith("/developers")) {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Alice Tan",
              initials: "AT",
              role: "Engineer",
              color: "#4d15c9",
              avatar_color: null,
              is_active: true,
              identities: [],
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/projects")) {
        return mockJson({
          items: [
            {
              id: "proj-1",
              connection_id: "conn-1",
              gitlab_project_id: 101,
              name: "Core API",
              repository_path: "acme/core-api",
              description: null,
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
      if (parsed.pathname.endsWith(`/projects/proj-1/commits/${detailSha}`)) {
        return mockJson({
          project_id: "proj-1",
          project_name: "Core API",
          repository_path: "acme/core-api",
          developer_id: mapped ? "dev-1" : null,
          developer_name: mapped ? "Alice Tan" : null,
          sha: detailSha,
          short_sha: "ddddddd",
          title: "Unmapped commit fix",
          message: "Unmapped commit fix",
          author_name: "Alice Personal",
          author_email: "alice.personal@acme.com",
          authored_at: "2026-12-09T06:50:00Z",
          committed_at: "2026-12-09T06:54:00Z",
          parent_count: 1,
          added: 10,
          removed: 2,
          total_lines: 12,
          branches: ["main"],
          web_url: `https://gitlab.com/acme/core-api/-/commit/${detailSha}`,
        });
      }
      if (parsed.pathname.endsWith("/commits")) {
        return mockJson({
          items: [
            {
              project_id: "proj-1",
              developer_id: mapped ? "dev-1" : null,
              sha: detailSha,
              short_sha: "ddddddd",
              title: "Unmapped commit fix",
              committed_at: "2026-12-09T06:54:00Z",
              added: 10,
              removed: 2,
              total_lines: 12,
              branches: ["main"],
              web_url: `https://gitlab.com/acme/core-api/-/commit/${detailSha}`,
            },
          ],
          page: 1,
          page_size: 12,
          total: 1,
        });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
        return mockJson({
          from: "2026-12-03",
          to: "2026-12-09",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 10,
            removed: 2,
            total_lines: 12,
            commits: 1,
            active_projects: 1,
            active_developers: 1,
          },
          developers: [],
          projects: [],
          data_as_of: "2026-12-09T07:55:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/commits");

    await user.click(await screen.findByText("Unmapped commit fix"));

    const dialog = await screen.findByRole("dialog");
    await user.click(await within(dialog).findByRole("button", { name: /Map author/i }));
    await user.click(within(dialog).getByRole("button", { name: /^Save$/i }));

    await waitFor(() => {
      expect(identityRequests).toEqual([
        { path: "/api/v1/developers/dev-1/identities", email: "alice.personal@acme.com" },
      ]);
    });
    expect(await within(dialog).findByRole("link", { name: "Alice Tan" })).toBeInTheDocument();
  });

  it("displays counted vs excluded files and raw line totals in CommitDetailModal", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);

    const detailSha = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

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
      if (parsed.pathname.endsWith("/developers")) {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Alice Tan",
              initials: "AT",
              role: "Engineer",
              color: "#4d15c9",
              avatar_color: "#4d15c9",
              is_active: true,
              identities: [],
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/projects")) {
        return mockJson({
          items: [
            {
              id: "proj-1",
              connection_id: "conn-1",
              gitlab_project_id: 101,
              name: "Core API",
              repository_path: "acme/core-api",
              description: null,
              web_url: "https://gitlab.com/acme/core-api",
              default_branch: "main",
              color: "#4d15c9",
              is_active: true,
              created_at: "2026-11-01T00:00:00Z",
              updated_at: "2026-11-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname.endsWith(`/projects/proj-1/commits/${detailSha}`)) {
        return mockJson({
          project_id: "proj-1",
          project_name: "Core API",
          repository_path: "acme/core-api",
          developer_id: "dev-1",
          developer_name: "Alice Tan",
          sha: detailSha,
          short_sha: "eeeeeee",
          title: "Add invoice migration",
          message: "Add invoice migration",
          author_name: "Alice Tan",
          author_email: "alice@acme.com",
          authored_at: "2026-12-09T06:54:00Z",
          committed_at: "2026-12-09T06:54:00Z",
          parent_count: 1,
          added: 15,
          removed: 3,
          total_lines: 18,
          raw_added: 2015,
          raw_removed: 3,
          raw_total_lines: 2018,
          excluded_added: 2000,
          excluded_removed: 0,
          files_indexed: true,
          files: [
            {
              file_path: "src/InvoiceService.cs",
              old_path: null,
              added: 15,
              removed: 3,
              total_lines: 18,
              is_generated: false,
              is_excluded: false,
              too_large: false,
            },
            {
              file_path: "src/Migrations/20261209_Init.cs",
              old_path: null,
              added: 2000,
              removed: 0,
              total_lines: 2000,
              is_generated: false,
              is_excluded: true,
              too_large: false,
            },
          ],
          branches: ["main"],
          web_url: `https://gitlab.com/acme/core-api/-/commit/${detailSha}`,
        });
      }
      if (parsed.pathname.endsWith("/commits")) {
        return mockJson({
          items: [
            {
              project_id: "proj-1",
              developer_id: "dev-1",
              sha: detailSha,
              short_sha: "eeeeeee",
              title: "Add invoice migration",
              committed_at: "2026-12-09T06:54:00Z",
              added: 15,
              removed: 3,
              total_lines: 18,
              excluded_lines: 2000,
              branches: ["main"],
              web_url: `https://gitlab.com/acme/core-api/-/commit/${detailSha}`,
            },
          ],
          page: 1,
          page_size: 12,
          total: 1,
        });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
        return mockJson({
          from: "2026-12-03",
          to: "2026-12-09",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 15,
            removed: 3,
            total_lines: 18,
            commits: 1,
            active_projects: 1,
            active_developers: 1,
          },
          developers: [],
          projects: [],
          data_as_of: "2026-12-09T07:55:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/commits");

    await user.click(await screen.findByText("Add invoice migration"));

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Raw +2,015")).toBeInTheDocument();
    expect(within(dialog).getByText("Excluded 2,000")).toBeInTheDocument();
    expect(within(dialog).getByText("Changed files (2)")).toBeInTheDocument();
    expect(within(dialog).getByText("1 counted")).toBeInTheDocument();
    expect(within(dialog).getByText("1 excluded")).toBeInTheDocument();
    expect(within(dialog).getByText("src/InvoiceService.cs")).toBeInTheDocument();
    expect(within(dialog).getByText("src/Migrations/20261209_Init.cs")).toBeInTheDocument();
  });
});
