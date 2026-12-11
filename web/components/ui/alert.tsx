import * as React from "react";

import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";

import { cn } from "@/lib/utils";

type Tone = "info" | "positive" | "caution" | "critical";

const TONES: Record<Tone, { box: string; icon: typeof Info }> = {
  info: { box: "border-info/30 bg-info-soft text-info", icon: Info },
  positive: { box: "border-positive/30 bg-positive-soft text-positive", icon: CheckCircle2 },
  caution: { box: "border-caution/30 bg-caution-soft text-caution", icon: AlertTriangle },
  critical: { box: "border-critical/30 bg-critical-soft text-critical", icon: XCircle },
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const { box, icon: Icon } = TONES[tone];
  return (
    <div
      // Errors interrupt; the rest are announced when the user gets to them.
      role={tone === "critical" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-sm border p-4", box, className)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title ? <p className="text-sm font-medium">{title}</p> : null}
        {children ? (
          <div className={cn("text-sm leading-relaxed text-fg/80", title && "mt-1")}>{children}</div>
        ) : null}
      </div>
    </div>
  );
}
