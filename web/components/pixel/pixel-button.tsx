"use client";

/**
 * The pixel button (skill section 2). Hard 6px shadow, lifts on hover, sinks
 * 4px on press with a click. With `href` it is a link that leaves through the
 * scene transition, and still opens in a new tab with a modifier key.
 */

import { forwardRef } from "react";

import { useScene } from "@/components/motion/scene-transition";
import { PixelIcon, type IconName } from "@/components/pixel/pixel-icon";
import { playSound, type SoundName } from "@/lib/sound/sound-manager";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "danger" | "dark" | "darkPrimary";
type Size = "sm" | "md" | "lg";

const FACE: Record<Variant, string> = {
  primary: "bg-primary text-paper",
  secondary: "bg-primary-soft text-ink",
  danger: "bg-paper text-danger",
  dark: "bg-night-2 text-paper",
  darkPrimary: "bg-primary text-paper",
};
const FRAME: Record<Variant, string> = {
  primary: "bg-ink",
  secondary: "bg-ink",
  danger: "bg-danger",
  dark: "bg-primary-glow",
  darkPrimary: "bg-primary-glow",
};
const SHADOW: Record<Variant, string> = {
  primary: "bg-ink",
  secondary: "bg-ink",
  danger: "bg-danger",
  dark: "bg-primary-deep",
  darkPrimary: "bg-primary-deep",
};
const SIZE: Record<Size, string> = {
  sm: "gap-2 px-3 py-1.5 text-sm",
  md: "gap-3 px-5 py-2.5 text-base",
  lg: "gap-4 px-8 py-4 text-2xl sm:text-3xl",
};

interface Common {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  iconLeft?: IconName;
  sound?: SoundName | null;
  className?: string;
  faceClassName?: string;
  children: React.ReactNode;
}

type ButtonProps = Common &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className"> & { href?: undefined };
type LinkProps = Common &
  Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "className"> & { href: string };

function Face({ variant = "primary", size = "md", icon, iconLeft, children, faceClassName }: Common) {
  const iconSize = size === "lg" ? 28 : size === "md" ? 18 : 14;
  return (
    <>
      <span aria-hidden className={cn("px-btn-shadow px-clip", SHADOW[variant])} />
      <span className={cn("px-btn-face px-clip p-[3px]", FRAME[variant])}>
        <span
          className={cn(
            "px-clip flex items-center justify-center font-pixel font-semibold whitespace-nowrap",
            FACE[variant],
            SIZE[size],
            faceClassName,
          )}
        >
          {iconLeft ? <PixelIcon name={iconLeft} size={iconSize} /> : null}
          <span>{children}</span>
          {icon ? <PixelIcon name={icon} size={iconSize} /> : null}
        </span>
      </span>
    </>
  );
}

export const PixelButton = forwardRef<HTMLButtonElement | HTMLAnchorElement, ButtonProps | LinkProps>(
  function PixelButton(props, ref) {
    const { go } = useScene();
    const { variant, size, icon, iconLeft, sound = "click", className, faceClassName, children, ...rest } =
      props;
    const face = { variant, size, icon, iconLeft, faceClassName, children };
    const hover = () => playSound("hover");

    if (props.href !== undefined) {
      const { href, onClick, ...anchor } = rest as LinkProps;
      return (
        <a
          ref={ref as React.Ref<HTMLAnchorElement>}
          href={href}
          className={cn("px-btn", className)}
          onPointerEnter={hover}
          onClick={(event) => {
            onClick?.(event);
            if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
              return;
            event.preventDefault();
            if (sound) playSound(sound);
            void go(href);
          }}
          {...anchor}
        >
          <Face {...face} />
        </a>
      );
    }

    const { onClick, type = "button", ...button } = rest as ButtonProps;
    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type={type}
        className={cn("px-btn", className)}
        onPointerEnter={hover}
        onClick={(event) => {
          if (sound) playSound(sound);
          onClick?.(event);
        }}
        {...button}
      >
        <Face {...face} />
      </button>
    );
  },
);
