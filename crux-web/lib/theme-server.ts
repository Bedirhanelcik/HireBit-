import { cookies } from "next/headers";

import { parseTheme, THEME_COOKIE, type Theme } from "@/lib/theme";

/**
 * Reads the stored preference on the server so the very first paint is already
 * in the right theme. Doing this in the browser instead produces a flash of
 * the wrong colours, or a hydration mismatch if patched with a blocking
 * script.
 */
export async function getTheme(): Promise<Theme> {
  const store = await cookies();
  return parseTheme(store.get(THEME_COOKIE)?.value);
}
