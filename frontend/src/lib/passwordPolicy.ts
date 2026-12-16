export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 16;

const PASSWORD_POLICY_RE = /^(?=.*[A-Za-z])(?=.*\d)[\x21-\x7E]{8,16}$/;

export const PASSWORD_POLICY_HINT =
  "Must be 8–16 characters with at least one letter and one number (symbols allowed, no spaces).";

/**
 * Validate a new password against the 8-16 character policy (letters, digits, optional symbols, no spaces).
 *
 * @param password - Candidate password string.
 * @returns Human-readable validation error message, or `null` when valid.
 */
export function validatePasswordPolicy(password: string): string | null {
  if (!PASSWORD_POLICY_RE.test(password)) {
    return "Password must be 8–16 characters and include at least one letter and one number (symbols allowed, no spaces).";
  }
  return null;
}
