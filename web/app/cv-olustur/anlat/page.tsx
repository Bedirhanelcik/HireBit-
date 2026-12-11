import type { Metadata } from "next";

import { ChatStudio } from "@/components/cv/chat-studio";
import { getProfile } from "@/lib/identity/profile";

export const metadata: Metadata = { title: "AI'ya anlat" };

export default async function TellPage() {
  const profile = await getProfile().catch(() => null);
  return <ChatStudio consented={Boolean(profile?.consentAt)} />;
}
