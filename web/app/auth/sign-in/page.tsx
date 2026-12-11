import type { Metadata } from "next";

import { AuthForm } from "@/components/auth/auth-form";
import { safeNext } from "@/lib/auth/next-url";

export const metadata: Metadata = {
  title: "Sign in",
  // An auth screen has nothing to offer a search engine and indexing it only
  // invites credential-stuffing traffic.
  robots: { index: false, follow: false },
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="display text-4xl text-fg">Welcome back</h1>
        <p className="text-sm leading-relaxed text-muted">
          Sign in to reach your resumes, saved roles and applications.
        </p>
      </div>

      <AuthForm mode="sign-in" next={safeNext(next)} />
    </div>
  );
}
