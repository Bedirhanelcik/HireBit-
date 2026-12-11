"use client";

/**
 * There is no sign-in form. On the first visit a Supabase anonymous session
 * is opened in the background; the browser keeps it, and its user id is the
 * key for everything the visitor saves (plan 4.4).
 */

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { createClient } from "@/lib/supabase/client";

export function AnonymousSession() {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session || cancelled) return;
      const { error } = await supabase.auth.signInAnonymously();
      // Server components rendered before the session existed; let them see it.
      if (!error && !cancelled) router.refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);
  return null;
}
