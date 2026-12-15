import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { FilterProvider } from "@/context/FilterContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { ProjectsPage } from "@/pages/ProjectsPage";
import { ProjectGroupDetailPage } from "@/pages/ProjectGroupDetailPage";
import { ProjectDetailPage } from "@/pages/ProjectDetailPage";
import { DevelopersPage } from "@/pages/DevelopersPage";
import { DeveloperDetailPage } from "@/pages/DeveloperDetailPage";
import { CommitsPage } from "@/pages/CommitsPage";
import { IntegrationsPage } from "@/pages/IntegrationsPage";
import { SyncPage } from "@/pages/SyncPage";
import { UsersPage } from "@/pages/UsersPage";

const defaultQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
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
          <Route path="/login" element={<LoginPage />} />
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
