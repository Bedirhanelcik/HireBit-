/** Profile helpers that run in the browser as well as on the server. */

import { z } from "zod";

export const contactSchema = z.object({
  firstName: z.string().trim().max(80).nullish(),
  lastName: z.string().trim().max(80).nullish(),
  email: z.string().trim().max(254).nullish(),
  phone: z.string().trim().max(40).nullish(),
  city: z.string().trim().max(80).nullish(),
});

export type Contact = z.infer<typeof contactSchema>;

/** Splits "Ad Soyad" the way Turkish names usually go: last word is the surname. */
export function splitFullName(fullName: string | null | undefined): { firstName: string | null; lastName: string | null } {
  const words = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { firstName: null, lastName: null };
  if (words.length === 1) return { firstName: words[0], lastName: null };
  return { firstName: words.slice(0, -1).join(" "), lastName: words[words.length - 1] };
}

/** The contact block of a parsed resume, in profile form. */
export function contactFromResume(contact: {
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
} | null | undefined): Contact {
  const { firstName, lastName } = splitFullName(contact?.full_name);
  const city = contact?.location?.split(",")[0]?.trim() || null;
  return { firstName, lastName, email: contact?.email ?? null, phone: contact?.phone ?? null, city };
}

