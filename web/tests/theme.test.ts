import { describe, expect, it } from "vitest";

import { DEFAULT_THEME, isTheme, nextTheme, parseTheme, themeAttribute } from "@/lib/theme";

describe("theme preference", () => {
  it("accepts only known values", () => {
    expect(isTheme("dark")).toBe(true);
    expect(isTheme("light")).toBe(true);
    expect(isTheme("system")).toBe(true);
    expect(isTheme("midnight")).toBe(false);
    expect(isTheme(undefined)).toBe(false);
  });

  it("falls back to system for unknown or missing cookies", () => {
    expect(parseTheme(undefined)).toBe(DEFAULT_THEME);
    expect(parseTheme("nonsense")).toBe(DEFAULT_THEME);
    expect(parseTheme("dark")).toBe("dark");
  });

  it("omits the attribute for system so the media query can apply", () => {
    // If this returned "system", the [data-theme] selector would match and the
    // OS preference would be ignored.
    expect(themeAttribute("system")).toBeNull();
    expect(themeAttribute("dark")).toBe("dark");
    expect(themeAttribute("light")).toBe("light");
  });

  it("cycles through every state", () => {
    expect(nextTheme("system")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
  });
});
