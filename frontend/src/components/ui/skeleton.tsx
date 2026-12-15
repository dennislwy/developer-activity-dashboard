import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/**
 * Animated loading placeholder block used while API queries resolve.
 *
 * @param props - Standard div attributes for sizing and spacing.
 * @returns Pulsing skeleton surface.
 */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-lg bg-[var(--container)]", className)}
      {...props}
    />
  );
}
