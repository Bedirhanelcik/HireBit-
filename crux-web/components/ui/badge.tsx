import * as React from "react";

import { cn } from "@/lib/utils";

type Tone = "neutral" | "accent" | "positive" | "caution" | "critical" | "info";

const TONES: Record<Tone, string> = {
  neutral: "border-line-strong text-muted",
  accent: "border-accent-line bg-accent-soft text-accent",
  positive: "border-positive/35 bg-positive-soft text-positive",
  caution: "border-caution/35 bg-caution-soft text-caution",
  critical: "border-critical/35 bg-critical-soft text-critical",
  info: "border-info/35 bg-info-soft text-info",
};

export function Badge({
  tone = "neutral",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-[0.6875rem] font-medium tracking-wide",
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

/**
 * Marks data that was seeded for demonstration rather than supplied by a real
 * employer. Used wherever `is_demo` is true, so a reader is never left to
 * assume a generated company profile is a verified one.
 */
export function DemoBadge({ className }: { className?: string }) {
  return (
    <Badge tone="neutral" className={cn("uppercase", className)} title="Sample data created for this project, not a real company record">
      Demo data
    </Badge>
  );
}
