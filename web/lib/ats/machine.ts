/**
 * The ATS simulation as a state machine (plan 2.3). One reducer holds every
 * screen and every transition, so a screen cannot be reached from a state
 * that has not earned it (no result without an application, no list without
 * a matched resume).
 */

import { LOW_SCORE } from "@/lib/ats/labels";
import type { AnalyzedResume, ApplicationSummary, RankedJob, SavedResume } from "@/lib/ats/types";

export type Phase = "welcome" | "upload" | "matching" | "list" | "result" | "history";

export type Advice =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; summary: string; nextSteps: string[] }
  | { state: "failed"; message: string };

export interface CurrentApplication {
  job: RankedJob;
  /** Null until the database confirms, or when it could not be stored. */
  id: string | null;
  advice: Advice;
}

export interface SimState {
  phase: Phase;
  threadId: string;
  file: File | null;
  /** A saved resume picked instead of a file. */
  savedPick: SavedResume | null;
  resume: AnalyzedResume | null;
  jobs: RankedJob[];
  error: string | null;
  /** Postings whose detail panel or apply prompt is open. */
  detail: RankedJob | null;
  confirm: RankedJob | null;
  current: CurrentApplication | null;
  /** A past application opened from the list; shown without a fresh score. */
  viewing: ApplicationSummary | null;
  applications: ApplicationSummary[];
  savedResumes: SavedResume[];
  /** Asked once per visit; the profile keeps the answer. */
  consentAsked: boolean;
  /** The matched resume, once saved. */
  saved: { resumeId: string; versionId: string } | null;
}

export type SimEvent =
  | { type: "CHOOSE_UPLOAD" }
  | { type: "SHOW_HISTORY" }
  | { type: "FILE"; file: File }
  | { type: "PICK_SAVED"; resume: SavedResume }
  | { type: "CLEAR_RESUME" }
  | { type: "MATCH" }
  | { type: "MATCHED"; resume: AnalyzedResume; jobs: RankedJob[]; threadId: string }
  | { type: "FAILED"; message: string }
  | { type: "SHOW_LIST" }
  | { type: "OPEN_DETAIL"; job: RankedJob }
  | { type: "CLOSE_DETAIL" }
  | { type: "APPLY"; job: RankedJob }
  | { type: "CANCEL_APPLY" }
  | { type: "APPLIED"; job: RankedJob; id: string | null; applications?: ApplicationSummary[] }
  | { type: "ADVICE_LOADING" }
  | { type: "ADVICE"; summary: string; nextSteps: string[] }
  | { type: "ADVICE_FAILED"; message: string }
  | { type: "VIEW_APPLICATION"; application: ApplicationSummary }
  | { type: "CONSENT_ASKED" }
  | { type: "SAVED"; resumeId: string; versionId: string }
  | { type: "RESTART" };

export function initialState(input: {
  savedResumes: SavedResume[];
  applications: ApplicationSummary[];
  consented: boolean;
  threadId: string;
  presetResumeId?: string | null;
}): SimState {
  return {
    phase: "welcome",
    threadId: input.threadId,
    file: null,
    savedPick: input.savedResumes.find((r) => r.id === input.presetResumeId) ?? null,
    resume: null,
    jobs: [],
    error: null,
    detail: null,
    confirm: null,
    current: null,
    viewing: null,
    applications: input.applications,
    savedResumes: input.savedResumes,
    consentAsked: input.consented,
    saved: null,
  };
}

/** Whether applying needs a stop first: a low score, or the one-time consent. */
export function needsConfirm(state: SimState, job: RankedJob): boolean {
  return job.match.score < LOW_SCORE || !state.consentAsked;
}

export function reduce(state: SimState, event: SimEvent): SimState {
  switch (event.type) {
    case "CHOOSE_UPLOAD":
      return { ...state, phase: "upload", error: null };
    case "SHOW_HISTORY":
      return state.applications.length ? { ...state, phase: "history" } : state;
    case "FILE":
      return { ...state, file: event.file, savedPick: null, error: null };
    case "PICK_SAVED":
      return { ...state, savedPick: event.resume, file: null, error: null };
    case "CLEAR_RESUME":
      return { ...state, file: null, savedPick: null, resume: null, saved: null, error: null };
    case "MATCH":
      if (state.phase !== "upload" || !(state.file || state.savedPick)) return state;
      return { ...state, phase: "matching", error: null };
    case "MATCHED":
      if (state.phase !== "matching") return state;
      return {
        ...state,
        resume: event.resume,
        jobs: event.jobs,
        threadId: event.threadId,
        saved:
          event.resume.resumeId && event.resume.versionId
            ? { resumeId: event.resume.resumeId, versionId: event.resume.versionId }
            : null,
      };
    case "FAILED":
      return { ...state, phase: state.phase === "matching" ? "upload" : state.phase, error: event.message };
    case "SHOW_LIST":
      if (!state.resume) return state;
      return { ...state, phase: "list", detail: null, confirm: null, viewing: null };
    case "OPEN_DETAIL":
      return { ...state, detail: event.job };
    case "CLOSE_DETAIL":
      return { ...state, detail: null };
    case "APPLY":
      return { ...state, detail: null, confirm: event.job };
    case "CANCEL_APPLY":
      return { ...state, confirm: null };
    case "APPLIED":
      if (!state.resume) return state;
      return {
        ...state,
        phase: "result",
        confirm: null,
        detail: null,
        viewing: null,
        consentAsked: true,
        current: { job: event.job, id: event.id, advice: { state: "idle" } },
        applications: event.applications ?? state.applications,
      };
    case "ADVICE_LOADING":
      return state.current ? { ...state, current: { ...state.current, advice: { state: "loading" } } } : state;
    case "ADVICE":
      return state.current
        ? {
            ...state,
            current: {
              ...state.current,
              advice: { state: "ready", summary: event.summary, nextSteps: event.nextSteps },
            },
          }
        : state;
    case "ADVICE_FAILED":
      return state.current
        ? { ...state, current: { ...state.current, advice: { state: "failed", message: event.message } } }
        : state;
    case "VIEW_APPLICATION":
      return { ...state, phase: state.resume ? state.phase : "history", viewing: event.application };
    case "CONSENT_ASKED":
      return { ...state, consentAsked: true };
    case "SAVED":
      return { ...state, saved: { resumeId: event.resumeId, versionId: event.versionId } };
    case "RESTART":
      return {
        ...state,
        phase: "upload",
        file: null,
        savedPick: null,
        resume: null,
        jobs: [],
        current: null,
        viewing: null,
        detail: null,
        confirm: null,
        saved: null,
        error: null,
      };
  }
}
