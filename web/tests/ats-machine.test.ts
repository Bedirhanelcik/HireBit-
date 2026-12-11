import { describe, expect, it } from "vitest";

import { initialState, needsConfirm, reduce, type SimState } from "@/lib/ats/machine";
import type { AnalyzedResume, RankedJob } from "@/lib/ats/types";
import run from "./fixtures/ats-run.json";

const jobs = run.outputs.job_search.jobs as unknown as RankedJob[];
const resume = {
  fileName: "cv.pdf",
  resumeId: null,
  versionId: null,
  structured: run.outputs.resume_analysis.structured,
  text: run.outputs.resume_analysis.text,
  pageCount: 1,
  quality: 69,
} as unknown as AnalyzedResume;
const file = new File(["x"], "cv.pdf");

function start(consented = false): SimState {
  return initialState({ savedResumes: [], applications: [], consented, threadId: "t" });
}

function matched(): SimState {
  let state = reduce(start(), { type: "CHOOSE_UPLOAD" });
  state = reduce(state, { type: "FILE", file });
  state = reduce(state, { type: "MATCH" });
  state = reduce(state, { type: "MATCHED", resume, jobs, threadId: "t2" });
  return reduce(state, { type: "SHOW_LIST" });
}

describe("simulation state machine", () => {
  it("walks upload, matching, list and result", () => {
    const state = matched();
    expect(state.phase).toBe("list");
    expect(state.threadId).toBe("t2");
    const applied = reduce(reduce(state, { type: "APPLY", job: jobs[0] }), {
      type: "APPLIED",
      job: jobs[0],
      id: "a1",
    });
    expect(applied.phase).toBe("result");
    expect(applied.current?.id).toBe("a1");
    expect(applied.consentAsked).toBe(true);
    expect(reduce(applied, { type: "SHOW_LIST" }).phase).toBe("list");
  });

  it("cannot match without a resume or show a list without a match", () => {
    const upload = reduce(start(), { type: "CHOOSE_UPLOAD" });
    expect(reduce(upload, { type: "MATCH" }).phase).toBe("upload");
    expect(reduce(upload, { type: "SHOW_LIST" }).phase).toBe("upload");
  });

  it("returns to the upload screen with the reason when matching fails", () => {
    let state = reduce(reduce(start(), { type: "CHOOSE_UPLOAD" }), { type: "FILE", file });
    state = reduce(reduce(state, { type: "MATCH" }), { type: "FAILED", message: "olmadı" });
    expect(state.phase).toBe("upload");
    expect(state.error).toBe("olmadı");
    expect(state.file).toBe(file);
  });

  it("stops before a low score and before the first application", () => {
    const low = { ...jobs[0], match: { ...jobs[0].match, score: 30 } };
    const high = jobs[0];
    expect(needsConfirm(start(true), low)).toBe(true);
    expect(needsConfirm(start(false), high)).toBe(true);
    expect(needsConfirm(start(true), high)).toBe(false);
  });

  it("tracks the advice for the current application", () => {
    let state = reduce(matched(), { type: "APPLIED", job: jobs[0], id: null });
    state = reduce(state, { type: "ADVICE_LOADING" });
    expect(state.current?.advice.state).toBe("loading");
    state = reduce(state, { type: "ADVICE", summary: "İyi", nextSteps: [] });
    expect(state.current?.advice).toEqual({ state: "ready", summary: "İyi", nextSteps: [] });
  });

  it("restarts with nothing left over", () => {
    const state = reduce(reduce(matched(), { type: "SAVED", resumeId: "r", versionId: "v" }), { type: "RESTART" });
    expect(state).toMatchObject({ phase: "upload", resume: null, jobs: [], saved: null, file: null });
  });

  it("offers history only when there is some", () => {
    expect(reduce(start(), { type: "SHOW_HISTORY" }).phase).toBe("welcome");
  });
});
