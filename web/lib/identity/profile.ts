/**
 * The profile behind an anonymous session (plan 4.4).
 *
 * The row itself is created by a trigger when the session starts, empty. The
 * contact details are written only when the person ticks the consent box at
 * their first save or application, and they come from their own resume.
 */

import { contactSchema, type Contact } from "@/lib/identity/profile-shared";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export interface Profile {
  id: string;
  firstName: string | null;
  lastName: string | null;
  consentAt: string | null;
  createdAt: string;
}

export { contactFromResume, contactSchema, splitFullName, type Contact } from "@/lib/identity/profile-shared";

const empty = (value: string | null | undefined) => (value && value.length > 0 ? value : null);

/**
 * Store the details with the consent time. Without consent nothing is
 * written; the database refuses contact details without `consent_at` anyway.
 */
export async function saveProfile(contact: Contact, consent: boolean): Promise<boolean> {
  if (!consent) return false;
  const user = await getCurrentUser();
  if (!user) return false;
  const parsed = contactSchema.parse(contact);
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      first_name: empty(parsed.firstName),
      last_name: empty(parsed.lastName),
      email: empty(parsed.email),
      phone: empty(parsed.phone),
      city: empty(parsed.city),
      consent_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  return !error;
}

export async function getProfile(): Promise<Profile | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, consent_at, created_at")
    .eq("id", user.id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    firstName: data.first_name,
    lastName: data.last_name,
    consentAt: data.consent_at,
    createdAt: data.created_at,
  };
}

/**
 * Whether the "CV'lerim / Başvurularım" button is shown: only once there is
 * at least one saved resume or application.
 */
export async function hasHistory(): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  const supabase = await createClient();
  const [resumes, applications] = await Promise.all([
    supabase.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("applications").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  return (resumes.count ?? 0) + (applications.count ?? 0) > 0;
}
