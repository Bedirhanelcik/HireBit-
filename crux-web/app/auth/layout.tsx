import Link from "next/link";

import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col">
      <div aria-hidden="true" className="grid-texture" />

      <header className="relative px-5 py-6 sm:px-8">
        <Link href="/" className="inline-flex" aria-label="IntenCareer home">
          <Logo />
        </Link>
      </header>

      <main id="main" className="relative flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-sm">{children}</div>
      </main>

      <footer className="relative px-5 py-6 text-center sm:px-8">
        <p className="text-xs text-faint">
          IntenCareer analyses resumes you upload. Your files stay private to your account.
        </p>
      </footer>
    </div>
  );
}
