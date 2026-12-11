import type { Metadata } from "next";

import { InterviewGame } from "@/components/cv/interview-game";
import { getProfile } from "@/lib/identity/profile";

export const metadata: Metadata = { title: "İlk CV'm" };

export default async function FirstResumePage() {
  const profile = await getProfile().catch(() => null);
  return <InterviewGame consented={Boolean(profile?.consentAt)} />;
}
