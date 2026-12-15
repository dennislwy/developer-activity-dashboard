import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merges conditional class names and resolves conflicting Tailwind utility classes.
 *
 * @param inputs - Class values or conditional class expressions to merge.
 * @returns Combined class string with Tailwind conflicts resolved.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const numberFormatter = new Intl.NumberFormat("en-MY");

/**
 * Formats an integer count using locale-grouped thousands separators.
 *
 * @param value - Numeric count to format.
 * @returns Formatted integer string (for example, `1,250`).
 */
export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

/**
 * Computes a rounded whole-number contribution percentage from a backend float or ratio.
 *
 * @param percent - Contribution percentage returned by the API (`0` to `100`).
 * @returns Nearest whole percentage integer, clamped to `0` when non-finite.
 */
export function roundPercent(percent: number): number {
  if (!Number.isFinite(percent) || percent <= 0) {
    return 0;
  }
  return Math.round(percent);
}

/**
 * Formats a contribution percentage with one decimal place (for example, `0.1` or `100.0`).
 *
 * @param percent - Contribution percentage returned by the API (`0` to `100`).
 * @returns Fixed one-decimal string clamped to `0.0` when non-finite or non-positive.
 */
export function formatPercent(percent: number): string {
  if (!Number.isFinite(percent) || percent <= 0) {
    return "0.0";
  }
  return (Math.round(percent * 10) / 10).toFixed(1);
}

/**
 * Derives one- or two-character uppercase initials from a display name.
 *
 * @param name - Full display name.
 * @returns Uppercase initials fallback (`?` when empty).
 */
export function deriveInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].charAt(0).toUpperCase();
  }
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

/**
 * Computes a light tint hex background for a developer avatar when none is provided.
 *
 * @param color - Hex accent colour (`#RRGGBB`).
 * @returns Translucent tint CSS value compatible with modern browsers.
 */
export function avatarTint(color: string, explicitBg?: string | null): string {
  if (explicitBg) {
    return explicitBg;
  }
  return `color-mix(in srgb, ${color} 20%, var(--lowest))`;
}

/**
 * Detects the browser's current IANA timezone identifier (for example, `Asia/Kuala_Lumpur` or `UTC`).
 *
 * @returns Resolved IANA timezone name, falling back to `UTC` if unavailable.
 */
export function getBrowserTimeZone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && resolved.trim()) {
      return resolved;
    }
  } catch {
    // Fall back to UTC when browser Intl timezone detection is unavailable.
  }
  return "UTC";
}

/**
 * Formats an ISO UTC timestamp in the target IANA timezone into readable date and time parts.
 *
 * @param iso - ISO-8601 UTC timestamp string, or `null`/`undefined` when absent.
 * @param timeZone - IANA timezone identifier (defaults to the user's browser timezone).
 * @returns Formatted `date` (`fullDate` alias), `shortDate`, `fullDate`, and 24-hour `time` strings.
 */
export function formatTimestampParts(
  iso: string | null | undefined,
  timeZone = getBrowserTimeZone(),
): { date: string; shortDate: string; fullDate: string; time: string } {
  if (!iso) {
    return { date: "—", shortDate: "—", fullDate: "—", time: "" };
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { date: "—", shortDate: "—", fullDate: "—", time: "" };
  }
  const shortDate = new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    timeZone,
  }).format(parsed);
  const fullDate = new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(parsed);
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(parsed);
  return { date: fullDate, shortDate, fullDate, time };
}

/**
 * Splits a long category label (including dotted repository names) into compact lines
 * so horizontal X-axis ticks do not collide beneath adjacent bars.
 *
 * @param label - Full category label (project or developer name).
 * @param maxCharsPerLine - Maximum character count per rendered line (defaults to `17`).
 * @param maxLines - Maximum number of stacked lines before truncating with an ellipsis (defaults to `3`).
 * @returns Array of 1 to `maxLines` lines fitting within the column slot.
 */
export function wrapAxisLabel(
  label: string,
  maxCharsPerLine = 17,
  maxLines = 3,
): string[] {
  const trimmed = label.trim();
  if (trimmed.length <= maxCharsPerLine) {
    return [trimmed];
  }

  // Split on natural separator boundaries while keeping punctuation attached to its preceding token.
  const tokens = trimmed.match(/[^.\-_/ ]+[.\-_/ ]*/g) ?? [trimmed];
  const lines: string[] = [];
  let current = "";
  let overflowed = false;

  for (const rawToken of tokens) {
    const token = rawToken.trimEnd();
    const joiner = current && !/[.\-_/\s]$/.test(current) ? " " : "";
    const candidate = `${current}${joiner}${token}`;

    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
      continue;
    }

    if (current) {
      if (lines.length === maxLines - 1) {
        overflowed = true;
        break;
      }
      lines.push(current);
      current = "";
    }

    if (token.length <= maxCharsPerLine) {
      current = token;
    } else if (lines.length === maxLines - 1) {
      current = `${token.slice(0, Math.max(1, maxCharsPerLine - 1))}…`;
      overflowed = true;
      break;
    } else {
      lines.push(`${token.slice(0, Math.max(1, maxCharsPerLine - 1))}…`);
    }
  }

  if (current) {
    lines.push(current);
  }

  if (overflowed && lines.length > 0) {
    const lastIdx = lines.length - 1;
    const lastLine = lines[lastIdx];
    if (!lastLine.endsWith("…")) {
      lines[lastIdx] =
        lastLine.length >= maxCharsPerLine
          ? `${lastLine.slice(0, Math.max(1, maxCharsPerLine - 1))}…`
          : `${lastLine}…`;
    }
  }

  return lines.slice(0, maxLines);
}
