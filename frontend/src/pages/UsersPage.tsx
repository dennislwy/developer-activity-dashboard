import { useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  useCreateUser,
  useDeleteUser,
  useUpdateUser,
  useUsers,
} from "@/hooks/useUsers";
import { ApiError } from "@/lib/api";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_HINT,
  validatePasswordPolicy,
} from "@/lib/passwordPolicy";
import { cn, deriveInitials, formatNumber, formatTimestampParts } from "@/lib/utils";
import type { ManagedUser } from "@/types/api";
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
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

type RoleFilter = "all" | "admin" | "viewer" | "disabled";

/**
 * Admin-only System Users page for creating, editing, resetting passwords, and deleting dashboard accounts.
 *
 * @returns Users management layout or redirect to `/dashboard` for non-admin accounts.
 */
export function UsersPage() {
  const { user: currentUser, isAdmin } = useAuth();
  const usersQuery = useUsers(isAdmin);
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  // Add / edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<"admin" | "viewer">("admin");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation state
  const [pendingDelete, setPendingDelete] = useState<ManagedUser | null>(null);

  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);

  const counts = useMemo(() => {
    let admins = 0;
    let viewers = 0;
    let active = 0;
    let disabled = 0;
    for (const account of users) {
      if (account.role === "admin") admins += 1;
      else viewers += 1;
      if (account.is_active) active += 1;
      else disabled += 1;
    }
    return { total: users.length, admins, viewers, active, disabled };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((account) => {
      if (roleFilter === "admin" && account.role !== "admin") return false;
      if (roleFilter === "viewer" && account.role !== "viewer") return false;
      if (roleFilter === "disabled" && account.is_active) return false;
      if (!q) return true;
      return (
        account.display_name.toLowerCase().includes(q) ||
        account.email.toLowerCase().includes(q) ||
        account.username.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, roleFilter]);

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  function openCreateModal() {
    setEditingUser(null);
    setDisplayName("");
    setEmail("");
    setUsername("");
    setRole("admin");
    setPassword("");
    setShowPassword(false);
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(account: ManagedUser) {
    setEditingUser(account);
    setDisplayName(account.display_name);
    setEmail(account.email);
    setUsername(account.username);
    setRole(account.role === "admin" ? "admin" : "viewer");
    setPassword("");
    setShowPassword(false);
    setIsActive(account.is_active);
    setFormError(null);
    setModalOpen(true);
  }

  const editingSelf = Boolean(editingUser && currentUser && editingUser.id === currentUser.id);

  async function handleSaveUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = displayName.trim();
    const trimmedEmail = email.trim();
    const trimmedUsername = username.trim();

    if (!trimmedName || !trimmedEmail || !trimmedUsername) {
      setFormError("Display name, email, and username are required.");
      return;
    }
    if (!editingUser) {
      const policyError = validatePasswordPolicy(password);
      if (policyError) {
        setFormError(policyError);
        return;
      }
    }
    if (editingUser && password.length > 0) {
      const policyError = validatePasswordPolicy(password);
      if (policyError) {
        setFormError(policyError);
        return;
      }
    }

    setFormError(null);
    setBanner(null);

    try {
      if (editingUser) {
        await updateUser.mutateAsync({
          id: editingUser.id,
          payload: {
            display_name: trimmedName,
            email: trimmedEmail,
            username: trimmedUsername,
            role,
            is_active: isActive,
            ...(password.length > 0 ? { password } : {}),
          },
        });
        setBanner({ tone: "success", text: `Updated account "${trimmedUsername}".` });
      } else {
        const created = await createUser.mutateAsync({
          display_name: trimmedName,
          email: trimmedEmail,
          username: trimmedUsername,
          role,
          password,
          is_active: isActive,
        });
        setBanner({
          tone: "success",
          text: `Created ${created.role} account "${created.username}".`,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save user account.");
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) {
      return;
    }
    setBanner(null);
    try {
      await deleteUser.mutateAsync(pendingDelete.id);
      setBanner({
        tone: "success",
        text: `Deleted account "${pendingDelete.username}".`,
      });
      setPendingDelete(null);
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not delete user account.",
      });
      setPendingDelete(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Users</h1>
          <p className="mt-1 text-sm text-[#5e5f6a]">
            Create administrator or viewer accounts, manage roles, and reset user passwords.
          </p>
        </div>

        <Button type="button" onClick={openCreateModal} className="h-10 gap-2">
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add user
        </Button>
      </div>

      {banner && (
        <div
          role={banner.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm",
            banner.tone === "success"
              ? "border-[#b6e4cf] bg-[#e6f5ee] text-[#0e6746]"
              : "border-[#f5c2be] bg-[#ffdad6]/70 text-[#93000a]",
          )}
        >
          {banner.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {usersQuery.error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Failed to load user accounts: {usersQuery.error.message}</span>
        </div>
      )}

      <section aria-label="User account summary" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <article className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
              Total accounts
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f2f3ff] text-[#4d15c9]">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#191c21] tabular-nums">
            {formatNumber(counts.total)}
          </div>
          <p className="mt-1 text-xs text-[#777886]">
            {counts.viewers} {counts.viewers === 1 ? "viewer" : "viewers"} · {counts.disabled}{" "}
            disabled
          </p>
        </article>

        <article className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
              Administrators
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#dfe0ff] text-[#4d15c9]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#4d15c9] tabular-nums">
            {formatNumber(counts.admins)}
          </div>
          <p className="mt-1 text-xs text-[#777886]">Full access to System configuration pages</p>
        </article>

        <article className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
              Active accounts
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e6f5ee] text-[#0e6746]">
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#0e6746] tabular-nums">
            {formatNumber(counts.active)}
          </div>
          <p className="mt-1 text-xs text-[#777886]">Enabled for sign-in via email or username</p>
        </article>
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] px-5 py-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", `All (${counts.total})`],
                ["admin", `Admins (${counts.admins})`],
                ["viewer", `Viewers (${counts.viewers})`],
                ["disabled", `Disabled (${counts.disabled})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRoleFilter(key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                  roleFilter === key
                    ? "bg-[#dfe0ff] text-[#4d15c9]"
                    : "text-[#5e5f6a] hover:bg-[#f2f3ff]",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-[280px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search users"
              placeholder="Search name, username, email…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pr-9 pl-9"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear user search"
                onClick={() => setSearchQuery("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {usersQuery.isLoading ? (
          <div className="space-y-2.5 p-5">
            {Array.from({ length: 4 }, (_, idx) => (
              <Skeleton key={idx} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#5e5f6a]">
            No user accounts match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                  <th className="py-3 pr-3 pl-5">User</th>
                  <th className="px-3 py-3">Email</th>
                  <th className="px-3 py-3">Role</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Last login</th>
                  <th className="px-3 py-3">Created</th>
                  <th className="py-3 pr-5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f1f8]">
                {filteredUsers.map((account) => {
                  const isSelf = currentUser?.id === account.id;
                  const createdTs = formatTimestampParts(account.created_at);
                  const lastLoginTs = account.last_login_at
                    ? formatTimestampParts(account.last_login_at)
                    : null;
                  const isAccountAdmin = account.role === "admin";

                  return (
                    <tr key={account.id} className="hover:bg-[#f8f8fd]">
                      <td className="py-3.5 pr-3 pl-5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                              isAccountAdmin
                                ? "bg-[#dfe0ff] text-[#4d15c9]"
                                : "bg-[#f1f2f9] text-[#5e5f6a]",
                            )}
                          >
                            {deriveInitials(account.display_name)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#191c21]">
                              <span className="truncate">{account.display_name}</span>
                              {isSelf && (
                                <span className="rounded bg-[#f2f3ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#4d15c9]">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-[#777886]">
                              @{account.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-[#191c21]">{account.email}</td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        {isAccountAdmin ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#dfe0ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#4d15c9]">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            Admin
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-[#f1f2f9] px-2.5 py-0.5 text-[11px] font-semibold text-[#5e5f6a]">
                            Viewer
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {account.is_active ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f5ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#0e6746]">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-[#ffdad6] px-2.5 py-0.5 text-[11px] font-semibold text-[#93000a]">
                              Disabled
                            </span>
                          )}
                          {account.must_change_password && (
                            <span className="inline-flex items-center rounded-full bg-[#fff4e5] px-2 py-0.5 text-[11px] font-semibold text-[#9a5700]">
                              Reset pending
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-xs whitespace-nowrap tabular-nums">
                        {lastLoginTs ? (
                          <span className="text-[#191c21]">
                            {lastLoginTs.date} · {lastLoginTs.time}
                          </span>
                        ) : (
                          <span className="text-[#777886]">Never</span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-xs whitespace-nowrap text-[#5e5f6a] tabular-nums">
                        {createdTs.date}
                      </td>
                      <td className="py-3.5 pr-5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => openEditModal(account)}
                            className="h-8 gap-1 text-xs"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isSelf}
                            title={isSelf ? "You cannot delete your own account" : "Delete user"}
                            aria-label={`Delete ${account.username}`}
                            onClick={() => setPendingDelete(account)}
                            className="h-8 px-2 text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingUser ? "Edit user account" : "Add user account"}</DialogTitle>
            <DialogDescription>
              {editingUser
                ? "Update profile details, role permissions, or set a new password."
                : "Create a new dashboard account with administrator or viewer access."}
            </DialogDescription>
          </DialogHeader>

          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-3.5 py-2.5 text-xs text-[#93000a]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSaveUser} noValidate className="space-y-3.5">
            <div className="space-y-1">
              <label htmlFor="user-display-name" className="block text-xs font-medium text-[#191c21]">
                Display name
              </label>
              <Input
                id="user-display-name"
                placeholder="Alice Tan"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="user-email" className="block text-xs font-medium text-[#191c21]">
                  Email
                </label>
                <Input
                  id="user-email"
                  type="email"
                  placeholder="alice@acme.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="user-username" className="block text-xs font-medium text-[#191c21]">
                  Username
                </label>
                <Input
                  id="user-username"
                  placeholder="alice.tan"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="user-role" className="block text-xs font-medium text-[#191c21]">
                  Role
                </label>
                <Select
                  id="user-role"
                  value={role}
                  disabled={editingSelf}
                  onChange={(e) => setRole(e.target.value as "admin" | "viewer")}
                  className="h-10 text-sm"
                >
                  <option value="admin">Admin</option>
                  <option value="viewer">Viewer</option>
                </Select>
              </div>

              <div className="flex items-end pb-2">
                <label
                  htmlFor="user-active"
                  className={cn(
                    "flex items-center gap-2 text-xs text-[#5e5f6a]",
                    editingSelf ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                  )}
                >
                  <Checkbox
                    id="user-active"
                    checked={isActive}
                    disabled={editingSelf}
                    onCheckedChange={(checked) => setIsActive(checked === true)}
                  />
                  <span>Account is active</span>
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="user-password" className="block text-xs font-medium text-[#191c21]">
                Password{" "}
                {editingUser ? (
                  <span className="font-normal text-[#777886]">
                    (leave blank to keep existing)
                  </span>
                ) : (
                  <span className="font-normal text-[#777886]">
                    (8–16 characters, letters & numbers)
                  </span>
                )}
              </label>
              <div className="relative">
                <Input
                  id="user-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={PASSWORD_MIN_LENGTH}
                  maxLength={PASSWORD_MAX_LENGTH}
                  placeholder={editingUser ? "•••••••• (unchanged)" : "8–16 chars, letters & numbers"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="text-[11px] text-[#777886]">
                {editingUser
                  ? `${PASSWORD_POLICY_HINT} Resetting another user's password requires them to change it on next login.`
                  : PASSWORD_POLICY_HINT}
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createUser.isPending || updateUser.isPending}
                className="gap-1.5"
              >
                {createUser.isPending || updateUser.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                {editingUser ? "Save changes" : "Create user"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(nextOpen) => !nextOpen && setPendingDelete(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete user account?</DialogTitle>
            <DialogDescription>
              This permanently removes <strong>{pendingDelete?.display_name}</strong> (
              <span className="font-mono">{pendingDelete?.email}</span>). They will no longer be
              able to sign in.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPendingDelete(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteUser.isPending}
              onClick={() => void handleConfirmDelete()}
            >
              {deleteUser.isPending ? "Deleting…" : "Delete user"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
