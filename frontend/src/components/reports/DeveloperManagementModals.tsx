import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Mail, Plus, Trash2, UserPlus, X } from "lucide-react";
import { ApiError } from "@/lib/api";
import { avatarTint, deriveInitials } from "@/lib/utils";
import {
  useAddDeveloperIdentity,
  useCreateDeveloper,
  useDeleteDeveloper,
  useDeleteDeveloperIdentity,
  useUpdateDeveloper,
} from "@/hooks/useDevelopersAdmin";
import type { Developer } from "@/types/api";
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

const DEVELOPER_COLOR_SWATCHES = [
  "#4d15c9",
  "#0e8a6d",
  "#2f6fed",
  "#d95d1a",
  "#b4236c",
  "#0b7a99",
  "#7b42d4",
  "#b86b00",
];

function parseEmailInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

/**
 * Props accepted by `CreateDeveloperDialog`.
 */
export interface CreateDeveloperDialogProps {
  /** Whether the dialog is open. */
  open: boolean;
  /** Optional pre-filled display name (for example, from an unmapped Git author). */
  initialName?: string;
  /** Optional pre-filled Git author email. */
  initialEmail?: string;
  /** Callback invoked to close the dialog. */
  onClose: () => void;
  /** Optional callback invoked with the created developer. */
  onCreated?: (developer: Developer) => void;
}

/**
 * Admin modal to create a developer profile with optional initial Git email aliases.
 *
 * @param props - Dialog visibility, optional prefill values, and lifecycle callbacks.
 * @returns Modal wired to `POST /api/v1/developers`.
 */
export function CreateDeveloperDialog({
  open,
  initialName = "",
  initialEmail = "",
  onClose,
  onCreated,
}: CreateDeveloperDialogProps) {
  const createMutation = useCreateDeveloper();
  const [displayName, setDisplayName] = useState(initialName);
  const [role, setRole] = useState("Software Developer");
  const [color, setColor] = useState(DEVELOPER_COLOR_SWATCHES[0]);
  const [emailsInput, setEmailsInput] = useState(initialEmail);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(initialName);
      setRole("Software Developer");
      setColor(DEVELOPER_COLOR_SWATCHES[0]);
      setEmailsInput(initialEmail);
      setErrorMessage(null);
    }
  }, [open, initialName, initialEmail]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = displayName.trim();
    const trimmedRole = role.trim() || "Software Developer";
    if (!trimmedName) {
      setErrorMessage("Display name is required.");
      return;
    }

    setErrorMessage(null);
    try {
      const created = await createMutation.mutateAsync({
        display_name: trimmedName,
        role: trimmedRole,
        color,
        is_active: true,
        emails: parseEmailInput(emailsInput),
      });
      onCreated?.(created);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Could not create developer.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#4d15c9]" aria-hidden="true" />
            Add developer
          </DialogTitle>
          <DialogDescription>
            Create a developer profile and optionally map Git author emails to backfill historical
            commits.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex items-center gap-3 rounded-xl border border-[#eceef7] bg-[#f8f8fd] px-3.5 py-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold"
              style={{ backgroundColor: avatarTint(color), color }}
            >
              {deriveInitials(displayName || "New Developer")}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[#191c21]">
                {displayName.trim() || "Developer name"}
              </div>
              <div className="truncate text-xs text-[#5e5f6a]">
                {role.trim() || "Software Developer"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="create-dev-name"
                className="mb-1 block text-xs font-semibold text-[#191c21]"
              >
                Display name
              </label>
              <Input
                id="create-dev-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Alice Tan"
                required
              />
            </div>

            <div>
              <label
                htmlFor="create-dev-role"
                className="mb-1 block text-xs font-semibold text-[#191c21]"
              >
                Role
              </label>
              <Input
                id="create-dev-role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Software Developer"
              />
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#191c21]">Chart colour</span>
            <div className="flex flex-wrap items-center gap-2">
              {DEVELOPER_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Select colour ${swatch}`}
                  onClick={() => setColor(swatch)}
                  className="h-7 w-7 rounded-full transition-transform hover:scale-110"
                  style={{
                    backgroundColor: swatch,
                    boxShadow:
                      color.toLowerCase() === swatch.toLowerCase()
                        ? `0 0 0 2px var(--lowest), 0 0 0 4px ${swatch}`
                        : undefined,
                  }}
                />
              ))}
              <label className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-[#d6d7e4] bg-white px-2 py-1 text-[11px] font-mono text-[#5e5f6a]">
                <input
                  type="color"
                  aria-label="Custom developer colour"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                />
                {color}
              </label>
            </div>
          </div>

          <div>
            <label
              htmlFor="create-dev-emails"
              className="mb-1 block text-xs font-semibold text-[#191c21]"
            >
              Git author emails <span className="font-normal text-[#777886]">(optional)</span>
            </label>
            <textarea
              id="create-dev-emails"
              rows={2}
              value={emailsInput}
              onChange={(e) => setEmailsInput(e.target.value)}
              placeholder="alice@company.com, alice@users.noreply.gitlab.com"
              className="w-full rounded-lg border border-[#d6d7e4] bg-white px-3 py-2 text-xs text-[#191c21] placeholder:text-[#777886] focus:border-[#4d15c9] focus:ring-2 focus:ring-[#4d15c9]/15 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#777886]">
              Separate multiple email addresses with commas or new lines. Matching commits are
              mapped immediately.
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending} className="gap-1.5">
              {createMutation.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              Create developer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Props accepted by `EditDeveloperDialog`.
 */
export interface EditDeveloperDialogProps {
  /** Selected developer to edit, or `null` when closed. */
  developer: Developer | null;
  /** Callback invoked to close the dialog. */
  onClose: () => void;
}

/**
 * Admin modal to update developer metadata and manage mapped Git author email aliases.
 *
 * @param props - Target developer record and close handler.
 * @returns Modal wired to `PATCH /developers/{id}` and identity `POST`/`DELETE` endpoints.
 */
export function EditDeveloperDialog({ developer, onClose }: EditDeveloperDialogProps) {
  const updateMutation = useUpdateDeveloper();
  const addIdentityMutation = useAddDeveloperIdentity();
  const deleteIdentityMutation = useDeleteDeveloperIdentity();

  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState("");
  const [color, setColor] = useState(DEVELOPER_COLOR_SWATCHES[0]);
  const [isActive, setIsActive] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);

  const [newEmail, setNewEmail] = useState("");
  const [newGitlabUserId, setNewGitlabUserId] = useState("");
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [removingIdentityId, setRemovingIdentityId] = useState<string | null>(null);

  useEffect(() => {
    if (developer) {
      setDisplayName(developer.display_name);
      setRole(developer.role);
      setColor(developer.color);
      setIsActive(developer.is_active);
      setProfileError(null);
      setProfileSaved(false);
      setNewEmail("");
      setNewGitlabUserId("");
      setIdentityError(null);
    }
  }, [developer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!developer) {
      return;
    }
    const trimmedName = displayName.trim();
    const trimmedRole = role.trim() || "Software Developer";
    if (!trimmedName) {
      setProfileError("Display name is required.");
      return;
    }

    setProfileError(null);
    setProfileSaved(false);
    try {
      await updateMutation.mutateAsync({
        id: developer.id,
        payload: {
          display_name: trimmedName,
          role: trimmedRole,
          color,
          is_active: isActive,
        },
      });
      setProfileSaved(true);
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : "Could not update developer.");
    }
  }

  async function handleAddIdentity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!developer) {
      return;
    }
    const email = newEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      setIdentityError("Enter a valid Git author email address.");
      return;
    }

    let gitlabUserId: number | null = null;
    if (newGitlabUserId.trim()) {
      const parsed = Number.parseInt(newGitlabUserId.trim(), 10);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setIdentityError("GitLab user ID must be a positive integer.");
        return;
      }
      gitlabUserId = parsed;
    }

    setIdentityError(null);
    try {
      await addIdentityMutation.mutateAsync({
        developerId: developer.id,
        payload: { email, gitlab_user_id: gitlabUserId },
      });
      setNewEmail("");
      setNewGitlabUserId("");
    } catch (err) {
      setIdentityError(err instanceof ApiError ? err.message : "Could not add email alias.");
    }
  }

  async function handleRemoveIdentity(identityId: string) {
    if (!developer) {
      return;
    }
    setIdentityError(null);
    setRemovingIdentityId(identityId);
    try {
      await deleteIdentityMutation.mutateAsync({
        developerId: developer.id,
        identityId,
      });
    } catch (err) {
      setIdentityError(err instanceof ApiError ? err.message : "Could not remove email alias.");
    } finally {
      setRemovingIdentityId(null);
    }
  }

  return (
    <Dialog open={Boolean(developer)} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit developer &amp; identities</DialogTitle>
          <DialogDescription>
            Update profile settings or manage Git author email aliases for{" "}
            <span className="font-semibold text-[#191c21]">{developer?.display_name}</span>.
          </DialogDescription>
        </DialogHeader>

        {developer && (
          <div className="space-y-5">
            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div className="text-[11px] font-semibold tracking-wider text-[#777886] uppercase">
                Profile details
              </div>

              {profileError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
                >
                  {profileError}
                </div>
              )}

              {profileSaved && (
                <div className="rounded-lg border border-[#b7e4cf] bg-[#e9f8f0] px-3 py-2 text-xs font-medium text-[#0e6746]">
                  Profile changes saved.
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-dev-name"
                    className="mb-1 block text-xs font-semibold text-[#191c21]"
                  >
                    Display name
                  </label>
                  <Input
                    id="edit-dev-name"
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      setProfileSaved(false);
                    }}
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-dev-role"
                    className="mb-1 block text-xs font-semibold text-[#191c21]"
                  >
                    Role
                  </label>
                  <Input
                    id="edit-dev-role"
                    value={role}
                    onChange={(e) => {
                      setRole(e.target.value);
                      setProfileSaved(false);
                    }}
                  />
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#191c21]">
                  Chart colour
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {DEVELOPER_COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      aria-label={`Select colour ${swatch}`}
                      onClick={() => {
                        setColor(swatch);
                        setProfileSaved(false);
                      }}
                      className="h-6 w-6 rounded-full transition-transform hover:scale-110"
                      style={{
                        backgroundColor: swatch,
                        boxShadow:
                          color.toLowerCase() === swatch.toLowerCase()
                            ? `0 0 0 2px var(--lowest), 0 0 0 4px ${swatch}`
                            : undefined,
                      }}
                    />
                  ))}
                  <label className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-[#d6d7e4] bg-white px-2 py-1 font-mono text-[11px] text-[#5e5f6a]">
                    <input
                      type="color"
                      aria-label="Custom developer colour"
                      value={color}
                      onChange={(e) => {
                        setColor(e.target.value);
                        setProfileSaved(false);
                      }}
                      className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                    />
                    {color}
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#191c21]">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => {
                      setIsActive(e.target.checked);
                      setProfileSaved(false);
                    }}
                    className="h-4 w-4 rounded border-[#d6d7e4] text-[#4d15c9] focus:ring-[#4d15c9]"
                  />
                  Active in dashboard reports
                </label>

                <Button type="submit" size="sm" disabled={updateMutation.isPending} className="gap-1.5">
                  {updateMutation.isPending && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  )}
                  Save profile
                </Button>
              </div>
            </form>

            <div className="space-y-3 border-t border-[#eceef7] pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-[#777886] uppercase">
                  Mapped Git identities ({developer.identities.length})
                </span>
              </div>

              {identityError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
                >
                  {identityError}
                </div>
              )}

              {developer.identities.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#d6d7e4] bg-[#f8f8fd] px-3 py-2.5 text-xs text-[#5e5f6a]">
                  No Git author emails mapped yet. Add an email below to attribute commits to this
                  developer.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {developer.identities.map((identity) => {
                    const isRemoving = removingIdentityId === identity.id;
                    return (
                      <li
                        key={identity.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#eceef7] bg-[#f8f8fd] px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-[#777886]" aria-hidden="true" />
                          <span className="truncate font-mono text-[#191c21]">
                            {identity.email_normalized}
                          </span>
                          {identity.gitlab_user_id !== null && (
                            <span className="shrink-0 rounded bg-[#eceef7] px-1.5 py-0.5 font-mono text-[10px] text-[#5e5f6a]">
                              GitLab #{identity.gitlab_user_id}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isRemoving}
                          aria-label={`Remove identity ${identity.email_normalized}`}
                          onClick={() => void handleRemoveIdentity(identity.id)}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#777886] transition-colors hover:bg-[#ffdad6]/70 hover:text-[#93000a] disabled:opacity-50"
                        >
                          {isRemoving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <form onSubmit={handleAddIdentity} className="space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    type="email"
                    aria-label="New Git author email"
                    placeholder="Add Git author email (e.g. dev@company.com)"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="flex-1"
                  />
                  <Input
                    type="number"
                    min={1}
                    aria-label="Optional GitLab user ID"
                    placeholder="GitLab ID"
                    value={newGitlabUserId}
                    onChange={(e) => setNewGitlabUserId(e.target.value)}
                    className="w-full sm:w-28"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={addIdentityMutation.isPending}
                    className="shrink-0 gap-1"
                  >
                    {addIdentityMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Add email
                  </Button>
                </div>
                <p className="text-[11px] text-[#777886]">
                  Adding an email remaps matching historical commits. Removing an email unlinks its
                  commits until reassigned.
                </p>
              </form>
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" onClick={onClose}>
                Done
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Props accepted by `DeleteDeveloperDialog`.
 */
export interface DeleteDeveloperDialogProps {
  /** Selected developer pending deletion, or `null` when closed. */
  developer: Developer | null;
  /** Callback invoked to close the dialog. */
  onClose: () => void;
  /** Optional callback invoked after deletion completes. */
  onDeleted?: () => void;
}

/**
 * Two-step confirmation dialog for `DELETE /api/v1/developers/{developer_id}` supporting
 * HTTP `409` conflict escalation to `?force=true` when commits are linked.
 *
 * @param props - Target developer, close handler, and optional completion callback.
 * @returns Confirmation dialog with safe force-delete escalation.
 */
export function DeleteDeveloperDialog({
  developer,
  onClose,
  onDeleted,
}: DeleteDeveloperDialogProps) {
  const deleteMutation = useDeleteDeveloper();
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setConflictMessage(null);
    setErrorMessage(null);
  }, [developer?.id]);

  async function handleConfirmDelete(force: boolean) {
    if (!developer) {
      return;
    }
    setErrorMessage(null);
    try {
      await deleteMutation.mutateAsync({ id: developer.id, force });
      onDeleted?.();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && !force) {
        setConflictMessage(err.message);
      } else {
        setErrorMessage(err instanceof ApiError ? err.message : "Could not delete developer.");
      }
    }
  }

  return (
    <Dialog open={Boolean(developer)} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#93000a]">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete developer
          </DialogTitle>
          <DialogDescription>
            Remove <span className="font-semibold text-[#191c21]">{developer?.display_name}</span>{" "}
            and all mapped Git email aliases.
          </DialogDescription>
        </DialogHeader>

        {conflictMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-3.5 py-3 text-xs text-[#93000a]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">Commits are still attributed to this developer.</p>
              <p>{conflictMessage}</p>
              <p>
                Force deleting will keep all commits in the database but mark them as unmapped so
                they can be reassigned later.
              </p>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
          >
            {errorMessage}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {conflictMessage ? (
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => void handleConfirmDelete(true)}
              className="gap-1.5"
            >
              {deleteMutation.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              Unlink commits &amp; force delete
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => void handleConfirmDelete(false)}
              className="gap-1.5"
            >
              {deleteMutation.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              Delete developer
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
