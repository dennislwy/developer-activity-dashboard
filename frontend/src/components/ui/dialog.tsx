import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ComponentPropsWithoutRef, HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/**
 * Root modal dialog primitive from Radix UI.
 */
export const Dialog = DialogPrimitive.Root;

/**
 * Trigger element that opens a modal dialog.
 */
export const DialogTrigger = DialogPrimitive.Trigger;

/**
 * Portal mounting dialog overlay and content at document body level.
 */
export const DialogPortal = DialogPrimitive.Portal;

/**
 * Element that closes the nearest open dialog.
 */
export const DialogClose = DialogPrimitive.Close;

/**
 * Dimmed backdrop rendered behind open modal dialogs.
 *
 * @param props - Radix DialogOverlay props.
 * @returns Styled modal backdrop element.
 */
export function DialogOverlay({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-50 bg-[#1f005f]/35 dark:bg-black/65 backdrop-blur-[1px] data-[state=open]:animate-in data-[state=closed]:animate-out",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Props for `DialogContent`.
 */
export interface DialogContentProps
  extends ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  /** Hides the built-in top-right close button when a custom header provides one. */
  hideCloseButton?: boolean;
}

/**
 * Centered modal card surface with accessible focus trapping and Escape handling.
 *
 * @param props - Radix DialogContent props and optional close button toggle.
 * @returns Rendered dialog container inside a portal.
 */
export function DialogContent({
  className,
  children,
  hideCloseButton = false,
  ...props
}: DialogContentProps) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 flex max-h-[88vh] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--lowest)] p-6 shadow-[var(--popover-shadow)] focus:outline-none",
          className,
        )}
        {...props}
      >
        {children}
        {!hideCloseButton && (
          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-md text-[var(--on-primary-fixed-variant)] hover:bg-[var(--primary-fixed)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
          >
            <X className="h-4 w-4" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

/**
 * Accessible heading row inside a modal dialog.
 *
 * @param props - Standard div attributes.
 * @returns Header layout container.
 */
export function DialogHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1 pr-8", className)} {...props} />;
}

/**
 * Accessible dialog title bound to `aria-labelledby`.
 *
 * @param props - Radix DialogTitle props.
 * @returns Styled dialog heading.
 */
export function DialogTitle({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn("m-0 text-xl font-semibold text-[var(--on-surface)]", className)}
      {...props}
    />
  );
}

/**
 * Secondary descriptive text bound to `aria-describedby`.
 *
 * @param props - Radix DialogDescription props.
 * @returns Styled subtitle text.
 */
export function DialogDescription({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("m-0 text-[13px] text-[var(--on-surface-variant)]", className)}
      {...props}
    />
  );
}

/**
 * Action footer row aligned at the bottom of a modal dialog.
 *
 * @param props - Standard div attributes.
 * @returns Footer action bar container.
 */
export function DialogFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}
