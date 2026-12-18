/**
 * Draws the pixel cursors (arrow, hand, pressed hand) as PNGs in
 * public/cursors. Each art pixel becomes a 2x2 block; a soft purple shadow
 * sits one pixel down-right. Run: node scripts/make-cursors.mjs
 */
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const SCALE = 2;
const COLOURS = {
  O: [46, 16, 101, 255], // outline, deep purple
  F: [139, 92, 246, 255], // fill, primary
  H: [221, 214, 254, 255], // highlight
  D: [109, 40, 217, 255], // pressed fill
  S: [46, 16, 101, 90], // shadow
  R: [239, 68, 68, 255], // not allowed
};

const ARROW = [
  "O...........",
  "OO..........",
  "OHO.........",
  "OHFO........",
  "OHFFO.......",
  "OHFFFO......",
  "OHFFFFO.....",
  "OHFFFFFO....",
  "OHFFFFFFO...",
  "OHFFFFFFFO..",
  "OHFFFFFFFFO.",
  "OHFFFFFOOOOO",
  "OHFFOFFO....",
  "OHFO.OFFO...",
  "OHO..OFFO...",
  "OO....OFFO..",
  "O.....OFFO..",
  ".......OO...",
];

const HAND = [
  "......OO........",
  ".....OHFO.......",
  ".....OHFO.......",
  ".....OHFO.......",
  ".....OHFOOO.....",
  ".....OHFOHFOOO..",
  ".....OHFOHFOHFO.",
  "..OO.OHFOHFOHFOO",
  ".OHFOOHFFHFFHFHO",
  ".OHFFOHFFFFFFFFO",
  "..OHFFHFFFFFFFFO",
  "..OHFFFFFFFFFFFO",
  "...OHFFFFFFFFFO.",
  "...OHFFFFFFFFFO.",
  "....OHFFFFFFFO..",
  "....OHFFFFFFFO..",
  ".....OOOOOOOO...",
];

// I-beam for text fields: hotspot at the middle (4 9 at 2x).
const TEXT = [
  "OOO.OOO",
  "OHFOFHO",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "..OFO..",
  "OHFOFHO",
  "OOO.OOO",
];

// Not allowed: a ring with a bar, in red so it reads as "no" at a glance.
const NO = [
  "....OOOOO....",
  "..OORRRRROO..",
  ".ORROOOOORRO.",
  ".ORO....ORRO.",
  "ORO....ORRORO",
  "ORO...ORRO.RO",
  "ORO..ORRO..RO",
  "ORO.ORRO...RO",
  "OROORRO....RO",
  ".ORRRO....RO.",
  ".ORRO....ORO.",
  "..OORRRRROO..",
  "....OOOOO....",
];

function render(rows, swap = {}) {
  const w = (rows[0].length + 1) * SCALE;
  const h = (rows.length + 1) * SCALE;
  const px = new Uint8Array(w * h * 4);
  const put = (x, y, c) => {
    for (let dy = 0; dy < SCALE; dy++)
      for (let dx = 0; dx < SCALE; dx++) px.set(c, ((y * SCALE + dy) * w + x * SCALE + dx) * 4);
  };
  const at = (x, y) => (rows[y] && rows[y][x]) || ".";
  // Shadow first, under the art.
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== "." && at(x + 1, y + 1) === ".") put(x + 1, y + 1, COLOURS.S);
    }),
  );
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== ".") put(x, y, COLOURS[swap[ch] ?? ch]);
    }),
  );
  return png(w, h, px);
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

writeFileSync("public/cursors/arrow.png", render(ARROW));
writeFileSync("public/cursors/hand.png", render(HAND));
// Pressed: the hand drops a pixel and darkens, like a key going down.
writeFileSync("public/cursors/hand-press.png", render(["................", ...HAND.slice(0, -1)], { F: "D", H: "F" }));
writeFileSync("public/cursors/text.png", render(TEXT));
writeFileSync("public/cursors/no.png", render(NO));
console.log("Wrote 5 cursors");
