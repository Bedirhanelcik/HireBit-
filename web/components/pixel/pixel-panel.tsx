/**
 * A framed panel with pixel corner brackets, as in the landing reference.
 */

import { cn } from "@/lib/utils";

function Corner({ className }: { className: string }) {
  return (
    <span aria-hidden className={cn("pointer-events-none absolute size-3", className)}>
      <span className="absolute inset-0 bg-current [clip-path:polygon(0_0,100%_0,100%_33%,33%_33%,33%_100%,0_100%)]" />
    </span>
  );
}

export function PixelPanel({
  children,
  className,
  tone = "light",
  as: Tag = "div",
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  tone?: "light" | "dark";
  as?: "div" | "section" | "article" | "aside";
} & React.HTMLAttributes<HTMLElement>) {
  const corner = tone === "light" ? "text-ink" : "text-primary-glow";
  return (
    <Tag
      className={cn(
        "relative border-[3px]",
        tone === "light" ? "border-ink bg-paper/80 text-ink" : "border-night-line bg-night-2 text-paper",
        className,
      )}
      {...rest}
    >
      <Corner className={cn("-left-[9px] -top-[9px]", corner)} />
      <Corner className={cn("-right-[9px] -top-[9px] rotate-90", corner)} />
      <Corner className={cn("-bottom-[9px] -right-[9px] rotate-180", corner)} />
      <Corner className={cn("-bottom-[9px] -left-[9px] -rotate-90", corner)} />
      {children}
    </Tag>
  );
}
