// The forty squares of the realm, and where each one sits in 3D.
// Prices and rents follow the classic economics; names, realms and art are our own.

export type Realm = 'warren' | 'fen' | 'fae' | 'forge' | 'crimson' | 'sun' | 'elder' | 'dragon';
export type TileKind = 'start' | 'site' | 'waystone' | 'guild' | 'fate' | 'bounty' | 'tax' | 'dungeon' | 'rest' | 'seized';

export interface Tile {
  i: number;
  name: string;
  kind: TileKind;
  realm?: Realm;
  price?: number;
  /** Sites: rent bare, then with 1–4 towers, then with a keep. */
  rent?: number[];
  tax?: number;
}

export const REALMS: Record<Realm, { name: string; color: string; tower: number }> = {
  warren: { name: 'Goblin Warrens', color: '#9a6240', tower: 50 },
  fen: { name: 'Mistfen Marsh', color: '#6fc6d8', tower: 50 },
  fae: { name: 'Fae Hollow', color: '#d65aa6', tower: 100 },
  forge: { name: 'Dwarven Forge', color: '#ee8434', tower: 100 },
  crimson: { name: 'Crimson Keep', color: '#d23c3c', tower: 150 },
  sun: { name: 'Sunspire', color: '#e9c03f', tower: 150 },
  elder: { name: 'Elderwood', color: '#45a862', tower: 200 },
  dragon: { name: "Dragon's Crown", color: '#4a63d8', tower: 200 },
};

const site = (i: number, name: string, realm: Realm, price: number, rent: number[]): Tile => ({ i, name, kind: 'site', realm, price, rent });
const waystone = (i: number, name: string): Tile => ({ i, name, kind: 'waystone', price: 200 });
const guild = (i: number, name: string): Tile => ({ i, name, kind: 'guild', price: 150 });

export const TILES: Tile[] = [
  { i: 0, name: 'The Crossroads Inn', kind: 'start' },
  site(1, 'Mudgut Burrow', 'warren', 60, [2, 10, 30, 90, 160, 250]),
  { i: 2, name: 'Guild Bounty', kind: 'bounty' },
  site(3, 'Gnawbone Tunnels', 'warren', 60, [4, 20, 60, 180, 320, 450]),
  { i: 4, name: "King's Tithe", kind: 'tax', tax: 200 },
  waystone(5, 'Northgate Waystone'),
  site(6, 'Fenlight Ferry', 'fen', 100, [6, 30, 90, 270, 400, 550]),
  { i: 7, name: 'Wild Magic', kind: 'fate' },
  site(8, "Bogwitch's Hut", 'fen', 100, [6, 30, 90, 270, 400, 550]),
  site(9, 'Drowned Chapel', 'fen', 120, [8, 40, 100, 300, 450, 600]),
  { i: 10, name: 'The Dungeon', kind: 'dungeon' },
  site(11, 'Moonpetal Glade', 'fae', 140, [10, 50, 150, 450, 625, 750]),
  guild(12, 'Mage Guild'),
  site(13, 'Pixie Court', 'fae', 140, [10, 50, 150, 450, 625, 750]),
  site(14, "Thornqueen's Bower", 'fae', 160, [12, 60, 180, 500, 700, 900]),
  waystone(15, 'Westwatch Waystone'),
  site(16, 'Anvil Row', 'forge', 180, [14, 70, 200, 550, 750, 950]),
  { i: 17, name: 'Guild Bounty', kind: 'bounty' },
  site(18, 'Deepdelve Mine', 'forge', 180, [14, 70, 200, 550, 750, 950]),
  site(19, 'Ironhold Hall', 'forge', 200, [16, 80, 220, 600, 800, 1000]),
  { i: 20, name: 'Campfire Rest', kind: 'rest' },
  site(21, 'Bloodmoor Gate', 'crimson', 220, [18, 90, 250, 700, 875, 1050]),
  { i: 22, name: 'Wild Magic', kind: 'fate' },
  site(23, 'Bannerfall Barracks', 'crimson', 220, [18, 90, 250, 700, 875, 1050]),
  site(24, 'Crimson Citadel', 'crimson', 240, [20, 100, 300, 750, 925, 1100]),
  waystone(25, 'Eastreach Waystone'),
  site(26, 'Gilded Bazaar', 'sun', 260, [22, 110, 330, 800, 975, 1150]),
  guild(27, "Alchemist's Well"),
  site(28, 'Temple of Dawn', 'sun', 260, [22, 110, 330, 800, 975, 1150]),
  site(29, 'Sunspire Tower', 'sun', 280, [24, 120, 360, 850, 1025, 1200]),
  { i: 30, name: 'Seized by the Watch', kind: 'seized' },
  site(31, 'Mossheart Sanctum', 'elder', 300, [26, 130, 390, 900, 1100, 1275]),
  site(32, 'Hollow Oak Hall', 'elder', 300, [26, 130, 390, 900, 1100, 1275]),
  { i: 33, name: 'Guild Bounty', kind: 'bounty' },
  site(34, 'World-Root Shrine', 'elder', 320, [28, 150, 450, 1000, 1200, 1400]),
  waystone(35, 'Southspire Waystone'),
  { i: 36, name: 'Wild Magic', kind: 'fate' },
  site(37, 'Wyrmscale Pass', 'dragon', 350, [35, 175, 500, 1100, 1300, 1500]),
  { i: 38, name: "Dragon's Toll", kind: 'tax', tax: 100 },
  site(39, "The Dragon's Crown", 'dragon', 400, [50, 200, 600, 1400, 1700, 2000]),
];

export const DUNGEON = 10;
/** One label per kind, for cards and tile faces. */
export const KIND_LABEL: Record<TileKind, string> = {
  start: 'Start',
  site: 'Site',
  waystone: 'Waystone',
  guild: 'Guild',
  fate: 'Wild Magic',
  bounty: 'Guild Bounty',
  tax: 'Tax',
  dungeon: 'Dungeon',
  rest: 'Rest',
  seized: 'The Watch',
};

// ---- Geometry: a square ring of 11 squares a side, GO in the near corner ----

export const CORNER = 1.7; // a corner square's size
export const CELL = 1.05; // an ordinary square's width
export const SIDE = 2 * CORNER + 9 * CELL;
const HALF = SIDE / 2;

export interface Placement {
  x: number;
  z: number;
  /** Turn about Y so the square's outer edge faces out of the board. */
  rotY: number;
  w: number;
  d: number;
}

export function placeOf(i: number): Placement {
  const side = Math.floor(i / 10);
  const k = i % 10;
  const rotY = [0, -Math.PI / 2, Math.PI, Math.PI / 2][side];
  const inner = HALF - CORNER / 2;
  if (k === 0) {
    const corners: [number, number][] = [[inner, inner], [-inner, inner], [-inner, -inner], [inner, -inner]];
    const [x, z] = corners[side];
    return { x, z, rotY, w: CORNER, d: CORNER };
  }
  const along = HALF - CORNER - (k - 0.5) * CELL;
  const spots: [number, number][] = [[along, inner], [-inner, along], [-along, -inner], [inner, -along]];
  const [x, z] = spots[side];
  return { x, z, rotY, w: CELL, d: CORNER };
}

/** Squares a pawn passes through, start excluded, end included. */
export function pathFrom(from: number, steps: number): number[] {
  const out: number[] = [];
  for (let s = 1; s <= steps; s++) out.push((from + s) % 40);
  return out;
}

export const ownable = (t: Tile) => t.kind === 'site' || t.kind === 'waystone' || t.kind === 'guild';

/** How long the dice are in the air; the animation and the clacks both go by it. */
export const THROW_SECONDS = 1.5;
