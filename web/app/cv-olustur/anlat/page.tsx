import type { Metadata } from "next";

import { getT } from "@/lib/i18n/server";

import { ChatStudio } from "@/components/cv/chat-studio";
import { getProfile } from "@/lib/identity/profile";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("meta.tell") };
}

export default async function TellPage() {
  const profile = await getProfile().catch(() => null);
  return <ChatStudio consented={Boolean(profile?.consentAt)} />;
}
