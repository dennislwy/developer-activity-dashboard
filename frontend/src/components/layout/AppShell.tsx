import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Blocks,
  ChevronLeft,
  Code2,
  FolderGit2,
  GitCommitHorizontal,
  LayoutDashboard,
  Loader2,
  Menu,
  Moon,
  RefreshCw,
  ScrollText,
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
import { preloadRoute } from "@/routes/lazyPages";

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
  if (pathname.startsWith("/logs")) {
    return "System logs";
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
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    // Reset viewport scroll to top when switching views or clicking side-nav items.
    if (typeof window.scrollTo === "function") {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }
  }, [location.key, location.pathname]);

  function toggleCollapsed() {
    setHoverExpanded(false);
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

  const effectiveCollapsed = collapsed && !hoverExpanded;
  const pageHeading = getPageHeading(location.pathname);

  const navLinkClass = (isActive: boolean) =>
    cn(
      "group relative flex h-10 w-full items-center gap-3 overflow-hidden rounded-xl px-[15px] text-[14px] font-medium transition-colors duration-150 ease-out",
      isActive
        ? "bg-[#dfe0ff] font-semibold text-[#4d15c9]"
        : "text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#191c21]",
    );

  const renderSectionHeading = (label: string, isCollapsed: boolean) => (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-in-out",
        isCollapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
      )}
      aria-hidden={isCollapsed || undefined}
    >
      <div className="overflow-hidden">
        <div className="whitespace-nowrap px-4 pt-5 pb-2">
          <span className="text-[11px] font-semibold tracking-[0.08em] text-[#777886] uppercase">
            {label}
          </span>
        </div>
      </div>
    </div>
  );

  const renderNavItem = (
    to: string,
    label: string,
    Icon: typeof LayoutDashboard,
    isCollapsed: boolean,
    badgeCount?: number,
  ) => {
    const collapsedLabel = badgeCount !== undefined ? `${label} (${badgeCount})` : label;
    return (
      <NavLink
        to={to}
        onMouseEnter={() => preloadRoute(to)}
        onFocus={() => preloadRoute(to)}
        title={isCollapsed ? collapsedLabel : undefined}
        aria-label={isCollapsed ? collapsedLabel : undefined}
        className={({ isActive }) => navLinkClass(isActive)}
      >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center">
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <span
        className={cn(
          "flex-1 truncate whitespace-nowrap transition-opacity duration-150 ease-in-out",
          isCollapsed && "pointer-events-none opacity-0",
        )}
        aria-hidden={isCollapsed || undefined}
      >
        {label}
      </span>
      {badgeCount !== undefined && (
        <span
          className={cn(
            "shrink-0 rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[11px] font-semibold text-[#4d15c9] tabular-nums transition-opacity duration-150 ease-in-out",
            isCollapsed && "pointer-events-none opacity-0",
          )}
          aria-hidden={isCollapsed || undefined}
        >
          {badgeCount}
        </span>
      )}
    </NavLink>
    );
  };

  const renderSidebarNav = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      <div className="flex h-16 shrink-0 items-center gap-3 overflow-hidden border-b border-[#e6e7f2] px-[21px]">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4d15c9] to-[#6746e6] text-white shadow-[0_4px_12px_rgba(77,21,201,0.25)]">
          <Code2 className="h-[18px] w-[18px]" aria-hidden="true" />
        </div>
        <span
          className={cn(
            "truncate whitespace-nowrap text-[16px] font-bold tracking-[-0.02em] text-[#191c21] transition-opacity duration-150 ease-in-out",
            isCollapsed && "pointer-events-none opacity-0",
          )}
          aria-hidden={isCollapsed || undefined}
        >
          Developer Activity
        </span>
      </div>

      {/* Preserve the approved 24px gap between the 64px branding header and standalone Dashboard link. */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 space-y-1 overflow-x-hidden overflow-y-auto px-3.5 pt-6 pb-5"
      >
        <div className="space-y-1">
          {renderNavItem("/dashboard", "Dashboard", LayoutDashboard, isCollapsed)}
        </div>

        <div className="space-y-1">
          {renderSectionHeading("Analytics", isCollapsed)}
          {renderNavItem("/projects", "Projects", FolderGit2, isCollapsed, projects.length)}
          {renderNavItem("/developers", "Developers", Users, isCollapsed, developers.length)}
          {renderNavItem("/commits", "Commit activity", GitCommitHorizontal, isCollapsed)}
        </div>

        {isAdmin && (
          <div className="space-y-1">
            {renderSectionHeading("System", isCollapsed)}
            {renderNavItem("/integrations", "Integrations", Blocks, isCollapsed)}
            {renderNavItem("/sync", "Sync", RefreshCw, isCollapsed)}
            {renderNavItem("/users", "Users", UserCog, isCollapsed)}
            {renderNavItem("/logs", "System logs", ScrollText, isCollapsed)}
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <div className="app-canvas flex min-h-screen w-full text-[#191c21]">
      {/* Reserve desktop sidebar width in flow so hover-expanding a collapsed sidebar overlays cleanly without shifting content. */}
      <div
        aria-hidden="true"
        className={cn(
          "hidden shrink-0 transition-[width] duration-200 ease-in-out md:block",
          collapsed ? "w-[80px]" : "w-[280px]",
        )}
      />

      {/* Desktop fixed collapsible sidebar (`z-30` stays above `<header z-20>` so the border toggle button is never clipped). */}
      <aside
        onMouseEnter={() => {
          if (collapsed) {
            setHoverExpanded(true);
          }
        }}
        onMouseLeave={() => {
          setHoverExpanded(false);
        }}
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden border-r border-[#e6e7f2] bg-white transition-[width,box-shadow] duration-200 ease-in-out md:block",
          effectiveCollapsed ? "w-[80px]" : "w-[280px]",
          collapsed &&
            hoverExpanded &&
            "shadow-[8px_0_24px_rgba(32,20,76,0.12)] dark:shadow-[8px_0_28px_rgba(0,0,0,0.45)]",
        )}
      >
        <div className="relative h-full">
          {renderSidebarNav(effectiveCollapsed)}

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="absolute top-4 right-0 z-10 flex h-8 w-8 translate-x-1/2 items-center justify-center rounded-full border border-[#d9d2f7] bg-white text-[#4d15c9] shadow-[0_2px_8px_rgba(32,20,76,0.1)] transition-[color,background-color,box-shadow,transform] duration-150 ease-out hover:bg-[#f2f3ff] active:scale-95"
          >
            <ChevronLeft
              className={cn(
                "h-4 w-4 transition-transform duration-200 ease-in-out",
                collapsed && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
        </div>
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
          <Suspense
            fallback={
              <div
                role="status"
                aria-label="Loading view"
                className="flex min-h-[240px] items-center justify-center gap-2.5 text-sm font-medium text-[#5e5f6a]"
              >
                <Loader2 className="h-5 w-5 animate-spin text-[#4d15c9]" aria-hidden="true" />
                <span>Loading view…</span>
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
