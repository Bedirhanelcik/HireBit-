import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { getCurrentUser } from "@/lib/supabase/server";
import { getTheme } from "@/lib/theme-server";

/**
 * Public shell. Resolves the session on the server so the header renders its
 * final state in the first paint rather than flipping from "Sign in" to
 * "Dashboard" after hydration.
 */
export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const [theme, user] = await Promise.all([getTheme(), getCurrentUser()]);

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader theme={theme} signedIn={Boolean(user)} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
