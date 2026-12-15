import { useState } from "react";
import { Info, LogOut, Monitor, Moon, ShieldCheck, Sun, User } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme, type ThemePreference } from "@/context/ThemeContext";
import { cn, deriveInitials } from "@/lib/utils";
import { Button } from "@/components/ui/button";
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
  const [aboutOpen, setAboutOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);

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
            <Button variant="secondary" onClick={() => setAccountOpen(false)}>
              Close
            </Button>
          </DialogFooter>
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
