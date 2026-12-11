import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * The state a list is in before it has anything in it.
 *
 * Treated as a first-class screen rather than an afterthought: an empty list
 * with no explanation reads as a broken page, and the action that fills it is
 * exactly what a new user needs next.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 border border-dashed border-line-strong px-6 py-14 text-center",
        className,
      )}
    >
      {icon ? <div className="text-faint" aria-hidden="true">{icon}</div> : null}
      <p className="text-sm font-medium text-fg">{title}</p>
      {description ? (
        <p className="max-w-sm text-sm leading-relaxed text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
