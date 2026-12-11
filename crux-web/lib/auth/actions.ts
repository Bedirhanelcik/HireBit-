"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth/next-url";
import { publicEnv } from "@/lib/env";

/**
 * Authentication server actions.
 *
 * Every one of these runs on the server, so the anon key never has to be used
 * from a component holding user input, and a failure returns a typed result
 * rather than throwing an opaque Supabase error at the UI.
 *
 * Supabase's own error strings are deliberately NOT forwarded verbatim for the
 * credential paths: "Invalid login credentials" is fine, but messages that
 * distinguish "no such user" from "wrong password" turn the sign-in form into
 * an account-enumeration oracle.
 */

export type AuthResult = { ok: true } | { ok: false; error: string };

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.");

// Supabase enforces 6 characters; 10 is a deliberate product choice. The rule
// is stated in the form's hint so it is never a surprise at submit time.
const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(72, "Passwords are limited to 72 characters.");

const credentialsSchema = z.object({ email: emailSchema, password: passwordSchema });

/**
 * Where OAuth and email confirmation come back to.
 *
 * Derived from the request's own origin rather than only from configuration,
 * so preview deployments return to themselves instead of to production.
 */
async function callbackUrl(next: string): Promise<string> {
  const headerList = await headers();
  const origin =
    headerList.get("origin") ??
    (headerList.get("host") ? `https://${headerList.get("host")}` : publicEnv().NEXT_PUBLIC_SITE_URL);
  return `${origin}/auth/callback?next=${encodeURIComponent(safeNext(next))}`;
}

export async function signInWithPassword(formData: FormData): Promise<AuthResult> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details you entered." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    // One message for every credential failure, by design.
    return { ok: false, error: "That email and password combination did not match an account." };
  }
  return { ok: true };
}

export async function signUpWithPassword(formData: FormData): Promise<AuthResult> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details you entered." };
  }

  const displayName = z
    .string()
    .trim()
    .max(120)
    .optional()
    .parse(formData.get("display_name")?.toString() || undefined);

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      // Read by the handle_new_user() trigger to seed the profile row.
      data: displayName ? { full_name: displayName } : undefined,
      emailRedirectTo: await callbackUrl("/dashboard"),
    },
  });

  if (error) {
    // Rate limits and weak-password rejections are genuinely actionable, so
    // those are surfaced; anything else stays generic.
    if (error.status === 429) {
      return { ok: false, error: "Too many attempts. Try again in a few minutes." };
    }
    if (error.message.toLowerCase().includes("password")) {
      return { ok: false, error: "That password was rejected. Choose a longer, less common one." };
    }
    return { ok: false, error: "We could not create that account. Try a different email address." };
  }
  return { ok: true };
}

const providerSchema = z.enum(["google", "github"]);

/**
 * Starts an OAuth flow. Returns the provider URL rather than redirecting here,
 * so the caller can keep the button in a pending state until the browser
 * actually navigates.
 */
export async function startOAuth(provider: string, next: string): Promise<AuthResult & { url?: string }> {
  const parsedProvider = providerSchema.safeParse(provider);
  if (!parsedProvider.success) return { ok: false, error: "Unsupported sign-in provider." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: parsedProvider.data,
    options: { redirectTo: await callbackUrl(next) },
  });

  if (error || !data?.url) {
    return { ok: false, error: "That sign-in provider is not available right now." };
  }
  return { ok: true, url: data.url };
}

export async function signOut(): Promise<never> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
