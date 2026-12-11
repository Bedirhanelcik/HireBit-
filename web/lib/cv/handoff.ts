"use client";

/** A resume carried from the simulation to "İlana göre CV", for this tab only. */

const KEY = "cvai:handoff";

export interface Handoff {
  structured: unknown;
  text: string | null;
  label: string;
}

export function putHandoff(handoff: Handoff): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(handoff));
  } catch {
    // Storage blocked: the user picks the resume again.
  }
}

export function takeHandoff(): Handoff | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Handoff) : null;
  } catch {
    return null;
  }
}
