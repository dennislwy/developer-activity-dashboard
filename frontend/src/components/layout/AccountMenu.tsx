import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Info,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme, type ThemePreference } from "@/context/ThemeContext";
import { ApiError, apiRequest } from "@/lib/api";
import { cn, deriveInitials } from "@/lib/utils";
import type { ChangePasswordResponse } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Topbar account avatar button with profile popover and My account, About, and Sign out dialogs.
 *
 * @returns Account menu trigger, popover, and supporting modal dialogs.
 */
export function AccountMenu() {
  const { user, isAdmin, logout } = useAuth();
  const { preference, setPreference } = useTheme();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [submittingPassword, setSubmittingPassword] = useState(false);

  function openChangePasswordDialog() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError(null);
    setPasswordSuccess(false);
    setChangePasswordOpen(true);
  }

  function handleChangePasswordOpenChange(nextOpen: boolean) {
    if (!nextOpen && submittingPassword) {
      return;
    }
    setChangePasswordOpen(nextOpen);
    if (!nextOpen) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError(null);
      setPasswordSuccess(false);
    }
  }

  async function handleSubmitPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("New password must be different from your current password.");
      return;
    }

    setPasswordError(null);
    setSubmittingPassword(true);
    try {
      await apiRequest<ChangePasswordResponse>("/me/password", {
        method: "POST",
        body: {
          current_password: currentPassword,
          new_password: newPassword,
        },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess(true);
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : "Could not update password.");
    } finally {
      setSubmittingPassword(false);
    }
  }

  const displayName = user?.display_name ?? "Signed-in User";
  const initials = deriveInitials(displayName);
  const roleLabel = isAdmin ? "Administrator" : "Viewer";

  return (
    <>
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Open account menu"
            className="flex h-9 items-center gap-2 rounded-full border border-[#e6e7f2] bg-white pr-3 pl-1 transition-colors hover:border-[#d9d2f7] hover:bg-[#f8f8fd]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#dfe0ff] text-xs font-bold text-[#4d15c9]">
              {initials}
            </span>
            <span className="hidden max-w-[140px] truncate text-[13px] font-medium text-[#191c21] sm:inline">
              {displayName}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-2">
          <div className="border-b border-[#eceef7] px-2.5 py-2.5">
            <div className="truncate text-sm font-semibold text-[#191c21]">{displayName}</div>
            <div className="truncate text-xs text-[#5e5f6a]">{user?.email}</div>
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[11px] font-semibold text-[#4d15c9]">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              {roleLabel}
            </span>
          </div>

          <div className="mt-1.5 space-y-0.5">
            <div className="px-2.5 py-2">
              <div className="mb-1.5 text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                Appearance
              </div>
              <div
                role="group"
                aria-label="Theme preference"
                className="grid grid-cols-3 gap-1 rounded-lg bg-[#f8f8fd] p-1"
              >
                {(
                  [
                    ["light", "Light", Sun],
                    ["dark", "Dark", Moon],
                    ["system", "System", Monitor],
                  ] as const
                ).map(([value, label, Icon]) => {
                  const selected = preference === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPreference(value as ThemePreference)}
                      className={cn(
                        "flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
                        selected
                          ? "bg-[#dfe0ff] text-[#4d15c9]"
                          : "text-[#5e5f6a] hover:bg-white hover:text-[#191c21]",
                      )}
                    >
                      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="my-1 border-t border-[#eceef7]" />
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                setAccountOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-[#191c21] transition-colors hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
            >
              <User className="h-4 w-4 text-[#5e5f6a]" aria-hidden="true" />
              My account
            </button>
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                openChangePasswordDialog();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-[#191c21] transition-colors hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
            >
              <KeyRound className="h-4 w-4 text-[#5e5f6a]" aria-hidden="true" />
              Change password
            </button>
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                setAboutOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-[#191c21] transition-colors hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
            >
              <Info className="h-4 w-4 text-[#5e5f6a]" aria-hidden="true" />
              About
            </button>
            <div className="my-1 border-t border-[#eceef7]" />
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                setSignOutOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-[#93000a] transition-colors hover:bg-[#ffdad6]/50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </PopoverContent>
      </Popover>

      <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>My account</DialogTitle>
            <DialogDescription>Current authenticated workspace profile.</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[110px_1fr] gap-y-2.5 rounded-xl border border-[#eceef7] bg-[#f8f8fd] p-4 text-sm">
            <dt className="font-medium text-[#5e5f6a]">Name</dt>
            <dd className="font-medium text-[#191c21]">{displayName}</dd>
            <dt className="font-medium text-[#5e5f6a]">Username</dt>
            <dd className="font-mono text-xs text-[#191c21]">{user?.username ?? "—"}</dd>
            <dt className="font-medium text-[#5e5f6a]">Email</dt>
            <dd className="truncate text-[#191c21]">{user?.email ?? "—"}</dd>
            <dt className="font-medium text-[#5e5f6a]">Role</dt>
            <dd className="font-medium text-[#4d15c9]">{roleLabel}</dd>
          </dl>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setAccountOpen(false);
                openChangePasswordDialog();
              }}
              className="gap-1.5 sm:mr-auto"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Change password
            </Button>
            <Button variant="secondary" onClick={() => setAccountOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={changePasswordOpen} onOpenChange={handleChangePasswordOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#4d15c9]" aria-hidden="true" />
              Change password
            </DialogTitle>
            <DialogDescription>
              Update the password for <span className="font-semibold text-[#191c21]">{displayName}</span>.
            </DialogDescription>
          </DialogHeader>

          {passwordSuccess ? (
            <div className="space-y-4">
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-[#b7e4cf] bg-[#e9f8f0] px-3.5 py-3 text-xs text-[#0e6746]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Password updated</p>
                  <p className="mt-0.5">Use your new password the next time you sign in.</p>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" onClick={() => handleChangePasswordOpenChange(false)}>
                  Done
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleSubmitPasswordChange} className="space-y-4">
              {passwordError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
                >
                  {passwordError}
                </div>
              )}

              <div>
                <label
                  htmlFor="change-current-password"
                  className="mb-1 block text-xs font-semibold text-[#191c21]"
                >
                  Current password
                </label>
                <Input
                  id="change-current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={submittingPassword}
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="change-new-password"
                  className="mb-1 block text-xs font-semibold text-[#191c21]"
                >
                  New password
                </label>
                <Input
                  id="change-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={submittingPassword}
                  minLength={8}
                  maxLength={128}
                  required
                />
                <p className="mt-1 text-[11px] text-[#777886]">
                  Must be between 8 and 128 characters.
                </p>
              </div>

              <div>
                <label
                  htmlFor="change-confirm-password"
                  className="mb-1 block text-xs font-semibold text-[#191c21]"
                >
                  Confirm new password
                </label>
                <Input
                  id="change-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={submittingPassword}
                  minLength={8}
                  maxLength={128}
                  required
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={submittingPassword}
                  onClick={() => handleChangePasswordOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submittingPassword} className="gap-1.5">
                  {submittingPassword && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  )}
                  Update password
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>About Developer Activity</DialogTitle>
            <DialogDescription>
              Executive reporting dashboard for GitLab repository commits, lines changed, and
              developer contribution trends.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-xl border border-[#eceef7] bg-[#f8f8fd] p-4 text-[13px] text-[#5e5f6a]">
            <p>
              Metrics are aggregated from commits synced into the backend database across tracked
              GitLab repositories.
            </p>
            <p className="font-mono text-xs text-[#777886]">API contract: /api/v1</p>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setAboutOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={signOutOpen} onOpenChange={setSignOutOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Sign out?</DialogTitle>
            <DialogDescription>
              Your current session token will be cleared from this browser.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setSignOutOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setSignOutOpen(false);
                logout();
              }}
            >
              Sign out
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
