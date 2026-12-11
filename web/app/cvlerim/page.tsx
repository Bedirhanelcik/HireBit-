import type { Metadata } from "next";

import { History } from "@/components/history/history";
import { listMemories } from "@/lib/ai/memory";
import { listApplications, listSavedResumes } from "@/lib/ats/server";
import { getProfile } from "@/lib/identity/profile";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "CV'lerim ve Başvurularım" };

export default async function HistoryPage() {
  const user = await getCurrentUser().catch(() => null);
  const [resumes, applications, profile, memories] = await Promise.all([
    listSavedResumes().catch(() => []),
    listApplications().catch(() => []),
    getProfile().catch(() => null),
    user ? listMemories(user.id) : Promise.resolve(null),
  ]);
  return <History resumes={resumes} applications={applications} profile={profile} memories={memories} />;
}
