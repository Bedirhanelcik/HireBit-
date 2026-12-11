import { AlertCircle, CheckCircle2, CircleSlash, MinusCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { AiRunView } from "@/lib/resume/queries";

/**
 * What the system actually did.
 *
 * Every row here is a read of an `agent_steps` row written after the work it
 * describes returned, and the capability lists come from the `ai_runs` row. So
 * this panel cannot show a step that did not run, cannot claim a capability
 * that was not selected, and when something failed it renders the failure.
 *
 * There is no animation sequencing a fake pipeline. Durations are measured.
 */

const STATUS_META: Record<
  string,
  { icon: typeof CheckCircle2; className: string; label: string }
> = {
  ok: { icon: CheckCircle2, className: "text-positive", label: "completed" },
  empty: { icon: MinusCircle, className: "text-caution", label: "ran, produced nothing usable" },
  failed: { icon: AlertCircle, className: "text-critical", label: "failed" },
  skipped: { icon: CircleSlash, className: "text-faint", label: "skipped" },
};

function humanizeAction(action: string): string {
  return action.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export function AgentTrace({ run, className }: { run: AiRunView; className?: string }) {
  const totalMs = run.steps.reduce((sum, s) => sum + (s.durationMs ?? 0), 0);

  return (
    <section className={cn("flex flex-col gap-6", className)} aria-labelledby="trace-heading">
      <div>
        <h2 id="trace-heading" className="eyebrow">
          What ran
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-faint">
          Recorded while the analysis ran, not replayed. Durations are measured.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
        {[
          { label: "Model calls", value: String(run.llmCallCount) },
          { label: "Tokens in", value: run.inputTokens?.toLocaleString() ?? "—" },
          { label: "Tokens out", value: run.outputTokens?.toLocaleString() ?? "—" },
          { label: "Total time", value: totalMs ? `${(totalMs / 1000).toFixed(1)}s` : "—" },
        ].map((stat) => (
          <div key={stat.label} className="bg-surface p-4">
            <dt className="eyebrow">{stat.label}</dt>
            <dd className="tnum mt-2 text-xl text-fg">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-3">
        <h3 className="mono-label text-muted">Capabilities</h3>
        <div className="flex flex-wrap gap-2">
          {run.selectedCapabilities.map((capability) => (
            <Badge key={capability} tone="accent">
              {capability.replace(/_/g, " ")}
            </Badge>
          ))}
          {/* Rejections are shown as explicitly as selections: a capability
              that was not used is a recorded decision, not an absence. */}
          {run.rejectedCapabilities.map((capability) => (
            <Badge key={capability} tone="neutral" className="opacity-55 line-through">
              {capability.replace(/_/g, " ")}
            </Badge>
          ))}
        </div>
        {run.routingReason ? (
          <p className="text-xs leading-relaxed text-faint">{run.routingReason}</p>
        ) : null}
      </div>

      <ol className="flex flex-col gap-px border border-line bg-line">
        {run.steps.map((step) => {
          const meta = STATUS_META[step.status] ?? STATUS_META.ok;
          const Icon = meta.icon;

          return (
            <li key={step.seq} className="flex gap-3 bg-surface p-4">
              <span className="eyebrow tnum mt-0.5 shrink-0">
                {String(step.seq).padStart(2, "0")}
              </span>

              <Icon
                className={cn("mt-0.5 h-4 w-4 shrink-0", meta.className)}
                aria-hidden="true"
              />

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h4 className="text-sm font-medium text-fg">
                    {humanizeAction(step.action)}
                    <span className="sr-only"> — {meta.label}</span>
                  </h4>
                  <p className="tnum text-xs text-faint">
                    {step.durationMs !== null ? `${step.durationMs} ms` : "—"}
                  </p>
                </div>

                {step.detail ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">{step.detail}</p>
                ) : null}

                <p className="mt-1.5 font-mono text-[0.6875rem] text-faint">
                  {step.agent}
                  {step.capability ? ` · ${step.capability}` : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {run.model ? (
        <p className="text-xs text-faint">
          Model: <span className="font-mono">{run.model}</span>
        </p>
      ) : null}
    </section>
  );
}
