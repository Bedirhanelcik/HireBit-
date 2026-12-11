/**
 * A box with stepped pixel corners and a solid 3px frame. The frame is the
 * outer clipped layer and the fill the inner one, so the corners stay closed
 * (a clipped CSS border would leave gaps at the steps).
 */

import { cn } from "@/lib/utils";

const FRAME = { ink: "bg-ink", night: "bg-night-line", glow: "bg-primary-glow", primary: "bg-primary" } as const;

export function PixelCard({
  children,
  frame = "ink",
  className,
  innerClassName,
  as: Tag = "div",
  ...rest
}: {
  children: React.ReactNode;
  frame?: keyof typeof FRAME;
  className?: string;
  innerClassName?: string;
  as?: "div" | "li" | "article" | "section";
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={cn("px-clip p-[3px]", FRAME[frame], className)} {...rest}>
      <div className={cn("px-clip h-full", innerClassName)}>{children}</div>
    </Tag>
  );
}
