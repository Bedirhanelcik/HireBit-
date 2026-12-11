"use client";

/**
 * CV'lerim / Başvurularım (plan 2.4): profile card, saved resumes,
 * applications, and what the agents remember, each removable.
 */

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { SceneEnter } from "@/components/motion/scene-enter";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { SceneHeader } from "@/components/scene/scene-header";
import type { Memory } from "@/lib/ai/memory";
import type { ApplicationSummary, SavedResume } from "@/lib/ats/types";
import type { Profile } from "@/lib/identity/profile";
import { playSound } from "@/lib/sound/sound-manager";

const date = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });

const CATEGORY: Record<string, string> = {
  goal: "Hedef",
  preference: "Tercih",
  skill: "Beceri",
  background: "Geçmiş",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="text-3xl font-bold">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="border-[3px] border-dashed border-ink/30 p-5 text-muted">{children}</p>;
}

export function History({
  resumes: initialResumes,
  applications,
  profile,
  memories: initialMemories,
}: {
  resumes: SavedResume[];
  applications: ApplicationSummary[];
  profile: Profile | null;
  memories: Memory[] | null;
}) {
  const [resumes, setResumes] = useState(initialResumes);
  const [memories, setMemories] = useState(initialMemories);
  const [error, setError] = useState<string | null>(null);

  async function remove(url: string, onDone: () => void) {
    setError(null);
    const response = await fetch(url, { method: "DELETE" }).catch(() => null);
    if (response?.ok) {
      playSound("puf");
      onDone();
    } else setError("Silinemedi. Biraz sonra tekrar dene.");
  }

  const name = [profile?.firstName, profile?.lastName].filter(Boolean).join(" ");
  return (
    <main id="main" className="bg-grid min-h-dvh">
      <SceneHeader />
      <SceneEnter className="mx-auto max-w-5xl px-4 pb-32 pt-4 sm:px-6">
        <h1 className="text-4xl font-bold sm:text-6xl">CV&apos;lerim ve Başvurularım</h1>

        <PixelCard className="mt-8" innerClassName="flex items-center gap-5 bg-paper p-6">
          <span className="grid size-16 place-items-center bg-primary font-pixel text-3xl text-paper">
            {(profile?.firstName ?? "?").charAt(0).toUpperCase()}
          </span>
          <div>
            <p className="font-pixel text-2xl">{name || "İsimsiz ziyaretçi"}</p>
            <p className="text-muted">
              {profile ? `İlk kayıt: ${date(profile.createdAt)}` : "Henüz kayıt yok."}
              {profile && !profile.consentAt ? " · İletişim bilgisi saklanmıyor." : ""}
            </p>
          </div>
        </PixelCard>

        {error ? (
          <p role="alert" className="mt-6 border-[3px] border-danger p-4 text-danger">
            {error}
          </p>
        ) : null}

        <Section title="CV'lerim">
          {resumes.length ? (
            <ul className="grid gap-4 sm:grid-cols-2">
              <AnimatePresence>
                {resumes.map((resume) => (
                  <motion.li
                    key={resume.id}
                    exit={{ scale: 0.3, rotate: -8, opacity: 0 }}
                    transition={{ duration: 0.45 }}
                  >
                    <PixelCard innerClassName="flex h-full flex-col gap-4 bg-paper p-5">
                      <div className="flex items-start gap-3">
                        <PixelIcon name="cv" size={36} />
                        <div>
                          <p className="font-pixel text-xl">{resume.title}</p>
                          <p className="text-sm text-muted">{date(resume.createdAt)} · Yüklendi</p>
                        </div>
                      </div>
                      <div className="mt-auto flex flex-wrap gap-3">
                        <PixelButton href="/ats-simulasyonu" size="sm" variant="secondary">
                          Bu CV ile başvur
                        </PixelButton>
                        <PixelButton
                          size="sm"
                          variant="danger"
                          iconLeft="trash"
                          sound={null}
                          onClick={() =>
                            void remove(`/api/ats/resumes/${resume.id}`, () =>
                              setResumes((list) => list.filter((r) => r.id !== resume.id)),
                            )
                          }
                          aria-label={`${resume.title} CV'sini sil`}
                        >
                          Sil
                        </PixelButton>
                      </div>
                    </PixelCard>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          ) : (
            <Empty>Kayıtlı CV yok. ATS simülasyonunda CV&apos;ni kaydedebilirsin.</Empty>
          )}
        </Section>

        <Section title="Başvurularım">
          {applications.length ? (
            <ul className="space-y-3">
              {applications.map((application) => (
                <li key={application.id}>
                  <PixelCard innerClassName="flex items-center justify-between gap-4 bg-paper p-4">
                    <div className="min-w-0">
                      <p className="truncate font-pixel text-xl">{application.title}</p>
                      <p className="text-sm text-muted">
                        {application.company} · {date(application.createdAt)}
                      </p>
                    </div>
                    <span className="font-pixel text-3xl">{application.score ?? "–"}</span>
                  </PixelCard>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Henüz başvuru yok.</Empty>
          )}
        </Section>

        <Section title="Hakkımda hatırlananlar">
          <p className="-mt-2 mb-5 text-muted">
            Ajanlar sohbetlerden kalıcı tercihlerini hatırlar. Sağlık, inanç, siyasi görüş gibi hassas bilgiler hiç
            saklanmaz. İstemediğini sil.
          </p>
          {memories === null ? (
            <Empty>Hafıza şu an görüntülenemiyor.</Empty>
          ) : memories.length ? (
            <ul className="space-y-3">
              <AnimatePresence>
                {memories.map((memory) => (
                  <motion.li key={memory.id} exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.3 }}>
                    <PixelCard innerClassName="flex items-center justify-between gap-4 bg-paper p-4">
                      <p>
                        <span className="mr-2 border-2 border-primary px-1.5 font-pixel text-xs text-primary">
                          {CATEGORY[memory.category] ?? memory.category}
                        </span>
                        {memory.content}
                      </p>
                      <button
                        type="button"
                        aria-label={`Unut: ${memory.content}`}
                        className="grid size-10 shrink-0 place-items-center border-[3px] border-ink hover:border-danger hover:text-danger"
                        onClick={() =>
                          void remove(`/api/memories/${memory.id}`, () =>
                            setMemories((list) => (list ?? []).filter((m) => m.id !== memory.id)),
                          )
                        }
                      >
                        <PixelIcon name="close" size={18} />
                      </button>
                    </PixelCard>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          ) : (
            <Empty>Henüz hatırlanan bir şey yok.</Empty>
          )}
        </Section>
      </SceneEnter>
    </main>
  );
}
