import { lazy, type ComponentType, type LazyExoticComponent } from "react";

interface LazyPageEntry {
  Component: LazyExoticComponent<ComponentType>;
  preload: () => Promise<{ default: ComponentType }>;
}

function createLazyPage(
  loader: () => Promise<{ default: ComponentType }>,
): LazyPageEntry {
  let cached: Promise<{ default: ComponentType }> | null = null;
  const preload = () => {
    cached ??= loader().catch((err: unknown) => {
      cached = null;
      throw err;
    });
    return cached;
  };
  return {
    Component: lazy(preload),
    preload,
  };
}

export const loginPage = createLazyPage(() =>
  import("@/pages/LoginPage").then((m) => ({ default: m.LoginPage })),
);
export const dashboardPage = createLazyPage(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
export const projectsPage = createLazyPage(() =>
  import("@/pages/ProjectsPage").then((m) => ({ default: m.ProjectsPage })),
);
export const projectGroupDetailPage = createLazyPage(() =>
  import("@/pages/ProjectGroupDetailPage").then((m) => ({ default: m.ProjectGroupDetailPage })),
);
export const projectDetailPage = createLazyPage(() =>
  import("@/pages/ProjectDetailPage").then((m) => ({ default: m.ProjectDetailPage })),
);
export const developersPage = createLazyPage(() =>
  import("@/pages/DevelopersPage").then((m) => ({ default: m.DevelopersPage })),
);
export const developerDetailPage = createLazyPage(() =>
  import("@/pages/DeveloperDetailPage").then((m) => ({ default: m.DeveloperDetailPage })),
);
export const commitsPage = createLazyPage(() =>
  import("@/pages/CommitsPage").then((m) => ({ default: m.CommitsPage })),
);
export const integrationsPage = createLazyPage(() =>
  import("@/pages/IntegrationsPage").then((m) => ({ default: m.IntegrationsPage })),
);
export const syncPage = createLazyPage(() =>
  import("@/pages/SyncPage").then((m) => ({ default: m.SyncPage })),
);
export const usersPage = createLazyPage(() =>
  import("@/pages/UsersPage").then((m) => ({ default: m.UsersPage })),
);
export const systemLogsPage = createLazyPage(() =>
  import("@/pages/SystemLogsPage").then((m) => ({ default: m.SystemLogsPage })),
);

const ROUTE_PRELOADERS: Record<string, () => Promise<{ default: ComponentType }>> = {
  "/login": loginPage.preload,
  "/dashboard": dashboardPage.preload,
  "/projects": projectsPage.preload,
  "/developers": developersPage.preload,
  "/commits": commitsPage.preload,
  "/integrations": integrationsPage.preload,
  "/sync": syncPage.preload,
  "/users": usersPage.preload,
  "/logs": systemLogsPage.preload,
};

/**
 * Prefetches the lazy JavaScript chunk for a top-level route path on user intent (hover/focus).
 *
 * @param pathname - Target route pathname such as `"/projects"` or `"/commits"`.
 */
export function preloadRoute(pathname: string): void {
  const preloader = ROUTE_PRELOADERS[pathname];
  if (preloader) {
    void preloader();
  }
}

declare global {
  var __DAD_PRELOAD_ROUTES__: (() => Promise<unknown>) | undefined;
}

// In Vitest (dead-code-eliminated in production builds), expose a route preloader so tests/setup.ts
// can await lazy chunk transforms in beforeAll instead of burning per-test waitFor timeouts.
if (import.meta.env.MODE === "test") {
  globalThis.__DAD_PRELOAD_ROUTES__ = () =>
    Promise.all([
      loginPage.preload(),
      dashboardPage.preload(),
      projectsPage.preload(),
      projectGroupDetailPage.preload(),
      projectDetailPage.preload(),
      developersPage.preload(),
      developerDetailPage.preload(),
      commitsPage.preload(),
      integrationsPage.preload(),
      syncPage.preload(),
      usersPage.preload(),
      systemLogsPage.preload(),
    ]);
}
