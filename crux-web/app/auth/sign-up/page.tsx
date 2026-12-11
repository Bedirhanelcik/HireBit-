import type { Metadata } from "next";

import { AuthForm } from "@/components/auth/auth-form";
import { safeNext } from "@/lib/auth/next-url";

export const metadata: Metadata = {
  title: "Create an account",
  robots: { index: false, follow: false },
};

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="display text-4xl text-fg">Create your account</h1>
        <p className="text-sm leading-relaxed text-muted">
          Keep every resume version, saved role and application in one place.
        </p>
      </div>

      <AuthForm mode="sign-up" next={safeNext(next)} />
    </div>
  );
}
