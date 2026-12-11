import type { Metadata } from "next";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = { title: "Sign-in problem", robots: { index: false } };

/**
 * Reasons are a closed set mapped to copy here. The callback never forwards a
 * provider's raw error text: it is written for developers, frequently leaks
 * configuration detail, and is not something a user can act on.
 */
const REASONS: Record<string, string> = {
  provider: "The sign-in provider cancelled or refused the request. Nothing was changed on your account.",
  missing_code: "That sign-in link is incomplete. It may have been truncated by an email client.",
  exchange_failed: "That sign-in link has already been used or has expired. Links are valid once, for a short time.",
};

const FALLBACK = "We could not finish signing you in. Try again from the sign-in page.";

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const message = (reason && REASONS[reason]) || FALLBACK;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="display text-3xl text-fg">Sign-in did not complete</h1>
      <Alert tone="critical">{message}</Alert>
      <Link href="/auth/sign-in" className={buttonClasses("secondary", "lg", "w-full")}>
        Back to sign in
      </Link>
    </div>
  );
}
