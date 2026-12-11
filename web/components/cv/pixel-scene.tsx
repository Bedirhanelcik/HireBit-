/**
 * Small 2D pixel scenes for the scenario questions: two people and a prop,
 * drawn on a 32x18 grid. Decorative only.
 */

type Px = [number, number, number, number, string];

const INK = "fill-ink";
const SOFT = "fill-primary-soft";
const PRIMARY = "fill-primary";
const GLOW = "fill-primary-glow";
const WARN = "fill-score-mid";

function person(x: number, color: string): Px[] {
  return [
    [x + 1, 6, 4, 4, INK],
    [x + 2, 7, 2, 2, "fill-paper"],
    [x, 10, 6, 6, color],
    [x + 1, 16, 1, 2, INK],
    [x + 4, 16, 1, 2, INK],
  ];
}

const SCENES: Record<string, Px[]> = {
  deadline: [
    ...person(4, PRIMARY),
    ...person(22, GLOW),
    [12, 12, 8, 1, INK],
    [13, 13, 1, 5, INK],
    [18, 13, 1, 5, INK],
    [14, 4, 4, 5, "fill-paper"],
    [14, 4, 4, 1, WARN],
    [15, 6, 2, 1, INK],
  ],
  team: [
    ...person(2, PRIMARY),
    ...person(13, GLOW),
    ...person(24, SOFT),
    [11, 2, 10, 3, WARN],
    [12, 3, 8, 1, INK],
  ],
  conflict: [
    ...person(5, PRIMARY),
    [16, 8, 11, 7, INK],
    [17, 9, 9, 5, GLOW],
    [19, 15, 5, 1, INK],
    [20, 11, 1, 1, INK],
    [23, 11, 1, 1, INK],
    [13, 3, 2, 2, WARN],
    [14, 1, 1, 1, WARN],
  ],
};

export function PixelScene({ scene }: { scene: string }) {
  return (
    <svg viewBox="0 0 32 18" className="w-full border-[3px] border-ink bg-paper" shapeRendering="crispEdges" aria-hidden>
      <rect x={0} y={16} width={32} height={2} className="fill-primary-soft" />
      {(SCENES[scene] ?? []).map(([x, y, w, h, cls], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} className={cls} />
      ))}
    </svg>
  );
}
