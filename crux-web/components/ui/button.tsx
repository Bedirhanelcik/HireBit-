import * as React from "react";

import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-fg border border-accent hover:opacity-90 active:opacity-100 disabled:opacity-45",
  secondary:
    "bg-surface text-fg border border-line-strong hover:border-accent hover:text-accent disabled:opacity-45",
  ghost:
    "bg-transparent text-muted border border-transparent hover:bg-surface-2 hover:text-fg disabled:opacity-45",
  danger:
    "bg-transparent text-critical border border-critical/40 hover:bg-critical-soft disabled:opacity-45",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-[0.8125rem]",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-[0.9375rem]",
};

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-sm font-medium transition-all disabled:cursor-not-allowed";

/**
 * Shared class string, so a link that should look like a button gets the exact
 * same treatment without a Slot abstraction. A navigation must stay an <a>:
 * rendering it as a <button> loses middle-click, open-in-new-tab and the
 * link role screen readers announce.
 */
export function buttonClasses(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /**
   * Shows a spinner and disables the control. `children` stays rendered so the
   * button does not change width mid-action, which otherwise shifts whatever
   * sits beside it.
   */
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", loading = false, disabled, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      // `type` defaults to "submit" inside a form, which fires unintended
      // submissions from buttons that were only meant to toggle something.
      type={props.type ?? "button"}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, size, className)}
      {...props}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
});

function Spinner() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-3.5 w-3.5 shrink-0 animate-spin"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" fill="none" />
      <path
        d="M14.5 8A6.5 6.5 0 0 0 8 1.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/** A link that looks like a button. See `buttonClasses` for why this is not a Slot. */
export function ButtonLink({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size }) {
  return <a className={buttonClasses(variant, size, className)} {...props} />;
}
