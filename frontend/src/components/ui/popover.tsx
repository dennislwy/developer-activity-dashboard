import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils";

/**
 * Root popover container managing open state and dismiss interactions.
 */
export const Popover = PopoverPrimitive.Root;

/**
 * Trigger button that anchors and toggles a popover.
 */
export const PopoverTrigger = PopoverPrimitive.Trigger;

/**
 * Floating popover panel styled to match the dashboard dropdown menus.
 *
 * @param props - Radix PopoverContent props.
 * @returns Portal-mounted popover surface.
 */
export function PopoverContent({
  className,
  align = "start",
  sideOffset = 8,
  ...props
}: ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "z-50 rounded-xl border border-[var(--border-subtle)] bg-white p-2 text-[var(--on-surface)] shadow-[0_12px_40px_rgba(31,0,95,0.14)] focus:outline-none",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
