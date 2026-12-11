import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * `as` lets a card be the right element for its context — an <article> for a
 * job, an <li> inside a list — without a wrapper that breaks list semantics.
 * Typed against the generic HTMLElement attribute set because the handler
 * types of div, article and li are not mutually assignable.
 */
export function Card({
  className,
  interactive = false,
  as: Tag = "div",
  ...props
}: React.HTMLAttributes<HTMLElement> & { interactive?: boolean; as?: React.ElementType }) {
  return (
    <Tag
      className={cn("card rounded-sm", interactive && "card-interactive", className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5 p-5 sm:p-6", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-base font-medium text-fg", className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm leading-relaxed text-muted", className)} {...props} />;
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 pb-5 sm:px-6 sm:pb-6", className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex items-center gap-3 border-t border-line px-5 py-4 sm:px-6", className)}
      {...props}
    />
  );
}
