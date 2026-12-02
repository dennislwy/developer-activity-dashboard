import type { InputHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/**
 * Styled text input matching the dashboard control surface and focus ring.
 *
 * @param props - Standard HTML input attributes.
 * @returns Styled input element.
 */
export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-lg border border-[var(--control-border)] bg-[var(--control-surface)] px-3 text-sm text-[var(--on-surface)] placeholder:text-[var(--outline)] transition-colors hover:bg-[var(--control-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--primary)] disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}
