/**
 * 2D pixel scenes for the scenario questions, drawn on a 64x36 grid: a room,
 * the people in it and the thing the question is about. Characters bob and
 * the speech bubbles blink in place. Decorative only; the question is the
 * text next to it.
 */

import { cn } from "@/lib/utils";

type Px = [x: number, y: number, w: number, h: number, fill: string];

const C = {
  ink: "fill-ink",
  white: "fill-white",
  wall: "fill-scene-wall",
  floor: "fill-scene-floor",
  wood: "fill-scene-wood",
  woodDark: "fill-scene-wood-dark",
  sky: "fill-scene-sky",
  skin: "fill-scene-skin",
  skin2: "fill-scene-skin-2",
  hair: "fill-scene-hair",
  hair2: "fill-scene-hair-2",
  plant: "fill-scene-plant",
  purple: "fill-primary",
  glow: "fill-primary-glow",
  deep: "fill-primary-deep",
  soft: "fill-primary-soft",
  red: "fill-score-low",
  amber: "fill-score-mid",
  green: "fill-score-high",
  night: "fill-night",
};

interface PersonOptions {
  shirt: string;
  hair?: string;
  skin?: string;
  armUp?: boolean;
  worried?: boolean;
  happy?: boolean;
  lookDown?: boolean;
}

/** A 9x14 person standing with the feet on `top + 13`. */
function person(x: number, top: number, o: PersonOptions): Px[] {
  const hair = o.hair ?? C.hair;
  const skin = o.skin ?? C.skin;
  const eyeY = top + (o.lookDown ? 4 : 3);
  const px: Px[] = [
    [x + 2, top, 5, 1, hair],
    [x + 1, top + 1, 7, 1, hair],
    [x + 1, top + 2, 1, 2, hair],
    [x + 7, top + 2, 1, 1, hair],
    [x + 2, top + 2, 5, 4, skin],
    [x + 3, eyeY, 1, 1, C.ink],
    [x + 5, eyeY, 1, 1, C.ink],
    // shirt and arms
    [x + 1, top + 6, 7, 5, o.shirt],
    [x + 1, top + 6, 7, 1, C.ink],
    [x, top + 7, 1, 4, skin],
    // legs and shoes
    [x + 2, top + 11, 2, 2, C.ink],
    [x + 5, top + 11, 2, 2, C.ink],
    [x + 1, top + 13, 3, 1, C.ink],
    [x + 5, top + 13, 3, 1, C.ink],
  ];
  px.push(o.armUp ? [x + 8, top + 2, 1, 5, skin] : [x + 8, top + 7, 1, 4, skin]);
  if (o.happy) px.push([x + 3, top + 5, 3, 1, C.ink]);
  else if (o.worried && o.lookDown) px.push([x + 4, top + 5, 2, 1, C.ink]);
  else if (o.worried) px.push([x + 3, top + 5, 1, 1, C.ink], [x + 4, top + 4, 1, 1, C.ink], [x + 5, top + 5, 1, 1, C.ink]);
  else px.push([x + 4, top + 5, 1, 1, C.ink]);
  return px;
}

/** A white speech bubble with a 1px ink frame and a tail at the bottom left. */
function bubble(x: number, y: number, w: number, h: number): Px[] {
  return [
    [x + 1, y, w - 2, 1, C.ink],
    [x + 1, y + h - 1, w - 2, 1, C.ink],
    [x, y + 1, 1, h - 2, C.ink],
    [x + w - 1, y + 1, 1, h - 2, C.ink],
    [x + 1, y + 1, w - 2, h - 2, C.white],
    [x + 1, y + h, 1, 1, C.ink],
    [x, y + h + 1, 1, 1, C.ink],
  ];
}

const QUESTION = (x: number, y: number, fill = C.purple): Px[] => [
  [x, y, 3, 1, fill],
  [x + 2, y + 1, 1, 1, fill],
  [x + 1, y + 2, 1, 1, fill],
  [x + 1, y + 4, 1, 1, fill],
];

const BANG = (x: number, y: number, fill = C.red): Px[] => [
  [x, y, 1, 3, fill],
  [x, y + 4, 1, 1, fill],
];

function room(): Px[] {
  return [
    [0, 0, 64, 30, C.wall],
    [0, 29, 64, 1, C.ink],
    [0, 30, 64, 6, C.floor],
    [0, 32, 64, 1, C.soft],
  ];
}

function plant(x: number): Px[] {
  return [
    [x + 1, 19, 2, 3, C.plant],
    [x, 21, 1, 2, C.plant],
    [x + 3, 20, 1, 3, C.plant],
    [x + 2, 22, 1, 2, C.plant],
    [x, 24, 4, 5, C.woodDark],
    [x, 24, 4, 1, C.ink],
  ];
}

/** Deadline: a calendar with a red X, an unfinished progress bar, a worried teammate. */
function deadline(): { still: Px[]; bob: Px[]; bobLate: Px[]; blink: Px[] } {
  const still: Px[] = [
    ...room(),
    // window
    [12, 3, 12, 9, C.ink],
    [13, 4, 10, 7, C.sky],
    [17, 4, 1, 7, C.ink],
    [13, 7, 10, 1, C.ink],
    // calendar with a red X on the due date
    [39, 3, 13, 13, C.ink],
    [40, 4, 11, 11, C.white],
    [40, 4, 11, 3, C.red],
    [42, 2, 1, 3, C.ink],
    [48, 2, 1, 3, C.ink],
    ...[0, 1, 2].flatMap((row) => [0, 1, 2, 3].map((col): Px => [41 + col * 3, 8 + row * 2, 1, 1, C.ink])),
    [47, 10, 1, 1, C.red],
    [48, 11, 1, 1, C.red],
    [49, 12, 1, 1, C.red],
    [49, 10, 1, 1, C.red],
    [47, 12, 1, 1, C.red],
    // clock
    [29, 3, 7, 7, C.ink],
    [30, 4, 5, 5, C.white],
    [32, 5, 1, 2, C.ink],
    [33, 6, 1, 1, C.red],
    // desk
    [16, 21, 32, 2, C.wood],
    [16, 21, 32, 1, C.woodDark],
    [18, 23, 2, 6, C.woodDark],
    [44, 23, 2, 6, C.woodDark],
    // laptop with a half-full bar
    [22, 13, 13, 8, C.ink],
    [23, 14, 11, 6, C.night],
    [24, 16, 9, 2, C.deep],
    [24, 16, 4, 2, C.amber],
    [21, 20, 15, 1, C.ink],
    // paper stack
    [37, 17, 7, 4, C.white],
    [37, 17, 7, 1, C.ink],
    [38, 18, 5, 1, C.soft],
    [38, 19, 4, 1, C.soft],
    ...plant(58),
  ];
  const bob = [...person(5, 16, { shirt: C.purple }), ...bubble(3, 7, 7, 7), ...QUESTION(5, 8)];
  const bobLate = [...person(48, 16, { shirt: C.glow, hair: C.hair2, skin: C.skin2, worried: true, lookDown: true })];
  const blink: Px[] = [[57, 17, 1, 2, "fill-scene-sky"], [57, 16, 1, 1, "fill-scene-sky"], ...bubble(55, 7, 8, 6), [57, 10, 1, 1, C.ink], [59, 10, 1, 1, C.ink], [61, 10, 1, 1, C.ink]];
  return { still, bob, bobLate, blink };
}

/** First event: an empty plan on the board, two hesitant members, one raising a hand. */
function team(): { still: Px[]; bob: Px[]; bobLate: Px[]; blink: Px[] } {
  const flags: Px[] = Array.from({ length: 9 }, (_, i): Px => [3 + i * 7, 2, 3, 2, [C.purple, C.amber, C.green][i % 3]]);
  const still: Px[] = [
    ...room(),
    [0, 1, 64, 1, C.ink],
    ...flags,
    ...flags.map(([x]): Px => [x + 1, 4, 1, 1, C.ink]),
    // whiteboard with an empty checklist
    [15, 6, 34, 15, C.ink],
    [16, 7, 32, 13, C.white],
    ...[0, 1, 2, 3].flatMap((row): Px[] => [
      [18, 9 + row * 3, 2, 2, C.ink],
      [22, 10 + row * 3, 12 + ((row * 5) % 9), 1, C.soft],
    ]),
    [30, 21, 4, 8, C.woodDark],
    // table with a box of flyers
    [50, 23, 12, 2, C.wood],
    [51, 25, 1, 4, C.woodDark],
    [60, 25, 1, 4, C.woodDark],
    [53, 19, 6, 4, C.amber],
    [53, 19, 6, 1, C.ink],
    ...plant(2),
  ];
  const bob = [...person(27, 16, { shirt: C.purple, armUp: true, happy: true }), ...bubble(37, 7, 5, 7), ...BANG(39, 8, C.purple)];
  const bobLate = [
    ...person(8, 16, { shirt: C.green, hair: C.hair2, skin: C.skin2, lookDown: true }),
    ...person(41, 16, { shirt: C.amber, lookDown: true }),
  ];
  const blink: Px[] = [...bubble(4, 9, 9, 5), [6, 11, 1, 1, C.ink], [8, 11, 1, 1, C.ink], [10, 11, 1, 1, C.ink]];
  return { still, bob, bobLate, blink };
}

/** New tool: a screen full of unknown panels, a "new" star, the intern puzzling it out. */
function tool(): { still: Px[]; bob: Px[]; bobLate: Px[]; blink: Px[] } {
  const still: Px[] = [
    ...room(),
    // shelf with folders
    [3, 7, 12, 1, C.woodDark],
    [4, 3, 2, 4, C.purple],
    [6, 4, 2, 3, C.amber],
    [8, 3, 2, 4, C.green],
    [11, 5, 3, 2, C.glow],
    // big monitor with a new interface
    [17, 3, 30, 17, C.ink],
    [18, 4, 28, 15, C.night],
    [18, 4, 6, 15, C.deep],
    [19, 6, 4, 1, C.glow],
    [19, 8, 4, 1, C.glow],
    [19, 10, 3, 1, C.glow],
    [26, 6, 8, 5, C.purple],
    [36, 6, 8, 5, C.amber],
    [26, 13, 18, 1, C.glow],
    [26, 15, 12, 1, C.glow],
    [30, 20, 4, 2, C.ink],
    [27, 21, 10, 1, C.ink],
    // "new" star on the corner
    [45, 1, 3, 5, C.amber],
    [44, 2, 5, 3, C.amber],
    [46, 3, 1, 1, C.white],
    // desk, keyboard, manual and a mug
    [10, 22, 44, 2, C.wood],
    [10, 22, 44, 1, C.woodDark],
    [12, 24, 2, 5, C.woodDark],
    [50, 24, 2, 5, C.woodDark],
    [24, 21, 14, 1, C.ink],
    [13, 18, 7, 4, C.purple],
    [14, 19, 5, 2, C.white],
    [42, 18, 3, 4, C.white],
    [42, 18, 3, 1, C.ink],
    [45, 19, 1, 2, C.ink],
  ];
  const bob = [...person(54, 16, { shirt: C.purple, armUp: true, worried: true })];
  const bobLate: Px[] = [];
  const blink: Px[] = [...bubble(56, 5, 7, 7), ...QUESTION(58, 6), ...QUESTION(50, 9, C.glow)];
  return { still, bob, bobLate, blink };
}

const SCENES = { deadline, team, conflict: tool } as const;

function Layer({ cells, className }: { cells: Px[]; className?: string }) {
  return (
    <g className={className}>
      {cells.map(([x, y, w, h, fill], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} className={fill} />
      ))}
    </g>
  );
}

export function PixelScene({ scene, className }: { scene: string; className?: string }) {
  const draw = SCENES[scene as keyof typeof SCENES] ?? deadline;
  const { still, bob, bobLate, blink } = draw();
  return (
    <svg
      viewBox="0 0 64 36"
      className={cn("cv-paper block w-full bg-scene-wall [image-rendering:pixelated]", className)}
      shapeRendering="crispEdges"
      aria-hidden
    >
      <Layer cells={still} />
      <Layer cells={bobLate} className="px-bob-late" />
      <Layer cells={bob} className="px-bob" />
      <Layer cells={blink} className="px-blink" />
    </svg>
  );
}
