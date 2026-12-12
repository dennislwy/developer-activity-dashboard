import type { SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Props accepted by `Select`.
 */
export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Optional classes applied to the outer relative wrapper container. */
  containerClassName?: string;
  /** Optional classes applied to the custom dropdown chevron icon. */
  chevronClassName?: string;
}

/**
 * Styled native `<select>` with `appearance-none` and a consistently inset custom chevron icon.
 *
 * @param props - Standard `<select>` attributes plus optional wrapper and chevron classes.
 * @returns Accessible styled select control with comfortable right-side chevron clearance.
 */
export function Select({
  className,
  containerClassName,
  chevronClassName,
  children,
  ...props
}: SelectProps) {
  return (
    <div className={cn("relative", containerClassName)}>
      <select
        className={cn(
          "h-9 w-full appearance-none rounded-lg border border-[#d6d7e4] bg-white pr-9 pl-3 text-xs text-[#191c21] transition-colors focus:border-[#4d15c9] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#f8f8fd] disabled:text-[#777886] disabled:opacity-60",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className={cn(
          "pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#777886]",
          chevronClassName,
        )}
        aria-hidden="true"
      />
    </div>
  );
}
