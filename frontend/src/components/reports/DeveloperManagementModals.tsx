import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertTriangle,
  GitBranch,
  Loader2,
  Mail,
  Plus,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { deriveInitials } from "@/lib/utils";
import {
  useAddDeveloperIdentity,
  useCreateDeveloper,
  useDeleteDeveloper,
  useDeleteDeveloperIdentity,
  useImportDeveloperGitLabAvatar,
  useRemoveDeveloperAvatar,
  useUpdateDeveloper,
  useUploadDeveloperAvatar,
} from "@/hooks/useDevelopersAdmin";
import type { Developer } from "@/types/api";
import { DeveloperAvatar } from "@/components/reports/DeveloperAvatar";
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

const DEVELOPER_COLOR_SWATCHES: ReadonlyArray<{ hex: string; label: string }> = [
  // Okabe-Ito & Paul Tol color-blind-friendly qualitative palette
  { hex: "#0072b2", label: "Ocean Blue" },
  { hex: "#e69f00", label: "Amber Gold" },
  { hex: "#009e73", label: "Bluish Green" },
  { hex: "#d55e00", label: "Vermilion" },
  { hex: "#cc79a7", label: "Rose Magenta" },
  { hex: "#56b4e9", label: "Sky Blue" },
  { hex: "#4d15c9", label: "Indigo Violet" },
  { hex: "#882255", label: "Wine" },
  { hex: "#332288", label: "Deep Indigo" },
  { hex: "#117733", label: "Forest Green" },
  { hex: "#44aa99", label: "Teal" },
  { hex: "#ddcc77", label: "Warm Sand" },
  { hex: "#aa4499", label: "Plum" },
  { hex: "#ee6677", label: "Coral Rose" },
  { hex: "#6699cc", label: "Steel Blue" },
  { hex: "#666666", label: "Slate Grey" },
];

const MAX_AVATAR_BYTES = 200 * 1024;
const ALLOWED_AVATAR_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read image file."));
      }
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_AVATAR_MIME_TYPES.has(file.type.toLowerCase())) {
    return "Unsupported image format. Please choose a PNG, JPG, WebP, or GIF image.";
  }
  if (file.size === 0) {
    return "Selected image file is empty.";
  }
  if (file.size > MAX_AVATAR_BYTES) {
    const sizeKb = Math.ceil(file.size / 1024);
    return `Image is ${sizeKb} KB. Maximum file size allowed is 200 KB.`;
  }
  return null;
}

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
  const uploadAvatarMutation = useUploadDeveloperAvatar();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [displayName, setDisplayName] = useState(initialName);
  const [role, setRole] = useState("Software Developer");
  const [color, setColor] = useState(DEVELOPER_COLOR_SWATCHES[0].hex);
  const [emailsInput, setEmailsInput] = useState(initialEmail);
  const [pendingAvatarDataUrl, setPendingAvatarDataUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(initialName);
      setRole("Software Developer");
      setColor(DEVELOPER_COLOR_SWATCHES[0].hex);
      setEmailsInput(initialEmail);
      setPendingAvatarDataUrl(null);
      setErrorMessage(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }, [open, initialName, initialEmail]);

  async function handleSelectAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    const validationError = validateAvatarFile(file);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    setErrorMessage(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setPendingAvatarDataUrl(dataUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not read selected image.");
    }
  }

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
      let created = await createMutation.mutateAsync({
        display_name: trimmedName,
        role: trimmedRole,
        color,
        is_active: true,
        emails: parseEmailInput(emailsInput),
      });
      if (pendingAvatarDataUrl) {
        created = await uploadAvatarMutation.mutateAsync({
          developerId: created.id,
          payload: { image_data: pendingAvatarDataUrl },
        });
      }
      onCreated?.(created);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Could not create developer.");
    }
  }

  const isSubmitting = createMutation.isPending || uploadAvatarMutation.isPending;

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

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eceef7] bg-[#f8f8fd] px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <DeveloperAvatar
                name={displayName.trim() || "New Developer"}
                initials={deriveInitials(displayName || "New Developer")}
                color={color}
                avatarUrl={pendingAvatarDataUrl}
                className="h-12 w-12 text-sm"
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#191c21]">
                  {displayName.trim() || "Developer name"}
                </div>
                <div className="truncate text-xs text-[#5e5f6a]">
                  {role.trim() || "Software Developer"}
                </div>
                <div className="mt-0.5 text-[11px] text-[#777886]">
                  Ideal: 192 × 192 px · Max 200 KB
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                aria-label="Upload developer avatar image"
                onChange={(e) => void handleSelectAvatar(e)}
                className="hidden"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 gap-1 px-2.5 text-xs"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {pendingAvatarDataUrl ? "Change" : "Upload"}
              </Button>
              {pendingAvatarDataUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPendingAvatarDataUrl(null)}
                  className="h-8 px-2 text-xs text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]"
                >
                  Remove
                </Button>
              )}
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
                  key={swatch.hex}
                  type="button"
                  title={`${swatch.label} (${swatch.hex})`}
                  aria-label={`Select colour ${swatch.label} (${swatch.hex})`}
                  onClick={() => setColor(swatch.hex)}
                  className="h-7 w-7 rounded-full transition-transform hover:scale-110"
                  style={{
                    backgroundColor: swatch.hex,
                    boxShadow:
                      color.toLowerCase() === swatch.hex.toLowerCase()
                        ? `0 0 0 2px var(--lowest), 0 0 0 4px ${swatch.hex}`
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
            <Button type="submit" disabled={isSubmitting} className="gap-1.5">
              {isSubmitting && (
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
  /** Optional callback invoked after the developer is deleted. */
  onDeleted?: () => void;
}

/**
 * Admin modal to update developer metadata and manage mapped Git author email aliases.
 *
 * @param props - Target developer record and close handler.
 * @returns Modal wired to `PATCH /developers/{id}`, `DELETE /developers/{id}`, and identity endpoints.
 */
export function EditDeveloperDialog({ developer, onClose, onDeleted }: EditDeveloperDialogProps) {
  const updateMutation = useUpdateDeveloper();
  const deleteMutation = useDeleteDeveloper();
  const uploadAvatarMutation = useUploadDeveloperAvatar();
  const removeAvatarMutation = useRemoveDeveloperAvatar();
  const importGitLabAvatarMutation = useImportDeveloperGitLabAvatar();
  const addIdentityMutation = useAddDeveloperIdentity();
  const deleteIdentityMutation = useDeleteDeveloperIdentity();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState("");
  const [color, setColor] = useState(DEVELOPER_COLOR_SWATCHES[0].hex);
  const [isActive, setIsActive] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState("");
  const [newGitlabUserId, setNewGitlabUserId] = useState("");
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [removingIdentityId, setRemovingIdentityId] = useState<string | null>(null);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteConflictMessage, setDeleteConflictMessage] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (developer) {
      setDisplayName(developer.display_name);
      setRole(developer.role);
      setColor(developer.color);
      setIsActive(developer.is_active);
      setProfileError(null);
      setAvatarError(null);
      setAvatarNotice(null);
      setNewEmail("");
      setNewGitlabUserId("");
      setIdentityError(null);
      setConfirmingDelete(false);
      setDeleteConflictMessage(null);
      setDeleteError(null);
    }
  }, [developer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleAvatarFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !developer) {
      return;
    }

    const validationError = validateAvatarFile(file);
    if (validationError) {
      setAvatarError(validationError);
      setAvatarNotice(null);
      return;
    }

    setAvatarError(null);
    setAvatarNotice(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await uploadAvatarMutation.mutateAsync({
        developerId: developer.id,
        payload: { image_data: dataUrl },
      });
      setAvatarNotice("Avatar image updated.");
    } catch (err) {
      setAvatarError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Could not upload avatar image.",
      );
    }
  }

  async function handleRemoveAvatar() {
    if (!developer) {
      return;
    }
    setAvatarError(null);
    setAvatarNotice(null);
    try {
      await removeAvatarMutation.mutateAsync({ developerId: developer.id });
      setAvatarNotice("Avatar image removed. Using initials.");
    } catch (err) {
      setAvatarError(err instanceof ApiError ? err.message : "Could not remove avatar image.");
    }
  }

  async function handleImportGitLabAvatar() {
    if (!developer) {
      return;
    }
    setAvatarError(null);
    setAvatarNotice(null);
    try {
      await importGitLabAvatarMutation.mutateAsync({ developerId: developer.id });
      setAvatarNotice("Avatar imported from GitLab.");
    } catch (err) {
      setAvatarError(
        err instanceof ApiError ? err.message : "Could not import avatar from GitLab.",
      );
    }
  }

  const avatarBusy =
    uploadAvatarMutation.isPending ||
    removeAvatarMutation.isPending ||
    importGitLabAvatarMutation.isPending;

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

    const hasProfileChanges =
      trimmedName !== developer.display_name ||
      trimmedRole !== developer.role ||
      color.toLowerCase() !== developer.color.toLowerCase() ||
      isActive !== developer.is_active;

    if (!hasProfileChanges) {
      onClose();
      return;
    }

    setProfileError(null);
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
      onClose();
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

  async function handleConfirmDelete(force: boolean) {
    if (!developer) {
      return;
    }
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync({ id: developer.id, force });
      onDeleted?.();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && !force) {
        setDeleteConflictMessage(err.message);
      } else {
        setDeleteError(err instanceof ApiError ? err.message : "Could not delete developer.");
      }
    }
  }

  return (
    <Dialog
      open={Boolean(developer)}
      onOpenChange={(nextOpen) => !nextOpen && !deleteMutation.isPending && onClose()}
    >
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
            <div className="space-y-2.5 rounded-xl border border-[#eceef7] bg-[#f8f8fd] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <DeveloperAvatar
                    name={displayName.trim() || developer.display_name}
                    initials={deriveInitials(displayName.trim() || developer.display_name)}
                    color={color}
                    avatarUrl={developer.avatar_url}
                    className="h-14 w-14 text-base"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#191c21]">Avatar image</div>
                    <p className="mt-0.5 text-[11px] text-[#5e5f6a]">
                      Ideal size: 192 × 192 px · Max file size: 200 KB (PNG, JPG, WebP, GIF).
                    </p>
                    <p className="text-[11px] text-[#777886]">
                      Falls back to initials when no image is set.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    aria-label="Upload avatar image"
                    onChange={(e) => void handleAvatarFileChange(e)}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={avatarBusy}
                    onClick={() => avatarInputRef.current?.click()}
                    className="h-8 gap-1.5 px-3 text-xs"
                  >
                    {uploadAvatarMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {developer.avatar_url ? "Change image" : "Upload image"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={avatarBusy || developer.identities.length === 0}
                    title={
                      developer.identities.length === 0
                        ? "Add at least one Git email alias to import from GitLab"
                        : "Fetch this developer's avatar from GitLab"
                    }
                    onClick={() => void handleImportGitLabAvatar()}
                    className="h-8 gap-1.5 px-3 text-xs"
                  >
                    {importGitLabAvatarMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Use GitLab avatar
                  </Button>
                  {developer.avatar_url && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={avatarBusy}
                      onClick={() => void handleRemoveAvatar()}
                      className="h-8 gap-1 px-2.5 text-xs text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]"
                    >
                      {removeAvatarMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Remove image
                    </Button>
                  )}
                </div>
              </div>

              {avatarError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
                >
                  {avatarError}
                </div>
              )}

              {avatarNotice && (
                <div className="rounded-lg border border-[#b7e4cf] bg-[#e9f8f0] px-3 py-2 text-xs font-medium text-[#0e6746]">
                  {avatarNotice}
                </div>
              )}
            </div>

            <form
              id="edit-developer-profile-form"
              onSubmit={handleSaveProfile}
              className="space-y-3.5"
            >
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
                    onChange={(e) => setDisplayName(e.target.value)}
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
                    onChange={(e) => setRole(e.target.value)}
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
                      key={swatch.hex}
                      type="button"
                      title={`${swatch.label} (${swatch.hex})`}
                      aria-label={`Select colour ${swatch.label} (${swatch.hex})`}
                      onClick={() => setColor(swatch.hex)}
                      className="h-6 w-6 rounded-full transition-transform hover:scale-110"
                      style={{
                        backgroundColor: swatch.hex,
                        boxShadow:
                          color.toLowerCase() === swatch.hex.toLowerCase()
                            ? `0 0 0 2px var(--lowest), 0 0 0 4px ${swatch.hex}`
                            : undefined,
                      }}
                    />
                  ))}
                  <label className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-[#d6d7e4] bg-white px-2 py-1 font-mono text-[11px] text-[#5e5f6a]">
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

              <div className="pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#191c21]">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 rounded border-[#d6d7e4] text-[#4d15c9] focus:ring-[#4d15c9]"
                  />
                  Active in dashboard reports
                </label>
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

            {confirmingDelete && (
              <div
                role="alert"
                className="space-y-2.5 rounded-xl border border-[#f5c2be] bg-[#fff7f6] p-3.5 text-xs text-[#93000a]"
              >
                <div className="flex items-start gap-2.5">
                  {deleteConflictMessage ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Trash2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <div className="space-y-1">
                    {deleteConflictMessage ? (
                      <>
                        <p className="font-semibold">
                          Commits are still attributed to this developer.
                        </p>
                        <p>{deleteConflictMessage}</p>
                        <p>
                          Force deleting will keep all commits in the database but mark them as
                          unmapped so they can be reassigned later.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold">
                          Delete {developer.display_name}?
                        </p>
                        <p>
                          This removes the developer profile and all mapped Git email aliases.
                        </p>
                      </>
                    )}
                  </div>
                </div>

                {deleteError && (
                  <div className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]">
                    {deleteError}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-0.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={deleteMutation.isPending}
                    onClick={() => {
                      setConfirmingDelete(false);
                      setDeleteConflictMessage(null);
                      setDeleteError(null);
                    }}
                    className="h-8 text-xs"
                  >
                    Keep developer
                  </Button>
                  {deleteConflictMessage ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deleteMutation.isPending}
                      onClick={() => void handleConfirmDelete(true)}
                      className="h-8 gap-1.5 text-xs"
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
                      size="sm"
                      disabled={deleteMutation.isPending}
                      onClick={() => void handleConfirmDelete(false)}
                      className="h-8 gap-1.5 text-xs"
                    >
                      {deleteMutation.isPending && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Confirm delete
                    </Button>
                  )}
                </div>
              </div>
            )}

            <DialogFooter className="sm:items-center">
              {!confirmingDelete && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={deleteMutation.isPending || updateMutation.isPending}
                  onClick={() => {
                    setConfirmingDelete(true);
                    setDeleteConflictMessage(null);
                    setDeleteError(null);
                  }}
                  className="gap-1.5 text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a] sm:mr-auto"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete developer
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                disabled={deleteMutation.isPending}
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="edit-developer-profile-form"
                disabled={updateMutation.isPending || deleteMutation.isPending}
                className="gap-1.5"
              >
                {updateMutation.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                Save changes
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
