import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Blocks,
  ChevronLeft,
  ChevronRight,
  Code2,
  FolderGit2,
  GitCommitHorizontal,
  LayoutDashboard,
  Menu,
  Moon,
  RefreshCw,
  Sun,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import { cn } from "@/lib/utils";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { NotificationMenu } from "@/components/layout/NotificationMenu";

const SIDEBAR_STORAGE_KEY = "dad_sidebar_collapsed";

function getPageHeading(pathname: string): string {
  if (pathname.startsWith("/projects/")) {
    return "Project details";
  }
  if (pathname.startsWith("/projects")) {
    return "Projects";
  }
  if (pathname.startsWith("/developers/")) {
    return "Developer details";
  }
  if (pathname.startsWith("/developers")) {
    return "Developers";
  }
  if (pathname.startsWith("/commits")) {
    return "Commit activity";
  }
  if (pathname.startsWith("/integrations")) {
    return "Integrations";
  }
  if (pathname.startsWith("/sync")) {
    return "Sync";
  }
  if (pathname.startsWith("/users")) {
    return "Users";
  }
  return "Dashboard";
}

/**
 * Authenticated shell with collapsible white sidebar, 64px topbar, responsive drawer, and routed content.
 *
 * @returns Full application layout wrapping nested authenticated routes.
 */
export function AppShell() {
  const { isAdmin } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();
  const { data: projects = [] } = useProjects();
  const { data: developers = [] } = useDevelopers();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage restrictions cleanly.
      }
      return next;
    });
  }

  const pageHeading = getPageHeading(location.pathname);

  const navLinkClass = (isActive: boolean, isCollapsed: boolean) =>
    cn(
      "group relative flex items-center rounded-xl text-[14px] font-medium transition-colors",
      isCollapsed ? "mx-auto h-11 w-11 justify-center" : "h-10 gap-3 px-3",
      isActive
        ? "bg-[#dfe0ff] font-semibold text-[#4d15c9]"
        : "text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#191c21]",
    );

  const renderSidebarNav = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col bg-white">
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-[#e6e7f2]",
          isCollapsed ? "justify-center px-2" : "gap-3 px-5",
        )}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4d15c9] to-[#6746e6] text-white shadow-[0_4px_12px_rgba(77,21,201,0.25)]">
          <Code2 className="h-[18px] w-[18px]" aria-hidden="true" />
        </div>
        {!isCollapsed && (
          <span className="truncate text-[16px] font-bold tracking-[-0.02em] text-[#191c21]">
            Developer Activity
          </span>
        )}
      </div>

      {/* Preserve the approved 24px gap between the 64px branding header and standalone Dashboard link. */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 pt-6 pb-5">
        <NavLink
          to="/dashboard"
          title={isCollapsed ? "Dashboard" : undefined}
          className={({ isActive }) => navLinkClass(isActive, isCollapsed)}
        >
          <LayoutDashboard className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!isCollapsed && <span className="truncate">Dashboard</span>}
        </NavLink>

        <div className="mt-6">
          {!isCollapsed ? (
            <div className="mb-2 px-3 text-[11px] font-semibold tracking-[0.08em] text-[#777886] uppercase">
              Analytics
            </div>
          ) : (
            <div className="mx-auto my-3 h-px w-8 bg-[#eceef7]" />
          )}

          <div className="space-y-1">
            <NavLink
              to="/projects"
              title={isCollapsed ? `Projects (${projects.length})` : undefined}
              className={({ isActive }) => navLinkClass(isActive, isCollapsed)}
            >
              <FolderGit2 className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              {!isCollapsed && (
                <>
                  <span className="flex-1 truncate">Projects</span>
                  <span className="rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[11px] font-semibold text-[#4d15c9] tabular-nums">
                    {projects.length}
                  </span>
                </>
              )}
            </NavLink>

            <NavLink
              to="/developers"
              title={isCollapsed ? `Developers (${developers.length})` : undefined}
              className={({ isActive }) => navLinkClass(isActive, isCollapsed)}
            >
              <Users className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              {!isCollapsed && (
                <>
                  <span className="flex-1 truncate">Developers</span>
                  <span className="rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[11px] font-semibold text-[#4d15c9] tabular-nums">
                    {developers.length}
                  </span>
                </>
              )}
            </NavLink>

            <NavLink
              to="/commits"
              title={isCollapsed ? "Commit activity" : undefined}
              className={({ isActive }) => navLinkClass(isActive, isCollapsed)}
            >
              <GitCommitHorizontal className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              {!isCollapsed && <span className="truncate">Commit activity</span>}
            </NavLink>
          </div>
        </div>

        {isAdmin && (
          <div className="mt-6">
            {!isCollapsed ? (
              <div className="mb-2 px-3 text-[11px] font-semibold tracking-[0.08em] text-[#777886] uppercase">
                System
              </div>
            ) : (
              <div className="mx-auto my-3 h-px w-8 bg-[#eceef7]" />
            )}

            <div className="space-y-1">
              <NavLink
                to="/integrations"
                title={isCollapsed ? "Integrations" : undefined}
                className={({ isActive }) => navLinkClass(isActive, isCollapsed)}
              >
                <Blocks className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                {!isCollapsed && <span className="truncate">Integrations</span>}
              </NavLink>

              <NavLink
                to="/sync"
                title={isCollapsed ? "Sync" : undefined}
                className={({ isActive }) => navLinkClass(isActive, isCollapsed)}
              >
                <RefreshCw className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                {!isCollapsed && <span className="truncate">Sync</span>}
              </NavLink>

              <NavLink
                to="/users"
                title={isCollapsed ? "Users" : undefined}
                className={({ isActive }) => navLinkClass(isActive, isCollapsed)}
              >
                <UserCog className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                {!isCollapsed && <span className="truncate">Users</span>}
              </NavLink>
            </div>
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <div className="app-canvas flex min-h-screen w-full text-[#191c21]">
      {/* Desktop collapsible sidebar */}
      <aside
        className={cn(
          "relative hidden shrink-0 border-r border-[#e6e7f2] bg-white transition-[width] duration-200 md:block",
          collapsed ? "w-[80px]" : "w-[280px]",
        )}
      >
        <div className="sticky top-0 h-screen">{renderSidebarNav(collapsed)}</div>

        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="fixed top-4 z-30 hidden h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border border-[#d9d2f7] bg-white text-[#4d15c9] shadow-[0_2px_8px_rgba(32,20,76,0.1)] transition-[left,background-color] duration-200 hover:bg-[#f2f3ff] md:flex"
          style={{ left: collapsed ? 80 : 280 }}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 bg-[#191c21]/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-[280px] border-r border-[#e6e7f2] bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-3 flex h-8 w-8 items-center justify-center rounded-lg text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#191c21]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {renderSidebarNav(false)}
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-[#e6e7f2] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e6e7f2] text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9] md:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold text-[#5e5f6a] md:hidden">{pageHeading}</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              title={isDark ? "Switch to light theme" : "Switch to dark theme"}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e6e7f2] bg-white text-[#5e5f6a] transition-colors hover:border-[#d9d2f7] hover:bg-[#f8f8fd] hover:text-[#4d15c9]"
            >
              {isDark ? (
                <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
            <NotificationMenu />
            <AccountMenu />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
