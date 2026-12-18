import type { Metadata } from "next";

import { getT } from "@/lib/i18n/server";

import { Simulation } from "@/components/ats/simulation";
import { listApplications, listSavedResumes } from "@/lib/ats/server";
import { getProfile } from "@/lib/identity/profile";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("meta.ats") };
}

export default async function AtsPage({ searchParams }: { searchParams: Promise<{ cv?: string }> }) {
  const { cv } = await searchParams;
  const [savedResumes, applications, profile] = await Promise.all([
    listSavedResumes().catch(() => []),
    listApplications().catch(() => []),
    getProfile().catch(() => null),
  ]);
  return (
    <Simulation savedResumes={savedResumes} applications={applications} consented={Boolean(profile?.consentAt)}
      presetResumeId={cv ?? null}
    />
  );
}
