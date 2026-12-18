import type { Metadata } from "next";

import { getT } from "@/lib/i18n/server";

import { InterviewGame } from "@/components/cv/interview-game";
import { getProfile } from "@/lib/identity/profile";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("meta.first") };
}

export default async function FirstResumePage() {
  const profile = await getProfile().catch(() => null);
  return <InterviewGame consented={Boolean(profile?.consentAt)} />;
}
