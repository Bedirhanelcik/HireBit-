/**
 * One sound player for the whole site (howler.js, one sprite file).
 *
 * Quiet by default (0.4), off when the visitor turned it off, and never louder
 * than one play of the same sound per 80ms. The browser keeps audio locked
 * until the first interaction; howler unlocks it then.
 */

import type { Howl } from "howler";

import sprite from "./sprite.json";

export type SoundName = keyof typeof sprite;

const STORAGE_KEY = "cvai:sound";
const VOLUME = 0.4;
const MIN_GAP_MS = 80;
const HOVER_VOLUME = 0.35;

let howl: Howl | null = null;
let loading: Promise<Howl | null> | null = null;
const lastPlayed = new Map<SoundName, number>();
const listeners = new Set<() => void>();

function readPreference(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

let enabled: boolean | null = null;

export function soundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  if (enabled === null) enabled = readPreference();
  return enabled;
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
  listeners.forEach((listener) => listener());
}

export function onSoundChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function load(): Promise<Howl | null> {
  if (howl) return Promise.resolve(howl);
  loading ??= import("howler")
    .then(({ Howl }) => {
      howl = new Howl({
        src: ["/sounds/sfx.wav"],
        sprite: sprite as unknown as Record<string, [number, number]>,
        volume: VOLUME,
        preload: true,
      });
      return howl;
    })
    .catch(() => null);
  return loading;
}

export function playSound(name: SoundName): void {
  if (!soundEnabled()) return;
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? -Infinity) < MIN_GAP_MS) return;
  lastPlayed.set(name, now);
  void load().then((player) => {
    if (!player) return;
    const id = player.play(name);
    player.volume(name === "hover" ? VOLUME * HOVER_VOLUME : VOLUME, id);
  });
}

/** Warm the sprite after the first interaction so the first click is not late. */
export function preloadSounds(): void {
  if (soundEnabled()) void load();
}
