"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { buttonClasses } from "@/components/ui/button";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/jobs", label: "Job Intelligence" },
  { href: "/studio", label: "Resume Studio" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/for-employers", label: "For employers" },
] as const;

export function SiteHeader({
  theme,
  signedIn,
}: {
  theme: Theme;
  signedIn: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);

  // The drawer closes where the navigation starts (the link's own onClick)
  // rather than in an effect watching `pathname`. Same outcome, but it is a
  // direct consequence of the press instead of a render-after-render
  // correction, and it does not re-render the header on every route change.
  const close = React.useCallback(() => setOpen(false), []);

  // While the drawer is open the page behind it must not scroll.
  React.useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" className="shrink-0" aria-label="IntenCareer home">
          <Logo />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={cn(
                "rounded-sm px-3 py-2 text-sm transition-colors",
                isActive(link.href) ? "text-fg" : "text-muted hover:text-fg",
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle initial={theme} />

          <div className="hidden items-center gap-2 sm:flex">
            {signedIn ? (
              <Link href="/dashboard" className={buttonClasses("primary", "sm")}>
                Dashboard
              </Link>
            ) : (
              <>
                <Link href="/auth/sign-in" className={buttonClasses("ghost", "sm")}>
                  Sign in
                </Link>
                <Link href="/auth/sign-up" className={buttonClasses("primary", "sm")}>
                  Get started
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-line text-muted lg:hidden"
          >
            {open ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Kept mounted and toggled with `hidden` so the links stay in the
          accessibility tree's natural order and focus does not jump. */}
      <div
        id="mobile-nav"
        hidden={!open}
        className="border-t border-line bg-bg lg:hidden"
      >
        <nav aria-label="Main (mobile)" className="mx-auto flex max-w-6xl flex-col px-5 py-3 sm:px-8">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={close}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={cn(
                "border-b border-line py-3.5 text-sm transition-colors last:border-b-0",
                isActive(link.href) ? "text-fg" : "text-muted",
              )}
            >
              {link.label}
            </Link>
          ))}

          <div className="mt-4 flex flex-col gap-2 sm:hidden">
            {signedIn ? (
              <Link href="/dashboard" onClick={close} className={buttonClasses("primary", "md")}>
                Dashboard
              </Link>
            ) : (
              <>
                <Link href="/auth/sign-up" onClick={close} className={buttonClasses("primary", "md")}>
                  Get started
                </Link>
                <Link href="/auth/sign-in" onClick={close} className={buttonClasses("secondary", "md")}>
                  Sign in
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
