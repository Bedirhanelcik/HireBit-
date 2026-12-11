import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

/**
 * Runs before every matched request.
 *
 * Named `proxy`, not `middleware`: the `middleware` file and export convention
 * is deprecated in Next.js 16 (see
 * `node_modules/next/dist/docs/01-app/02-guides/upgrading/version-16.md`). The
 * behaviour is identical; only the names changed. The runtime here is Node,
 * which is what Supabase's SSR cookie handling wants anyway.
 */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /**
     * Everything except static assets and image files.
     *
     * Without a matcher this runs on every request including `_next/static`,
     * which would triple the auth-server traffic and risk the redirect logic
     * blocking CSS and JS from loading.
     */
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff2?)$).*)",
  ],
};
