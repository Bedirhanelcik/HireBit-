import type { Metadata } from "next";

import { getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await getCurrentUser();

  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
      <p className="eyebrow">Dashboard</p>
      <h1 className="display mt-3 text-4xl text-fg sm:text-5xl">
        {user?.email ? `Signed in as ${user.email}` : "Dashboard"}
      </h1>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
        Resume health, recommended roles, saved jobs and applications land here as the
        corresponding systems come online.
      </p>
    </div>
  );
}
