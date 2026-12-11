"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Form field primitives.
 *
 * The wiring that is easy to forget — label `htmlFor`, `aria-describedby` for
 * help text, `aria-invalid` plus `aria-errormessage` for errors, and
 * `role="alert"` so a validation failure is announced — is done once here
 * rather than at every call site.
 */

const FieldContext = React.createContext<{
  id: string;
  errorId: string;
  hintId: string;
  hasError: boolean;
  hasHint: boolean;
} | null>(null);

function useField() {
  const ctx = React.useContext(FieldContext);
  if (!ctx) throw new Error("Input, Textarea and Select must be used inside a <Field>.");
  return ctx;
}

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const id = React.useId();
  const value = {
    id,
    errorId: `${id}-error`,
    hintId: `${id}-hint`,
    hasError: Boolean(error),
    hasHint: Boolean(hint),
  };

  return (
    <FieldContext.Provider value={value}>
      <div className={cn("flex flex-col gap-2", className)}>
        <label htmlFor={id} className="text-sm font-medium text-fg">
          {label}
          {required ? (
            <>
              <span aria-hidden="true" className="ml-1 text-accent">
                *
              </span>
              <span className="sr-only"> (required)</span>
            </>
          ) : null}
        </label>

        {hint ? (
          <p id={value.hintId} className="text-xs leading-relaxed text-faint">
            {hint}
          </p>
        ) : null}

        {children}

        {error ? (
          <p id={value.errorId} role="alert" className="text-xs leading-relaxed text-critical">
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

const CONTROL_CLASSES =
  "w-full rounded-sm border bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-faint " +
  "transition-colors focus:border-accent disabled:cursor-not-allowed disabled:opacity-55 " +
  "aria-[invalid=true]:border-critical";

function describedBy(ctx: ReturnType<typeof useField>): string | undefined {
  const ids = [ctx.hasHint ? ctx.hintId : null, ctx.hasError ? ctx.errorId : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    const ctx = useField();
    return (
      <input
        ref={ref}
        id={ctx.id}
        aria-invalid={ctx.hasError || undefined}
        aria-describedby={describedBy(ctx)}
        className={cn(CONTROL_CLASSES, "border-line-field", className)}
        {...props}
      />
    );
  },
);

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  const ctx = useField();
  return (
    <textarea
      ref={ref}
      id={ctx.id}
      aria-invalid={ctx.hasError || undefined}
      aria-describedby={describedBy(ctx)}
      className={cn(CONTROL_CLASSES, "border-line-field min-h-28 resize-y", className)}
      {...props}
    />
  );
});

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ className, children, ...props }, ref) {
  const ctx = useField();
  return (
    <select
      ref={ref}
      id={ctx.id}
      aria-invalid={ctx.hasError || undefined}
      aria-describedby={describedBy(ctx)}
      className={cn(CONTROL_CLASSES, "border-line-field appearance-none pr-9", className)}
      {...props}
    >
      {children}
    </select>
  );
});
