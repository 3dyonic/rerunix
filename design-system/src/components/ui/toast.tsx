/**
 * Toast. A short confirmation that something happened ("12 orders exported."). It stays long
 * enough to read; write it in the scheme's voice (the success-words usage rule).
 *
 * Call toast("12 alerts exported."), toast.success(...) or toast.danger(...) anywhere, and render
 * <Toaster /> once. The behaviour, stacking, timing, dismissing and announcing politely without taking
 * focus, comes from shadcn/ui's Sonner (MIT); the look is this scheme's.
 *
 * Tones: neutral, success, danger. Reads only component keys: --toast-*.
 */
"use client";

import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { Toaster as Sonner, type ToasterProps, toast as sonner } from "sonner";
import { cn } from "../../lib/utils";

export const toastVariants = cva(
  [
    "pointer-events-auto flex w-full max-w-sm items-start gap-[var(--toast-gap)] p-[var(--toast-padding)]",
    "rounded-[var(--toast-radius)] bg-[color:var(--toast-background)] text-[var(--toast-label)] [box-shadow:var(--toast-shadow)]",
    "border-[length:var(--toast-border-width)] border-l-4",
  ],
  {
    variants: {
      tone: {
        neutral: "border-[var(--toast-neutral-border)]",
        success: "border-[var(--toast-success-border)] border-l-[var(--toast-success-edge)]",
        danger: "border-[var(--toast-danger-border)] border-l-[var(--toast-danger-edge)]",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export interface ToastProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof toastVariants> {
  title: string;
  description?: string;
  /** Announce it itself. Off inside the Toaster, which announces for it. */
  live?: boolean;
}

/** One toast's look. toast() shows it; render it directly only to show the look. */
export function Toast({ className, tone, title, description, live = true, children, ...props }: ToastProps) {
  return (
    <div
      role={live ? "status" : undefined}
      aria-live={live ? "polite" : undefined}
      data-slot="toast"
      className={cn(toastVariants({ tone }), className)}
      {...props}
    >
      <div className="flex flex-1 flex-col gap-[var(--toast-content-gap)]">
        <p
          data-slot="toast-title"
          className="[font-weight:var(--toast-title-font-weight)] text-[length:var(--toast-title-font-size)]"
        >
          {title}
        </p>
        {description ? (
          <p
            data-slot="toast-description"
            className="text-[var(--toast-description-label)] text-[length:var(--toast-description-font-size)]"
          >
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** Where toasts appear. Render it once, near the root of the app. */
export function Toaster({ style, ...props }: ToasterProps) {
  // Sonner's own stylesheet sets the toaster's stack order and is not in a cascade layer, so a utility
  // class loses to it. An inline style wins and puts the toasts on the scheme's toast layer.
  return <Sonner style={{ zIndex: "var(--toast-layer)", ...style }} {...props} />;
}

type ToastOptions = { description?: string; duration?: number; id?: string | number };
type Tone = NonNullable<VariantProps<typeof toastVariants>["tone"]>;
const show = (tone: Tone, title: string, o: ToastOptions = {}) =>
  sonner.custom(() => <Toast tone={tone} title={title} description={o.description} live={false} />, {
    duration: o.duration,
    id: o.id,
  });

/** Show a toast in the scheme's look: toast("Saved."), toast.success(...), toast.danger(...). */
export const toast = Object.assign((title: string, o?: ToastOptions) => show("neutral", title, o), {
  success: (title: string, o?: ToastOptions) => show("success", title, o),
  danger: (title: string, o?: ToastOptions) => show("danger", title, o),
  dismiss: sonner.dismiss,
});
