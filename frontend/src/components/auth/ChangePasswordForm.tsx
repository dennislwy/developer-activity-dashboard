import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { ApiError, apiRequest } from "@/lib/api";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_HINT,
  validatePasswordPolicy,
} from "@/lib/passwordPolicy";
import type { ChangePasswordResponse } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Props accepted by `ChangePasswordForm`.
 */
export interface ChangePasswordFormProps {
  /** Callback invoked after the password updates cleanly. */
  onSuccess: () => void;
  /** Optional cancel callback rendering a Cancel button when provided. */
  onCancel?: () => void;
  /** Optional custom label for the cancel button. */
  cancelLabel?: string;
  /** Optional custom label for the submit button. */
  submitLabel?: string;
  /** Optional label override for the current-password input. */
  currentPasswordLabel?: string;
  /** Optional secondary footer action rendered on the left (for example, Sign out). */
  secondaryAction?: ReactNode;
  /** Optional callback notifying parent dialogs when a submission is in flight. */
  onBusyChange?: (busy: boolean) => void;
}

interface PasswordVisibilityInputProps {
  id: string;
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  visible: boolean;
  onToggleVisible: () => void;
  showLabel: string;
  hideLabel: string;
  minLength?: number;
  maxLength?: number;
}

function PasswordVisibilityInput({
  id,
  autoComplete,
  value,
  onChange,
  disabled,
  visible,
  onToggleVisible,
  showLabel,
  hideLabel,
  minLength,
  maxLength,
}: PasswordVisibilityInputProps) {
  const toggleLabel = visible ? hideLabel : showLabel;
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        minLength={minLength}
        maxLength={maxLength}
        className="pr-10"
        required
      />
      <button
        type="button"
        onClick={onToggleVisible}
        disabled={disabled}
        aria-label={toggleLabel}
        aria-pressed={visible}
        title={toggleLabel}
        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[#777886] transition-colors hover:bg-[#f2f3ff] hover:text-[#4d15c9] disabled:pointer-events-none disabled:opacity-50"
      >
        {visible ? (
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

/**
 * Reusable password-change form enforcing the 8-16 character password policy and calling
 * `POST /api/v1/me/password`.
 *
 * @param props - Lifecycle callbacks and button/label customization.
 * @returns Form with current, new, and confirmation password inputs.
 */
export function ChangePasswordForm({
  onSuccess,
  onCancel,
  cancelLabel = "Cancel",
  submitLabel = "Update password",
  currentPasswordLabel = "Current password",
  secondaryAction,
  onBusyChange,
}: ChangePasswordFormProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      onBusyChange?.(false);
    };
  }, [onBusyChange]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentPassword) {
      setErrorMessage("Enter your current password.");
      return;
    }
    const policyError = validatePasswordPolicy(newPassword);
    if (policyError) {
      setErrorMessage(policyError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage("New password and confirmation do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMessage("New password must be different from your current password.");
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    onBusyChange?.(true);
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
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      onBusyChange?.(false);
      onSuccess();
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Could not update password.");
    } finally {
      setSubmitting(false);
      onBusyChange?.(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
        >
          {errorMessage}
        </div>
      )}

      <div>
        <label
          htmlFor="change-current-password"
          className="mb-1 block text-xs font-semibold text-[#191c21]"
        >
          {currentPasswordLabel}
        </label>
        <PasswordVisibilityInput
          id="change-current-password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={setCurrentPassword}
          disabled={submitting}
          visible={showCurrentPassword}
          onToggleVisible={() => setShowCurrentPassword((prev) => !prev)}
          showLabel="Show current password"
          hideLabel="Hide current password"
        />
      </div>

      <div>
        <label
          htmlFor="change-new-password"
          className="mb-1 block text-xs font-semibold text-[#191c21]"
        >
          New password
        </label>
        <PasswordVisibilityInput
          id="change-new-password"
          autoComplete="new-password"
          value={newPassword}
          onChange={setNewPassword}
          disabled={submitting}
          visible={showNewPassword}
          onToggleVisible={() => setShowNewPassword((prev) => !prev)}
          showLabel="Show new password"
          hideLabel="Hide new password"
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
        />
        <p className="mt-1 text-[11px] text-[#777886]">{PASSWORD_POLICY_HINT}</p>
      </div>

      <div>
        <label
          htmlFor="change-confirm-password"
          className="mb-1 block text-xs font-semibold text-[#191c21]"
        >
          Confirm new password
        </label>
        <PasswordVisibilityInput
          id="change-confirm-password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          disabled={submitting}
          visible={showConfirmPassword}
          onToggleVisible={() => setShowConfirmPassword((prev) => !prev)}
          showLabel="Show confirm new password"
          hideLabel="Hide confirm new password"
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
        />
      </div>

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-end">
        {secondaryAction && <div className="sm:mr-auto">{secondaryAction}</div>}
        {onCancel && (
          <Button type="button" variant="secondary" disabled={submitting} onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
        <Button type="submit" disabled={submitting} className="gap-1.5">
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
