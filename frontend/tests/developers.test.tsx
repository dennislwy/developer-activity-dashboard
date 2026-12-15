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

  it("renders Daily, Weekday, and Hour code activity charts and paged Project distribution on DeveloperDetailPage", async () => {
    const user = userEvent.setup();
    storeToken("viewer-jwt", true);
    const requestedUrls: string[] = [];
    const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const devProjects = Array.from({ length: 6 }, (_, idx) => {
      const n = idx + 1;
      return {
        id: `proj-${n}`,
        connection_id: "conn-1",
        gitlab_project_id: 100 + n,
        name: n === 1 ? "Core API" : `Service 0${n}`,
        repository_path: n === 1 ? "acme/core-api" : `acme/service-0${n}`,
        description: "Tracked service",
        web_url: `https://gitlab.com/acme/service-0${n}`,
        default_branch: "main",
        color: "#0e8a6d",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      };
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      requestedUrls.push(url);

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
              identities: [
                { id: "id-1", email_normalized: "zara@acme.com", gitlab_username: "zara" },
              ],
            },
          ],
        });
      }
      if (url.includes("/projects")) {
        return mockJson({ items: devProjects });
      }
      if (url.includes("/analytics/summary")) {
        const projectStats = devProjects.map((p, idx) => {
          const added = (6 - idx) * 100;
          return {
            project_id: p.id,
            added,
            removed: 20,
            total_lines: added + 20,
            commits: 2,
            active_developers: 1,
            last_activity_at: "2026-12-01T08:00:00Z",
          };
        });
        const totalLines = projectStats.reduce((sum, item) => sum + item.total_lines, 0);
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: totalLines - 120,
            removed: 120,
            total_lines: totalLines,
            commits: 12,
            active_projects: 6,
            active_developers: 1,
          },
          developers: [],
          projects: projectStats,
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      if (url.includes("/analytics/daily")) {
        return mockJson({
          stack_by: "project",
          timezone: "Asia/Kuala_Lumpur",
          days: [
            {
              date: "2026-11-26",
              weekday: "Thu",
              total_lines: 350,
              series: [
                { id: "proj-1", added: 300, removed: 50, total_lines: 350, commits: 3 },
              ],
            },
          ],
        });
      }
      if (url.includes("/analytics/time-distribution")) {
        return mockJson({
          stack_by: "project",
          timezone: "Asia/Kuala_Lumpur",
          weekdays: weekdayLabels.map((weekday, idx) => ({
            weekday_index: idx,
            weekday,
            total_lines: idx === 3 ? 350 : 0,
            commits: idx === 3 ? 3 : 0,
            series:
              idx === 3
                ? [{ id: "proj-1", added: 300, removed: 50, total_lines: 350, commits: 3 }]
                : [{ id: "proj-1", added: 0, removed: 0, total_lines: 0, commits: 0 }],
          })),
          hours: Array.from({ length: 24 }, (_, hour) => ({
            hour,
            label: `${String(hour).padStart(2, "0")}:00`,
            total_lines: hour === 14 ? 350 : 0,
            commits: hour === 14 ? 3 : 0,
            series:
              hour === 14
                ? [{ id: "proj-1", added: 300, removed: 50, total_lines: 350, commits: 3 }]
                : [{ id: "proj-1", added: 0, removed: 0, total_lines: 0, commits: 0 }],
          })),
        });
      }
      if (url.includes("/commits")) {
        return mockJson({ items: [], page: 1, page_size: 12, total: 0 });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers/dev-1");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Activity matrix" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Daily)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Project distribution" })).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Code activity (Weekly)" }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Weekday)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Hour)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Recent commits" })).toBeInTheDocument();
      expect(screen.getByText("Asia/Kuala_Lumpur")).toBeInTheDocument();
    });

    // Activity matrix sits directly after the FilterBar and before the KPI cards.
    const filterDateButton = screen.getByRole("button", { name: "Select date range" });
    const activityMatrixHeading = screen.getByRole("heading", { name: "Activity matrix" });
    const kpiLabel = screen.getByText(/Total lines changed/i);
    expect(
      filterDateButton.compareDocumentPosition(activityMatrixHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      activityMatrixHeading.compareDocumentPosition(kpiLabel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Project distribution places the count badge top-right with a full-width search bar below, paged at 4 repos.
    const repoCountBadge = screen.getByText("6 repos");
    const projectSearch = screen.getByRole("searchbox", { name: /Search project distribution/i });
    expect(
      repoCountBadge.compareDocumentPosition(projectSearch) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(projectSearch.parentElement).toHaveClass("w-full");
    expect(screen.getByText("Showing 1–4 of 6")).toBeInTheDocument();
    expect(screen.getByText("acme/core-api")).toBeInTheDocument();
    expect(screen.queryByText("acme/service-05")).not.toBeInTheDocument();
    expect(screen.queryByText("acme/service-06")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Next/i }));
    expect(screen.getByText("Showing 5–6 of 6")).toBeInTheDocument();
    expect(screen.getByText("acme/service-05")).toBeInTheDocument();
    expect(screen.getByText("acme/service-06")).toBeInTheDocument();

    await user.type(projectSearch, "service-06");
    expect(screen.getByText("1 repo")).toBeInTheDocument();
    expect(screen.getByText("acme/service-06")).toBeInTheDocument();

    // Selecting "Last 14 days" (>= 14 days) shows Code activity (Weekly) before Code activity (Weekday).
    await user.click(screen.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last 14 days" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Weekly)" })).toBeInTheDocument();
    });
    const devWeeklyHeading = screen.getByRole("heading", { name: "Code activity (Weekly)" });
    const devWeekdayHeading = screen.getByRole("heading", { name: "Code activity (Weekday)" });
    expect(
      devWeeklyHeading.compareDocumentPosition(devWeekdayHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Selecting "Last year" (> 2 months) switches developer Code activity (Daily) to Monthly and keeps Weekly.
    await user.click(screen.getByRole("button", { name: "Select date range" }));
    await user.click(screen.getByRole("button", { name: "Last year" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Code activity (Monthly)" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Code activity (Weekly)" })).toBeInTheDocument();
    });

    // Clicking a day cell inside the activity matrix filters the page date range to that single day.
    const matrixSection = screen.getByRole("region", { name: "Activity matrix" });
    const dayCell = matrixSection.querySelector<HTMLButtonElement>("button[data-date]");
    expect(dayCell).not.toBeNull();
    const clickedDate = dayCell!.getAttribute("data-date")!;
    await user.click(dayCell!);
    await waitFor(() => {
      expect(
        requestedUrls.some(
          (u) =>
            u.includes("/analytics/summary") &&
            u.includes(`from=${clickedDate}`) &&
            u.includes(`to=${clickedDate}`),
        ),
      ).toBe(true);
    });
    expect(
      requestedUrls.some(
        (u) =>
          u.includes("/analytics/daily") &&
          u.includes("stack_by=developer") &&
          u.includes("developer_ids=dev-1"),
      ),
    ).toBe(true);

    expect(
      requestedUrls.some(
        (u) =>
          u.includes("/analytics/time-distribution") &&
          u.includes("stack_by=project") &&
          u.includes("developer_ids=dev-1"),
      ),
    ).toBe(true);
  }, 30000);

  it("allows admins to triage unmapped authors and create a new developer", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    let developers = [
      {
        id: "dev-1",
        display_name: "Zara Lim",
        initials: "ZL",
        role: "Backend Engineer",
        color: "#4d15c9",
        avatar_color: null,
        is_active: true,
        identities: [
          {
            id: "id-1",
            developer_id: "dev-1",
            email_normalized: "zara@acme.com",
            gitlab_user_id: null,
            created_at: "2026-11-01T00:00:00Z",
          },
        ],
      },
    ];
    let unmappedAuthors = [
      {
        author_email: "mystery@acme.com",
        author_name: "Mystery Dev",
        commit_count: 5,
        last_committed_at: "2026-12-01T08:00:00Z",
      },
    ];
    const mutations: Array<{ method: string; path: string; body?: unknown }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, "http://127.0.0.1:5173");
      const method = (init?.method ?? "GET").toUpperCase();
      const body =
        typeof init?.body === "string" && init.body.length > 0 ? JSON.parse(init.body) : undefined;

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
      if (parsed.pathname.endsWith("/developers/unmapped-authors")) {
        return mockJson({ items: unmappedAuthors });
      }
      if (parsed.pathname.endsWith("/developers") && method === "GET") {
        return mockJson({ items: developers });
      }
      if (parsed.pathname.endsWith("/developers") && method === "POST") {
        mutations.push({ method, path: parsed.pathname, body });
        const created = {
          id: "dev-2",
          display_name: body.display_name,
          initials: "CN",
          role: body.role ?? "Software Developer",
          color: body.color,
          avatar_color: null,
          is_active: true,
          identities: (body.emails ?? []).map((email: string, idx: number) => ({
            id: `id-new-${idx}`,
            developer_id: "dev-2",
            email_normalized: email,
            gitlab_user_id: null,
            created_at: "2026-12-09T00:00:00Z",
          })),
        };
        developers = [...developers, created];
        return mockJson(created, 201);
      }
      if (parsed.pathname.endsWith("/developers/dev-1/identities") && method === "POST") {
        mutations.push({ method, path: parsed.pathname, body });
        const identity = {
          id: "id-mapped-1",
          developer_id: "dev-1",
          email_normalized: body.email,
          gitlab_user_id: body.gitlab_user_id ?? null,
          created_at: "2026-12-09T00:00:00Z",
        };
        developers = developers.map((dev) =>
          dev.id === "dev-1" ? { ...dev, identities: [...dev.identities, identity] } : dev,
        );
        unmappedAuthors = unmappedAuthors.filter((a) => a.author_email !== body.email);
        return mockJson(identity, 201);
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 100,
            removed: 20,
            total_lines: 120,
            commits: 2,
            active_projects: 1,
            active_developers: developers.length,
          },
          developers: developers.map((dev) => ({
            developer_id: dev.id,
            added: 50,
            removed: 10,
            total_lines: 60,
            commits: 1,
            active_projects: 1,
            contribution_percent: 100 / developers.length,
          })),
          projects: [],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers");

    // Unmapped Git authors starts collapsed by default until expanded.
    const unmappedToggle = await screen.findByRole("button", { name: /Unmapped Git authors/i });
    expect(unmappedToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("mystery@acme.com")).not.toBeInTheDocument();

    await user.click(unmappedToggle);
    expect(unmappedToggle).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("mystery@acme.com")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Map$/i }));

    await waitFor(() => {
      expect(screen.queryByText("mystery@acme.com")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Add developer/i }));
    const createDialog = await screen.findByRole("dialog");
    await user.type(within(createDialog).getByLabelText(/Display name/i), "Charlie Ng");
    await user.type(within(createDialog).getByLabelText(/Git author emails/i), "charlie@acme.com");
    await user.click(within(createDialog).getByRole("button", { name: /Create developer/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(await screen.findAllByText("Charlie Ng")).not.toHaveLength(0);
    expect(
      mutations.some((m) => m.method === "POST" && m.path.endsWith("/developers/dev-1/identities")),
    ).toBe(true);
    expect(
      mutations.some((m) => m.method === "POST" && m.path.endsWith("/developers")),
    ).toBe(true);
  });

  it("allows admins to edit developers, manage email identities, and force-delete after 409", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    let developers = [
      {
        id: "dev-1",
        display_name: "Zara Lim",
        initials: "ZL",
        role: "Backend Engineer",
        color: "#4d15c9",
        avatar_color: null,
        is_active: true,
        identities: [
          {
            id: "id-1",
            developer_id: "dev-1",
            email_normalized: "zara@acme.com",
            gitlab_user_id: null,
            created_at: "2026-11-01T00:00:00Z",
          },
        ],
      },
    ];
    const mutations: Array<{ method: string; path: string; search: string; body?: unknown }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, "http://127.0.0.1:5173");
      const method = (init?.method ?? "GET").toUpperCase();
      const body =
        typeof init?.body === "string" && init.body.length > 0 ? JSON.parse(init.body) : undefined;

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
      if (parsed.pathname.endsWith("/developers") && method === "GET") {
        return mockJson({ items: developers });
      }
      if (parsed.pathname.endsWith("/developers/dev-1/identities") && method === "POST") {
        mutations.push({ method, path: parsed.pathname, search: parsed.search, body });
        const identity = {
          id: "id-2",
          developer_id: "dev-1",
          email_normalized: body.email,
          gitlab_user_id: body.gitlab_user_id ?? null,
          created_at: "2026-12-09T00:00:00Z",
        };
        developers = developers.map((dev) =>
          dev.id === "dev-1" ? { ...dev, identities: [...dev.identities, identity] } : dev,
        );
        return mockJson(identity, 201);
      }
      if (parsed.pathname.endsWith("/developers/dev-1/identities/id-1") && method === "DELETE") {
        mutations.push({ method, path: parsed.pathname, search: parsed.search });
        developers = developers.map((dev) =>
          dev.id === "dev-1"
            ? { ...dev, identities: dev.identities.filter((id) => id.id !== "id-1") }
            : dev,
        );
        return new Response(null, { status: 204 });
      }
      if (parsed.pathname.endsWith("/developers/dev-1") && method === "PATCH") {
        mutations.push({ method, path: parsed.pathname, search: parsed.search, body });
        developers = developers.map((dev) =>
          dev.id === "dev-1" ? { ...dev, ...body } : dev,
        );
        return mockJson(developers.find((d) => d.id === "dev-1"));
      }
      if (parsed.pathname.endsWith("/developers/dev-1") && method === "DELETE") {
        mutations.push({ method, path: parsed.pathname, search: parsed.search });
        if (parsed.searchParams.get("force") !== "true") {
          return mockJson(
            {
              error: {
                code: "conflict",
                message: "Developer still has 5 attributed commits. Pass force=true to unlink.",
                details: {},
              },
            },
            409,
          );
        }
        developers = developers.filter((dev) => dev.id !== "dev-1");
        return new Response(null, { status: 204 });
      }
      if (parsed.pathname.endsWith("/analytics/summary")) {
        return mockJson({
          from: "2026-11-26",
          to: "2026-12-02",
          timezone: "Asia/Kuala_Lumpur",
          totals: {
            added: 100,
            removed: 20,
            total_lines: 120,
            commits: 2,
            active_projects: 1,
            active_developers: developers.length,
          },
          developers: [
            {
              developer_id: "dev-1",
              added: 100,
              removed: 20,
              total_lines: 120,
              commits: 2,
              active_projects: 1,
              contribution_percent: 100,
            },
          ],
          projects: [],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers");

    await user.click(await screen.findByRole("button", { name: "Edit Zara Lim" }));
    const editDialog = await screen.findByRole("dialog");
    await user.type(within(editDialog).getByLabelText(/New Git author email/i), "zara.alt@acme.com");
    await user.click(within(editDialog).getByRole("button", { name: /Add email/i }));
    expect(await within(editDialog).findByText("zara.alt@acme.com")).toBeInTheDocument();

    await user.click(
      within(editDialog).getByRole("button", { name: "Remove identity zara@acme.com" }),
    );
    await waitFor(() => {
      expect(within(editDialog).queryByText("zara@acme.com")).not.toBeInTheDocument();
    });

    const roleInput = within(editDialog).getByLabelText(/^Role$/i);
    await user.clear(roleInput);
    await user.type(roleInput, "Staff Engineer");
    await user.click(within(editDialog).getByRole("button", { name: /Save changes/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Delete Zara Lim" }));
    const deleteDialog = await screen.findByRole("dialog");
    await user.click(within(deleteDialog).getByRole("button", { name: /^Delete developer$/i }));

    expect(
      await within(deleteDialog).findByText(/Commits are still attributed to this developer/i),
    ).toBeInTheDocument();
    await user.click(
      within(deleteDialog).getByRole("button", { name: /Unlink commits & force delete/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(
      mutations.some(
        (m) =>
          m.method === "DELETE" &&
          m.path.endsWith("/developers/dev-1") &&
          m.search === "?force=true",
      ),
    ).toBe(true);
    expect(
      mutations.some((m) => m.method === "PATCH" && m.path.endsWith("/developers/dev-1")),
    ).toBe(true);
  });

  it("keeps DevelopersPage read-only for viewer accounts", async () => {
    storeToken("viewer-jwt", true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/me")) {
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
              role: "Engineer",
              color: "#4d15c9",
              avatar_color: null,
              is_active: true,
              identities: [],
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
            active_projects: 0,
            active_developers: 1,
          },
          developers: [
            {
              developer_id: "dev-1",
              added: 40,
              removed: 10,
              total_lines: 50,
              commits: 1,
              active_projects: 1,
              contribution_percent: 100,
            },
          ],
          projects: [],
          data_as_of: null,
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers");

    await waitFor(() => {
      expect(screen.getAllByText("Zara Lim").length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole("button", { name: /Add developer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Zara Lim" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Unmapped Git authors/i)).not.toBeInTheDocument();
  });

  it("allows admins to upload and remove a developer avatar image and enforces the 200 KB limit", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    let avatarUrl: string | null = null;
    const avatarRequests: Array<{ method: string; path: string }> = [];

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
      if (parsed.pathname.endsWith("/developers/dev-1/avatar/gitlab") && method === "POST") {
        avatarRequests.push({ method, path: parsed.pathname });
        avatarUrl = "/api/v1/developers/dev-1/avatar?v=99999";
        return mockJson({
          id: "dev-1",
          display_name: "Zara Lim",
          initials: "ZL",
          role: "Backend Engineer",
          color: "#4d15c9",
          avatar_color: null,
          avatar_url: avatarUrl,
          is_active: true,
          identities: [
            {
              id: "id-1",
              developer_id: "dev-1",
              email_normalized: "zara@acme.com",
              gitlab_user_id: null,
              created_at: "2026-11-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/developers/dev-1/avatar") && method === "PUT") {
        avatarRequests.push({ method, path: parsed.pathname });
        avatarUrl = "/api/v1/developers/dev-1/avatar?v=12345";
        return mockJson({
          id: "dev-1",
          display_name: "Zara Lim",
          initials: "ZL",
          role: "Backend Engineer",
          color: "#4d15c9",
          avatar_color: null,
          avatar_url: avatarUrl,
          is_active: true,
          identities: [
            {
              id: "id-1",
              developer_id: "dev-1",
              email_normalized: "zara@acme.com",
              gitlab_user_id: null,
              created_at: "2026-11-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/developers/dev-1/avatar") && method === "DELETE") {
        avatarRequests.push({ method, path: parsed.pathname });
        avatarUrl = null;
        return mockJson({
          id: "dev-1",
          display_name: "Zara Lim",
          initials: "ZL",
          role: "Backend Engineer",
          color: "#4d15c9",
          avatar_color: null,
          avatar_url: null,
          is_active: true,
          identities: [
            {
              id: "id-1",
              developer_id: "dev-1",
              email_normalized: "zara@acme.com",
              gitlab_user_id: null,
              created_at: "2026-11-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname.endsWith("/developers") && method === "GET") {
        return mockJson({
          items: [
            {
              id: "dev-1",
              display_name: "Zara Lim",
              initials: "ZL",
              role: "Backend Engineer",
              color: "#4d15c9",
              avatar_color: null,
              avatar_url: avatarUrl,
              is_active: true,
              identities: [
                {
                  id: "id-1",
                  developer_id: "dev-1",
                  email_normalized: "zara@acme.com",
                  gitlab_user_id: null,
                  created_at: "2026-11-01T00:00:00Z",
                },
              ],
            },
          ],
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
            active_developers: 1,
          },
          developers: [
            {
              developer_id: "dev-1",
              added: 50,
              removed: 10,
              total_lines: 60,
              commits: 1,
              active_projects: 1,
              contribution_percent: 100,
            },
          ],
          projects: [],
          data_as_of: null,
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers");

    await user.click(await screen.findByRole("button", { name: "Edit Zara Lim" }));
    const dialog = await screen.findByRole("dialog");

    const fileInput = within(dialog).getByLabelText(/Upload avatar image/i);

    // Oversized (> 200 KB) image is rejected client-side without calling the backend.
    const oversizedFile = new File([new Uint8Array(200 * 1024 + 1)], "huge.png", {
      type: "image/png",
    });
    await user.upload(fileInput, oversizedFile);
    expect(
      await within(dialog).findByText(/Maximum file size allowed is 200 KB/i),
    ).toBeInTheDocument();
    expect(avatarRequests).toHaveLength(0);

    // Valid PNG uploads via PUT and renders an <img> avatar.
    const validFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "avatar.png", {
      type: "image/png",
    });
    await user.upload(fileInput, validFile);

    await waitFor(() => {
      expect(avatarRequests).toEqual([{ method: "PUT", path: "/api/v1/developers/dev-1/avatar" }]);
    });
    expect(await within(dialog).findByText(/Avatar image updated/i)).toBeInTheDocument();
    const img = await within(dialog).findByAltText("Zara Lim");
    expect(img).toHaveAttribute("src", "/api/v1/developers/dev-1/avatar?v=12345");

    // Removing the avatar calls DELETE and reverts to initials.
    await user.click(within(dialog).getByRole("button", { name: /Remove image/i }));

    await waitFor(() => {
      expect(avatarRequests).toEqual([
        { method: "PUT", path: "/api/v1/developers/dev-1/avatar" },
        { method: "DELETE", path: "/api/v1/developers/dev-1/avatar" },
      ]);
    });
    expect(await within(dialog).findByText(/Avatar image removed/i)).toBeInTheDocument();
    expect(within(dialog).queryByAltText("Zara Lim")).not.toBeInTheDocument();
    expect(within(dialog).getByText("ZL")).toBeInTheDocument();

    // Importing avatar from GitLab calls POST /avatar/gitlab and renders the imported image.
    await user.click(within(dialog).getByRole("button", { name: /Use GitLab avatar/i }));

    await waitFor(() => {
      expect(avatarRequests).toEqual([
        { method: "PUT", path: "/api/v1/developers/dev-1/avatar" },
        { method: "DELETE", path: "/api/v1/developers/dev-1/avatar" },
        { method: "POST", path: "/api/v1/developers/dev-1/avatar/gitlab" },
      ]);
    });
    expect(await within(dialog).findByText(/Avatar imported from GitLab/i)).toBeInTheDocument();
    const gitlabImg = await within(dialog).findByAltText("Zara Lim");
    expect(gitlabImg).toHaveAttribute("src", "/api/v1/developers/dev-1/avatar?v=99999");
  });

  it("hides developers with 0 commits from cards and Developer comparison while keeping active contributors visible", async () => {
    storeToken("viewer-jwt", true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/me")) {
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
              display_name: "Active Dev",
              initials: "AD",
              role: "Engineer",
              color: "#4d15c9",
              avatar_color: null,
              is_active: true,
              identities: [],
            },
            {
              id: "dev-2",
              display_name: "Quiet Dev",
              initials: "QD",
              role: "Engineer",
              color: "#0e8a6d",
              avatar_color: null,
              is_active: true,
              identities: [],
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
            added: 80,
            removed: 20,
            total_lines: 100,
            commits: 3,
            active_projects: 1,
            active_developers: 1,
          },
          developers: [
            {
              developer_id: "dev-1",
              added: 80,
              removed: 20,
              total_lines: 100,
              commits: 3,
              active_projects: 1,
              contribution_percent: 100,
            },
            {
              developer_id: "dev-2",
              added: 0,
              removed: 0,
              total_lines: 0,
              commits: 0,
              active_projects: 0,
              contribution_percent: 0,
            },
          ],
          projects: [],
          data_as_of: "2026-12-02T09:00:00Z",
        });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers");

    const cardsSection = await screen.findByRole("region", { name: "Developer summary cards" });
    await waitFor(() => {
      expect(within(cardsSection).getByText("Active Dev")).toBeInTheDocument();
    });
    expect(within(cardsSection).queryByText("Quiet Dev")).not.toBeInTheDocument();

    const comparisonTable = screen.getByRole("table");
    expect(within(comparisonTable).getByText("Active Dev")).toBeInTheDocument();
    expect(within(comparisonTable).queryByText("Quiet Dev")).not.toBeInTheDocument();
  });

  it("allows admins to delete a developer from Edit developer & identities with 409 force-delete escalation", async () => {
    const user = userEvent.setup();
    storeToken("admin-jwt", true);

    let developers = [
      {
        id: "dev-1",
        display_name: "Zara Lim",
        initials: "ZL",
        role: "Senior Engineer",
        color: "#4d15c9",
        avatar_color: null,
        avatar_url: null,
        is_active: true,
        identities: [
          {
            id: "id-1",
            developer_id: "dev-1",
            email_normalized: "zara@acme.com",
            gitlab_user_id: null,
            created_at: "2026-11-01T00:00:00Z",
          },
        ],
      },
    ];
    const deleteCalls: string[] = [];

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
      if (parsed.pathname.endsWith("/developers/dev-1") && method === "DELETE") {
        const force = parsed.searchParams.get("force") === "true";
        deleteCalls.push(force ? "force" : "normal");
        if (!force) {
          return mockJson(
            {
              error: {
                code: "developer_has_commits",
                message: "Developer has 12 linked commit(s); pass force=true to unlink commits and delete",
              },
            },
            409,
          );
        }
        developers = [];
        return new Response(null, { status: 204 });
      }
      if (parsed.pathname.endsWith("/developers") && method === "GET") {
        return mockJson({ items: developers });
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
            active_developers: developers.length,
          },
          developers: [],
          projects: [],
          data_as_of: null,
        });
      }
      if (parsed.pathname.endsWith("/analytics/daily")) {
        return mockJson({ stack_by: "project", timezone: "Asia/Kuala_Lumpur", days: [] });
      }
      if (parsed.pathname.endsWith("/analytics/time-distribution")) {
        return mockJson({
          stack_by: "project",
          timezone: "Asia/Kuala_Lumpur",
          weekdays: [],
          hours: [],
        });
      }
      if (parsed.pathname.endsWith("/commits")) {
        return mockJson({ items: [], page: 1, page_size: 12, total: 0 });
      }
      return mockJson({ items: [] });
    });

    renderAt("/developers/dev-1");

    await user.click(await screen.findByRole("button", { name: /Edit developer/i }));
    const dialog = await screen.findByRole("dialog");

    // Clicking Delete developer reveals inline confirmation without calling DELETE immediately.
    await user.click(within(dialog).getByRole("button", { name: /Delete developer/i }));
    expect(within(dialog).getByText("Delete Zara Lim?")).toBeInTheDocument();
    expect(deleteCalls).toHaveLength(0);

    // Backing out hides the confirmation panel safely.
    await user.click(within(dialog).getByRole("button", { name: /Keep developer/i }));
    expect(within(dialog).queryByText("Delete Zara Lim?")).not.toBeInTheDocument();

    // Confirming triggers normal DELETE, receives 409, and offers force-delete escalation.
    await user.click(within(dialog).getByRole("button", { name: /Delete developer/i }));
    await user.click(within(dialog).getByRole("button", { name: /Confirm delete/i }));

    await waitFor(() => {
      expect(deleteCalls).toEqual(["normal"]);
    });
    expect(
      await within(dialog).findByText(/Commits are still attributed to this developer/i),
    ).toBeInTheDocument();

    // Force-deleting calls DELETE?force=true, closes the dialog, and navigates to /developers.
    await user.click(
      within(dialog).getByRole("button", { name: /Unlink commits & force delete/i }),
    );

    await waitFor(() => {
      expect(deleteCalls).toEqual(["normal", "force"]);
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: /^Developers$/i })).toBeInTheDocument();
    });
  });
});
