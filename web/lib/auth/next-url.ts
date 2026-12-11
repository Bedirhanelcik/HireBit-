/**
 * Post-authentication destination handling.
 *
 * Pure and framework-free so it can be unit tested directly, and kept out of
 * the "use server" module so it is not published as a callable server action.
 */

export const DEFAULT_DESTINATION = "/dashboard";

/**
 * Returns `next` only when it is a same-site path.
 *
 * Without this check, a crafted `?next=https://evil.example` turns the sign-in
 * page into an open redirect: the victim authenticates on the real site and is
 * then handed to an attacker-controlled page that looks like a continuation of
 * the flow. Protocol-relative `//host` is rejected for the same reason — the
 * browser treats it as an absolute URL.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next) return DEFAULT_DESTINATION;
  const value = next.trim();
  if (!value.startsWith("/")) return DEFAULT_DESTINATION;
  if (value.startsWith("//")) return DEFAULT_DESTINATION;
  // A backslash is normalised to a forward slash by some browsers, so "/\evil"
  // can escape the origin too.
  if (value.startsWith("/\\")) return DEFAULT_DESTINATION;
  return value;
}
