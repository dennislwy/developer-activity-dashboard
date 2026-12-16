import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  apiRequest,
  clearStoredToken,
  getStoredToken,
  setUnauthorizedHandler,
  storeToken,
} from "@/lib/api";
import type { LoginRequest, LoginResponse, UserProfile } from "@/types/api";

/**
 * Value exposed by `AuthContext` to authenticated and public routes.
 */
export interface AuthContextValue {
  /** Signed-in user profile, or `null` when signed out. */
  user: UserProfile | null;
  /** Whether the initial `/me` session check is still in flight. */
  isLoading: boolean;
  /** Whether a verified user session is active. */
  isAuthenticated: boolean;
  /** Whether the signed-in user holds the `admin` role. */
  isAdmin: boolean;
  /** Authenticates credentials against `/api/v1/auth/login` and stores the bearer token. */
  login: (credentials: LoginRequest) => Promise<UserProfile>;
  /** Clears the pending forced password-change flag after a successful self-service reset. */
  clearMustChangePassword: () => void;
  /** Clears the stored bearer token and resets cached query state. */
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Props accepted by `AuthProvider`.
 */
export interface AuthProviderProps {
  /** Application subtree wrapped with authentication state. */
  children: ReactNode;
}

/**
 * Manages JWT session persistence, `/api/v1/me` revalidation, and global HTTP 401 handling.
 *
 * @param props - Provider props containing child nodes.
 * @returns Context provider supplying authentication state and actions.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => getStoredToken() !== null);

  const logout = useCallback(() => {
    clearStoredToken();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    apiRequest<UserProfile>("/me", {
      signal: controller.signal,
      skipAuthRedirect: true,
    })
      .then((profile) => {
        setUser(profile);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          clearStoredToken();
          setUser(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const login = useCallback(
    async (credentials: LoginRequest): Promise<UserProfile> => {
      const response = await apiRequest<LoginResponse>("/auth/login", {
        method: "POST",
        body: credentials,
        skipAuthRedirect: true,
      });
      storeToken(response.access_token, credentials.remember_me);
      queryClient.clear();
      setUser(response.user);
      return response.user;
    },
    [queryClient],
  );

  const clearMustChangePassword = useCallback(() => {
    setUser((prev) => (prev ? { ...prev, must_change_password: false } : prev));
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      isAdmin: user?.role === "admin",
      login,
      clearMustChangePassword,
      logout,
    }),
    [user, isLoading, login, clearMustChangePassword, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Reads the active authentication state and login/logout actions from `AuthContext`.
 *
 * @returns Current authentication context value.
 * @throws {Error} When called outside an `AuthProvider`.
 */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
