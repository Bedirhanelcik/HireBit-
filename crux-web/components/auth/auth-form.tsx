"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { signInWithPassword, signUpWithPassword, startOAuth } from "@/lib/auth/actions";

type Mode = "sign-in" | "sign-up";

const COPY = {
  "sign-in": {
    submit: "Sign in",
    alt: "Create an account",
    altHref: "/auth/sign-up",
    altPrompt: "No account yet?",
  },
  "sign-up": {
    submit: "Create account",
    alt: "Sign in",
    altHref: "/auth/sign-in",
    altPrompt: "Already have an account?",
  },
} as const;

export function AuthForm({ mode, next }: { mode: Mode; next: string }) {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  // Tracked separately so only the provider button that was pressed shows a
  // spinner, and so the form stays disabled while the browser navigates away.
  const [oauthPending, setOauthPending] = React.useState<string | null>(null);

  const copy = COPY[mode];

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    setNotice(null);

    startTransition(async () => {
      const result =
        mode === "sign-in" ? await signInWithPassword(formData) : await signUpWithPassword(formData);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (mode === "sign-up") {
        // Whether a confirmation email is required depends on project
        // configuration, so the copy covers both without asserting either.
        setNotice(
          "Account created. If email confirmation is enabled for this project, check your inbox to finish signing in.",
        );
      }

      // refresh() re-runs the server components so the new session is picked
      // up; push() alone would render the destination with the old auth state.
      router.refresh();
      router.push(next);
    });
  }

  function onOAuth(provider: "google" | "github") {
    setError(null);
    setOauthPending(provider);
    startTransition(async () => {
      const result = await startOAuth(provider, next);
      if (!result.ok || !result.url) {
        setError(result.ok ? "That provider is not available right now." : result.error);
        setOauthPending(null);
        return;
      }
      window.location.assign(result.url);
    });
  }

  const busy = pending || oauthPending !== null;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <Button
          variant="secondary"
          size="lg"
          onClick={() => onOAuth("google")}
          loading={oauthPending === "google"}
          disabled={busy}
        >
          <GoogleIcon />
          Google
        </Button>
        <Button
          variant="secondary"
          size="lg"
          onClick={() => onOAuth("github")}
          loading={oauthPending === "github"}
          disabled={busy}
        >
          <GitHubIcon />
          GitHub
        </Button>
      </div>

      <div className="flex items-center gap-4" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        <span className="eyebrow">or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
        {mode === "sign-up" ? (
          <Field label="Name" hint="Shown on your profile and to employers you apply to.">
            <Input name="display_name" autoComplete="name" maxLength={120} />
          </Field>
        ) : null}

        <Field label="Email" required>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            required
            // The browser's own bubble fires before the server action and uses
            // wording we do not control; `noValidate` on the form defers to
            // our messages instead.
            inputMode="email"
          />
        </Field>

        <Field
          label="Password"
          required
          hint={mode === "sign-up" ? "At least 10 characters." : undefined}
        >
          <Input
            name="password"
            type="password"
            autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
            required
            minLength={mode === "sign-up" ? 10 : undefined}
          />
        </Field>

        {error ? <Alert tone="critical">{error}</Alert> : null}
        {notice ? <Alert tone="positive">{notice}</Alert> : null}

        <Button type="submit" size="lg" loading={pending && oauthPending === null} disabled={busy}>
          {copy.submit}
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        {copy.altPrompt}{" "}
        <Link href={copy.altHref} className="text-accent underline underline-offset-4">
          {copy.alt}
        </Link>
      </p>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.57-5.17 3.57-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.08 7.95-2.91l-3.88-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.26v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.26a12 12 0 0 0 0 10.78l4.01-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.61l4.01 3.1C6.22 6.86 8.87 4.75 12 4.75Z"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M12 .5a12 12 0 0 0-3.79 23.4c.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5.99.11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.11-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.65 1.66.24 2.88.12 3.18.77.84 1.23 1.91 1.23 3.22 0 4.61-2.8 5.63-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.21.7.83.58A12 12 0 0 0 12 .5Z" />
    </svg>
  );
}
