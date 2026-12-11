import { redirect } from "next/navigation";

import { SiteHeader } from "@/components/site/site-header";
import { getCurrentUser } from "@/lib/supabase/server";
import { getTheme } from "@/lib/theme-server";

/**
 * Authenticated shell.
 *
 * `proxy.ts` already redirects anonymous requests for these paths, so this
 * check is the second of two. It stays because a layout that assumes a user
 * exists is one proxy-matcher edit away from rendering for nobody, and the
 * cost here is a request the session was already fetched for.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [theme, user] = await Promise.all([getTheme(), getCurrentUser()]);

  if (!user) redirect("/auth/sign-in");

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader theme={theme} signedIn />
      <main id="main" className="flex-1">
        {children}
      </main>
    </div>
  );
}
