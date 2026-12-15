import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:opacity-45",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--primary)] text-white hover:bg-[var(--primary-container)]",
        primary:
          "bg-[var(--primary)] text-white hover:bg-[var(--primary-container)]",
        secondary:
          "border border-[var(--border-subtle)] bg-[var(--lowest)] text-[var(--on-surface)] hover:bg-[var(--control-surface)]",
        outline:
          "border border-[var(--border-subtle)] bg-[var(--lowest)] text-[var(--on-surface)] hover:bg-[var(--control-surface)]",
        ghost:
          "bg-transparent text-[var(--on-primary-fixed-variant)] hover:bg-[var(--primary-fixed)]",
        danger:
          "bg-[var(--error-container)] text-[var(--on-error-container)] hover:opacity-90",
        destructive:
          "bg-[#ba1a1a] text-white hover:bg-[#93000a]",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-8 px-3 text-[13px]",
        icon: "h-10 w-10 p-0",
        iconSm: "h-8 w-8 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/**
 * Props accepted by the shadcn/ui `Button` primitive.
 */
export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Renders the button styles onto its child element via Radix `Slot`. */
  asChild?: boolean;
}

/**
 * Styled button primitive supporting primary, tonal, outline, ghost, and danger variants.
 *
 * @param props - Button attributes and visual variant options.
 * @returns Rendered button element.
 */
export function Button({
  className,
  variant,
  size,
  asChild = false,
  type = "button",
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
