import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, Code2, Eye, EyeOff, Loader2, Lock, Mail, Moon, Sun } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface LoginLocationState {
  from?: string;
}

/**
 * Branded authentication screen matching `docs/login-page.png` and wired to `POST /api/v1/auth/login`.
 *
 * @returns Login page layout or redirect to the dashboard when already signed in.
 */
export function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LoginLocationState | null) ?? null;
  const redirectTo = state?.from && state.from !== "/login" ? state.from : "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);

  if (!isLoading && isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !password) {
      setErrorMessage("Enter your email or username and password.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await login({
        email: trimmed,
        password,
        remember_me: rememberMe,
      });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Unable to reach the server. Check that the backend API is running.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-canvas relative flex min-h-screen items-center justify-center p-4 sm:p-6">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
        title={isDark ? "Switch to light theme" : "Switch to dark theme"}
        className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full border border-[#e6e7f2] bg-white text-[#5e5f6a] shadow-sm transition-colors hover:border-[#d9d2f7] hover:bg-[#f8f8fd] hover:text-[#4d15c9]"
      >
        {isDark ? (
          <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
        ) : (
          <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
        )}
      </button>
      <div className="w-full max-w-[440px] rounded-2xl border border-[#e6e7f2] bg-white p-8 shadow-[0_14px_40px_rgba(32,20,76,0.08)] sm:p-10">
        <div className="mb-7 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#4d15c9] to-[#6746e6] text-white shadow-[0_6px_16px_rgba(77,21,201,0.28)]">
            <Code2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="text-[19px] font-bold tracking-[-0.02em] text-[#191c21]">
            Developer Activity
          </span>
        </div>

        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">
            Welcome back
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#5e5f6a]">
            Sign in to monitor repository activity, team output, and daily commit volume.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-3.5 py-2.5 text-sm text-[#93000a]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-[13px] font-medium text-[#191c21]"
            >
              Email or username
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
                aria-hidden="true"
              />
              <Input
                id="login-email"
                name="email"
                type="text"
                autoComplete="username"
                placeholder="admin@acme.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                className="h-11 pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-[13px] font-medium text-[#191c21]"
            >
              Password
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
                aria-hidden="true"
              />
              <Input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                className="h-11 pr-10 pl-9"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[#777886] transition-colors hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label
              htmlFor="login-remember"
              className="flex cursor-pointer items-center gap-2 text-[13px] text-[#5e5f6a] select-none"
            >
              <Checkbox
                id="login-remember"
                checked={rememberMe}
                onCheckedChange={(checked) => setRememberMe(checked === true)}
                disabled={submitting}
              />
              <span>Remember me</span>
            </label>
            <button
              type="button"
              onClick={() => setForgotOpen(true)}
              className="text-[13px] font-medium text-[#4d15c9] hover:text-[#3f10a8] hover:underline"
            >
              Forgot password?
            </button>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="mt-2 h-11 w-full text-sm font-semibold shadow-[0_6px_16px_rgba(77,21,201,0.22)]"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </form>
      </div>

      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Password reset</DialogTitle>
            <DialogDescription>
              User accounts are managed locally by your workspace administrator. Contact an
              admin to reset your password or update credentials via the backend seed script.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setForgotOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
