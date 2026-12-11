import { cn } from "@/lib/utils";

/**
 * The IntenCareer mark: two triangles meeting at a single point.
 *
 * In climbing, the intencareer is the narrow passage a route turns on — the one move
 * that decides whether you finish. The mark is that shape literally: an
 * hourglass whose waist is a single point, reading as an X at a glance and as
 * a constriction on closer look.
 *
 * Drawn in `currentColor` so it inherits wherever it sits (navigation, footer,
 * a disabled state) without a colour prop, and sized by font-size-independent
 * explicit dimensions so it stays crisp at favicon scale.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-6 w-6", className)}
    >
      <path d="M3.5 2.5h17L12 12 3.5 2.5Z" fill="currentColor" />
      <path d="M12 12l8.5 9.5h-17L12 12Z" fill="currentColor" opacity="0.55" />
    </svg>
  );
}

/**
 * Mark plus wordmark. `asLink` is intentionally absent: the caller decides
 * whether this is a link, a heading, or neither, which keeps the component
 * usable inside an <h1> on the landing page and inside a <Link> in the navbar
 * without nesting an anchor in an anchor.
 */
export function Logo({
  className,
  markClassName,
  showWordmark = true,
}: {
  className?: string;
  markClassName?: string;
  showWordmark?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-fg", className)}>
      <LogoMark className={cn("h-[18px] w-[18px] text-accent", markClassName)} />
      {showWordmark ? (
        <span className="font-mono text-[0.9375rem] font-medium tracking-[0.18em] uppercase">
          IntenCareer
        </span>
      ) : null}
      {/* The accessible name lives here once, so screen readers announce
          "IntenCareer" rather than nothing (the SVG) or a double reading. */}
      <span className="sr-only">{showWordmark ? "" : "IntenCareer"}</span>
    </span>
  );
}
