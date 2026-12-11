import Link from "next/link";

import { Logo } from "@/components/brand/logo";

const GROUPS = [
  {
    title: "Product",
    links: [
      { href: "/jobs", label: "Job Intelligence" },
      { href: "/studio", label: "Resume Studio" },
      { href: "/assistant", label: "Career assistant" },
    ],
  },
  {
    title: "Understand it",
    links: [
      { href: "/how-it-works", label: "How it works" },
      { href: "/how-it-works#architecture", label: "Agent architecture" },
      { href: "/how-it-works#evidence", label: "Evidence and citations" },
    ],
  },
  {
    title: "Employers",
    links: [
      { href: "/for-employers", label: "Post a role" },
      { href: "/companies", label: "Companies" },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-4">
            <Logo />
            <p className="max-w-xs text-sm leading-relaxed text-muted">
              Career intelligence that shows its reasoning: every score traces back to the factors
              that produced it.
            </p>
          </div>

          {GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title} className="flex flex-col gap-3">
              <h2 className="eyebrow">{group.title}</h2>
              <ul className="flex flex-col gap-2.5">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm text-muted transition-colors hover:text-fg">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-faint">
            IntenCareer is a university project. Company and job listings marked as demo data are fictional
            and exist to demonstrate the product.
          </p>
          <p className="text-xs text-faint">
            Analysis is ATS-oriented. No commercial applicant tracking system has been tested
            against.
          </p>
        </div>
      </div>
    </footer>
  );
}
