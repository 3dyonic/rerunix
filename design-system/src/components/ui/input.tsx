/**
 * Input. Single-line text entry. Pair it with a Label that stays visible.
 *
 * Reads only component keys: --input-*.
 */
import * as React from "react";
import { cn } from "../../lib/utils";

export function Input({ className, type = "text", ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "w-full min-w-0 h-[var(--input-height)] px-[var(--input-padding-x)] rounded-[var(--input-radius)]",
        "bg-[var(--input-background)] text-[var(--input-text)] text-[length:var(--input-font-size)] [font-family:var(--input-font-family)]",
        "border-[length:var(--input-border-width)] border-[var(--input-border)] placeholder:text-[var(--input-placeholder)]",
        "transition-[color,box-shadow] duration-[var(--input-duration)] ease-[var(--input-easing)] outline-none focus-visible:border-[var(--input-border-focus)] focus-visible:ring-[length:var(--input-focus)] focus-visible:ring-[color:var(--input-border-focus)] focus-visible:ring-offset-[length:var(--input-focus-offset)] focus-visible:ring-offset-[color:var(--input-focus-ring-offset-color)]",
        "aria-invalid:border-[var(--input-border-invalid)] disabled:bg-[var(--input-disabled-background)] disabled:border-[var(--input-disabled-border)] disabled:text-[var(--input-disabled-text)]",
        className,
      )}
      {...props}
    />
  );
}
