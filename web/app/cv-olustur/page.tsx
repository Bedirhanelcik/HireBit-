import type { Metadata } from "next";

import { CreateChoices } from "@/components/create/create-choices";

export const metadata: Metadata = { title: "CV Oluştur" };

export default function CreatePage() {
  return <CreateChoices />;
}
