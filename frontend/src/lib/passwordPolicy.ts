export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 16;

const PASSWORD_ALNUM_RE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{8,16}$/;

export const PASSWORD_POLICY_HINT =
  "Must be 8–16 alphanumeric characters with at least one letter and one number.";

/**
 * Validate a new password against the 8-16 character alphanumeric policy.
 *
 * @param password - Candidate password string.
 * @returns Human-readable validation error message, or `null` when valid.
 */
export function validatePasswordPolicy(password: string): string | null {
  if (!PASSWORD_ALNUM_RE.test(password)) {
    return "Password must be 8–16 alphanumeric characters and include at least one letter and one number.";
  }
  return null;
}
