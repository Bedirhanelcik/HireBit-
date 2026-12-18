/**
 * Synthesises the interface sounds into one sprite: public/sounds/sfx.wav and
 * lib/sound/sprite.json. Generated here rather than downloaded, so there is
 * no third-party licence to track. Run: node scripts/make-sounds.mjs
 */
import { writeFileSync } from "node:fs";

const RATE = 22050;
const GAP = 0.08;
let seed = 7;
const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
const square = (phase) => (phase % 1 < 0.5 ? 1 : -1);

function tone({ seconds, freq, to = freq, wave = "sine", decay = 8, volume = 0.6, noiseMix = 0 }) {
  const n = Math.floor(seconds * RATE);
  const out = new Float32Array(n);
  let phase = 0;
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const f = freq + (to - freq) * t;
    phase += f / RATE;
    const osc = wave === "square" ? square(phase) * 0.5 : Math.sin(2 * Math.PI * phase);
    low += 0.25 * (noise() - low);
    const attack = Math.min(1, i / (RATE * 0.003));
    out[i] = volume * attack * Math.exp(-decay * t) * ((1 - noiseMix) * osc + noiseMix * low * 2);
  }
  return out;
}

const mix = (...parts) => {
  const out = new Float32Array(Math.max(...parts.map((p) => p.length)));
  for (const p of parts) p.forEach((v, i) => (out[i] += v));
  return out;
};

const join = (...parts) => {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const sounds = {
  click: mix(tone({ seconds: 0.05, freq: 1100, to: 500, wave: "square", decay: 10, volume: 0.5 }),
             tone({ seconds: 0.03, freq: 3000, noiseMix: 1, decay: 12, volume: 0.4 })),
  hover: tone({ seconds: 0.025, freq: 1800, decay: 6, volume: 0.15 }),
  whoosh: tone({ seconds: 0.28, freq: 300, to: 900, noiseMix: 0.9, decay: 3, volume: 0.35 }),
  drop: mix(tone({ seconds: 0.12, freq: 160, to: 55, decay: 9, volume: 0.9 }),
            tone({ seconds: 0.03, freq: 2400, noiseMix: 1, decay: 14, volume: 0.4 })),
  ding: mix(tone({ seconds: 0.6, freq: 1320, decay: 6, volume: 0.35 }),
            tone({ seconds: 0.6, freq: 1980, decay: 8, volume: 0.25 })),
  puf: tone({ seconds: 0.3, freq: 200, to: 80, noiseMix: 1, decay: 7, volume: 0.6 }),
  bonk: tone({ seconds: 0.14, freq: 220, to: 110, wave: "square", decay: 6, volume: 0.5 }),
  type: tone({ seconds: 0.015, freq: 2600, wave: "square", decay: 10, volume: 0.12 }),
  // Soft two-note bubble for opening the assistant, and its gentle way out.
  pop: join(tone({ seconds: 0.07, freq: 620, to: 760, decay: 5, volume: 0.22 }),
            tone({ seconds: 0.12, freq: 930, to: 1180, decay: 6, volume: 0.18 })),
  unpop: tone({ seconds: 0.1, freq: 880, to: 560, decay: 6, volume: 0.16 }),
};

const sprite = {};
const chunks = [];
let cursor = 0;
for (const [name, samples] of Object.entries(sounds)) {
  sprite[name] = [Math.round((cursor / RATE) * 1000), Math.round((samples.length / RATE) * 1000)];
  chunks.push(samples, new Float32Array(Math.floor(GAP * RATE)));
  cursor += samples.length + Math.floor(GAP * RATE);
}

const data = Buffer.alloc(cursor * 2);
let offset = 0;
for (const chunk of chunks) {
  for (const v of chunk) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), offset);
    offset += 2;
  }
}
const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + data.length, 4);
header.write("WAVEfmt ", 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(data.length, 40);
writeFileSync("public/sounds/sfx.wav", Buffer.concat([header, data]));
writeFileSync("lib/sound/sprite.json", JSON.stringify(sprite, null, 2) + "\n");
console.log(`Wrote ${Object.keys(sprite).length} sounds, ${(cursor / RATE).toFixed(2)} s`);
