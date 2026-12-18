import type { Metadata } from "next";

import { getT } from "@/lib/i18n/server";

import { CreateChoices } from "@/components/create/create-choices";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("meta.create") };
}

export default function CreatePage() {
  return <CreateChoices />;
}
