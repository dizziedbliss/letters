// The ludo board on a 15×15 grid, [column, row] with row 0 at the far side.
// A cat's `progress` is counted from its own start: -1 in the yard, 0–50 round the track,
// 51–55 up its home lane, 56 home.

export const YARD = -1;
export const LAST = 50; // the last shared square
export const HOME = 56;
export const TRACK_LENGTH = 52;

export type Cell = [number, number];

const run = (from: Cell, to: Cell): Cell[] => {
  const n = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
  return Array.from({ length: n + 1 }, (_, i) => [from[0] + Math.sign(to[0] - from[0]) * i, from[1] + Math.sign(to[1] - from[1]) * i]);
};

/** The 52 shared squares, clockwise from seat 0's start. */
export const TRACK: Cell[] = [
  ...run([6, 13], [6, 9]), ...run([5, 8], [0, 8]), [0, 7],
  ...run([0, 6], [5, 6]), ...run([6, 5], [6, 0]), [7, 0],
  ...run([8, 0], [8, 5]), ...run([9, 6], [14, 6]), [14, 7],
  ...run([14, 8], [9, 8]), ...run([8, 9], [8, 14]), [7, 14], [6, 14],
];

/** Where each seat joins the track: opposite corners. */
export const START = [0, 26] as const;
export const HOME_LANES: Cell[][] = [run([7, 13], [7, 9]), run([7, 1], [7, 5])];
/** The four yard corners; seat 0 sits bottom-left, seat 1 top-right, the other two are scenery. */
export const YARDS: Cell[] = [[2.5, 11.5], [11.5, 2.5]];

/** The track index of a progress that is still on the shared track. */
export const cellOf = (seat: number, progress: number) => (START[seat] + progress) % TRACK_LENGTH;

/** Start squares and stars: nobody gets caught here. */
export const STARS = [8, 21, 34, 47];
export const SAFE = new Set([0, 13, 26, 39, ...STARS]);

// Chaos tiles, as track indices. Each set looks the same from either start.
export const ZOOM = [4, 17, 30, 43];
export const FISH = [6, 19, 32, 45];
export const CUCUMBER = [11, 24, 37, 50];
export const ZOOM_BY = 4;
export const FLEE_BY = 5;

/** Where a cat stands, in grid units. `cat` spreads the yard pads and the finished cats. */
export function gridSpot(seat: number, cat: number, progress: number): Cell {
  if (progress === YARD) {
    const [x, y] = YARDS[seat];
    return [x + (cat % 2 ? 0.95 : -0.95), y + (cat < 2 ? -0.95 : 0.95)];
  }
  if (progress <= LAST) return TRACK[cellOf(seat, progress)];
  if (progress < HOME) return HOME_LANES[seat][progress - LAST - 1];
  return [7 + (cat - 1.5) * 0.62, seat === 0 ? 7.95 : 6.05];
}
