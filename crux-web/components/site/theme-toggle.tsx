"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";

import { nextTheme, THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const META: Record<Theme, { label: string; icon: typeof Sun }> = {
  system: { label: "Theme: follow system", icon: Monitor },
  light: { label: "Theme: light", icon: Sun },
  dark: { label: "Theme: dark", icon: Moon },
};

/**
 * Cycles system -> light -> dark.
 *
 * The preference is written to a cookie and applied to <html> immediately, so
 * the change is instant and the next server render already agrees. No reload,
 * and no flash of the previous theme.
 */
export function ThemeToggle({ initial, className }: { initial: Theme; className?: string }) {
  const [theme, setTheme] = React.useState<Theme>(initial);
  const { label, icon: Icon } = META[theme];

  function cycle() {
    const next = nextTheme(theme);
    setTheme(next);

    const root = document.documentElement;
    if (next === "system") {
      // Must be removed, not set to "system": the attribute's presence is what
      // overrides prefers-color-scheme.
      root.removeAttribute("data-theme");
    } else {
      root.setAttribute("data-theme", next);
    }

    // `SameSite=Lax` is right for a preference: it still travels on top-level
    // navigations, which is when the server needs it.
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`;
  }

  return (
    <button
      type="button"
      onClick={cycle}
      // The label states the CURRENT theme and changes with it, so a screen
      // reader user hears the result of their press.
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-sm border border-line text-muted transition-colors hover:border-line-strong hover:text-fg",
        className,
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
