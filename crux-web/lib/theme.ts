/**
 * Theme preference. Pure logic, no framework imports, so it is testable and
 * usable from both the server (cookie -> html attribute) and the client.
 *
 * Three states, not two. "system" is a real choice and the default: the page
 * then follows `prefers-color-scheme` and stamps no attribute at all, which is
 * what lets the CSS media query apply.
 */

export const THEME_COOKIE = "intencareer-theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = "system";

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

export function parseTheme(value: string | undefined | null): Theme {
  return isTheme(value) ? value : DEFAULT_THEME;
}

/**
 * The value for the `data-theme` attribute on <html>, or null when the theme
 * should follow the operating system. Returning null rather than "system" is
 * deliberate: the attribute must be ABSENT for the media query to win.
 */
export function themeAttribute(theme: Theme): "light" | "dark" | null {
  return theme === "system" ? null : theme;
}

export function nextTheme(current: Theme): Theme {
  const index = THEMES.indexOf(current);
  return THEMES[(index + 1) % THEMES.length];
}

/** One year. The preference is not sensitive and should survive a browser restart. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
