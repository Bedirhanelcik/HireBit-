import type { Metadata } from "next";

import { getT } from "@/lib/i18n/server";

import { TailorStudio } from "@/components/cv/tailor-studio";
import { listSavedResumes } from "@/lib/ats/server";
import { getProfile } from "@/lib/identity/profile";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("meta.tailor") };
}

async function jobTitle(id: string | undefined) {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("jobs").select("id, title, companies(name)").eq("id", id).maybeSingle();
  if (!data) return null;
  const company = (data.companies as unknown as { name: string } | null)?.name ?? "";
  return { id: data.id, title: data.title, company };
}

export default async function TailorPage({ searchParams }: { searchParams: Promise<{ ilan?: string }> }) {
  const { ilan } = await searchParams;
  const [job, resumes, profile] = await Promise.all([
    jobTitle(ilan).catch(() => null),
    listSavedResumes().catch(() => []),
    getProfile().catch(() => null),
  ]);
  return <TailorStudio presetJob={job} savedResumes={resumes} consented={Boolean(profile?.consentAt)} />;
}
