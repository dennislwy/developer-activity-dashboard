import { Suspense, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyRound, Loader2, ShieldAlert } from "lucide-react";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { FilterProvider } from "@/context/FilterContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import {
  commitsPage,
  dashboardPage,
  developerDetailPage,
  developersPage,
  integrationsPage,
  loginPage,
  projectDetailPage,
  projectGroupDetailPage,
  projectsPage,
  syncPage,
  systemLogsPage,
  usersPage,
} from "@/routes/lazyPages";

const LoginPage = loginPage.Component;
const DashboardPage = dashboardPage.Component;
const ProjectsPage = projectsPage.Component;
const ProjectGroupDetailPage = projectGroupDetailPage.Component;
const ProjectDetailPage = projectDetailPage.Component;
const DevelopersPage = developersPage.Component;
const DeveloperDetailPage = developerDetailPage.Component;
const CommitsPage = commitsPage.Component;
const IntegrationsPage = integrationsPage.Component;
const SyncPage = syncPage.Component;
const UsersPage = usersPage.Component;
const SystemLogsPage = systemLogsPage.Component;

function FullScreenRouteFallback() {
  return (
    <div className="login-canvas flex min-h-screen items-center justify-center">
      <div className="flex items-center gap-2.5 text-sm font-medium text-[#5e5f6a]">
        <Loader2 className="h-5 w-5 animate-spin text-[#4d15c9]" aria-hidden="true" />
        <span>Loading…</span>
      </div>
    </div>
  );
}

const defaultQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ForcePasswordChangeGate() {
  const { user, clearMustChangePassword, logout } = useAuth();
  const displayName = user?.display_name ?? user?.username ?? "your account";

  return (
    <div className="login-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <section
        aria-label="Password change required"
        className="surface-card w-full max-w-md space-y-5 p-6 sm:p-7"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fff4e5] text-[#9a5700]">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-[-0.02em] text-[#191c21]">
              Password change required
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#5e5f6a]">
              An administrator reset the password for{" "}
              <span className="font-semibold text-[#191c21]">{displayName}</span>. Set a new
              password before continuing to the dashboard.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-[#f0d8a8] bg-[#fffaf0] px-3.5 py-2.5 text-xs text-[#8c5200]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Enter the temporary password you just signed in with, then choose a new password.</span>
        </div>

        <ChangePasswordForm
          currentPasswordLabel="Temporary / current password"
          submitLabel="Set new password & continue"
          onSuccess={clearMustChangePassword}
          secondaryAction={
            <Button type="button" variant="secondary" onClick={logout}>
              Sign out
            </Button>
          }
        />
      </section>
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="app-canvas flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-[#5e5f6a]">
          <Loader2 className="h-5 w-5 animate-spin text-[#4d15c9]" aria-hidden="true" />
          <span>Checking session…</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (user?.must_change_password) {
    return <ForcePasswordChangeGate />;
  }

  return <>{children}</>;
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

/**
 * Full route tree wrapped in `AuthProvider` and `FilterProvider` (expects a router ancestor).
 *
 * @returns Application routes for login and authenticated dashboard views.
 */
export function AppRoutes() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <FilterProvider>
          <Routes>
          <Route
            path="/login"
            element={
              <Suspense fallback={<FullScreenRouteFallback />}>
                <LoginPage />
              </Suspense>
            }
          />
          <Route
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/groups/:groupKey" element={<ProjectGroupDetailPage />} />
            <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
            <Route path="/developers" element={<DevelopersPage />} />
            <Route path="/developers/:developerId" element={<DeveloperDetailPage />} />
            <Route path="/commits" element={<CommitsPage />} />
            <Route
              path="/integrations"
              element={
                <AdminRoute>
                  <IntegrationsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/sync"
              element={
                <AdminRoute>
                  <SyncPage />
                </AdminRoute>
              }
            />
            <Route
              path="/users"
              element={
                <AdminRoute>
                  <UsersPage />
                </AdminRoute>
              }
            />
            <Route
              path="/logs"
              element={
                <AdminRoute>
                  <SystemLogsPage />
                </AdminRoute>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </FilterProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

/**
 * Root Developer Activity Dashboard application component with QueryClient and BrowserRouter.
 *
 * @returns Mounted React application.
 */
export function App() {
  return (
    <QueryClientProvider client={defaultQueryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
