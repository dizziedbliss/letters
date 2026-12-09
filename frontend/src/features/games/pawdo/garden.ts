// The whole garden as one mesh: every still thing is coloured per vertex and merged, so a phone
// draws the world in a single call. Cats are one mesh each.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../realm/scene/toon';
import { CUCUMBER, FISH, HOME_LANES, STARS, START, TRACK, YARDS, ZOOM, gridSpot, type Cell } from './board';
import { SEAT_COLORS } from './colors';

const MINT = '#5fd39a';
const BUTTER = '#ffc83d';
const CREAM = '#fff4dc';
const SAND = '#e8c48a';

/** Top of a track tile, and of a yard's courtyard. */
export const TILE_TOP = 0.3;
export const YARD_TOP = 0.52;

/** Grid [column, row] to the scene: the board is centred, row 0 is the far side. */
export const world = ([c, r]: Cell): [number, number] => [c - 7, r - 7];

type Vec = [number, number, number];

function bag() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geometry: THREE.BufferGeometry, color: string, at: Vec, turn: Vec = [0, 0, 0], scale: Vec = [1, 1, 1]) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale)));
    const c = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
    geometry.dispose();
  };
  const merge = () => {
    const all = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    return all;
  };
  return { add, merge };
}
type Add = ReturnType<typeof bag>['add'];

const box = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 1, r);
const ball = (r: number, detail = 9) => new THREE.SphereGeometry(r, detail, Math.max(5, detail - 4));
const cone = (r: number, h: number, sides = 8) => new THREE.ConeGeometry(r, h, sides);
const post = (r: number, h: number, sides = 10) => new THREE.CylinderGeometry(r, r, h, sides);
const disc = (r: number, sides = 14) => new THREE.CircleGeometry(r, sides);
const FLAT: Vec = [-Math.PI / 2, 0, 0];

/** A flat shape lying on a tile, drawn with y pointing away from you. */
function decal(points: [number, number][]) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  return new THREE.ShapeGeometry(s);
}
const star = () =>
  decal(Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.15 : 0.34;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }));

function paw(add: Add, x: number, y: number, z: number, color: string) {
  add(disc(0.17), color, [x, y, z + 0.07], FLAT, [1.15, 0.95, 1]);
  [[-0.21, -0.1], [-0.07, -0.21], [0.09, -0.21], [0.22, -0.1]].forEach(([dx, dz]) => add(disc(0.075), color, [x + dx, y, z + dz], FLAT));
}

// --- the track --------------------------------------------------------------------------------

function tiles(add: Add, chaos: boolean) {
  // the path's bed, a plus shape under the tiles
  add(box(3.25, 0.18, 15.25), SAND, [0, 0.07, 0]);
  add(box(15.25, 0.18, 3.25), SAND, [0, 0.065, 0]);

  const tile = (cell: Cell, color: string) => {
    const [x, z] = world(cell);
    add(box(0.9, 0.2, 0.9), color, [x, 0.2, z]);
    return [x, TILE_TOP + 0.006, z] as Vec;
  };
  // each corner's colour owns a start square: yours, theirs, and the two spare
  const starts: Record<number, string> = { [START[0]]: SEAT_COLORS[0], [START[1]]: SEAT_COLORS[1], 13: MINT, 39: BUTTER };

  TRACK.forEach((cell, i) => {
    const at = tile(cell, starts[i] ?? CREAM);
    const [x, y, z] = at;
    if (i === START[0] || i === START[1]) paw(add, x, y, z, '#ffffff');
    else if (i in starts) add(star(), '#ffffff', at, FLAT);
    else if (STARS.includes(i)) add(star(), BUTTER, at, FLAT);
    else if (chaos && ZOOM.includes(i)) {
      // a double arrow, pointing the way round
      const [nx, nz] = world(TRACK[(i + 1) % TRACK.length]);
      const heading = Math.atan2(-(nx - x), -(nz - z));
      [0.12, -0.14].forEach((shift) =>
        add(decal([[0, 0.24], [0.26, -0.04], [0.14, -0.1], [0, 0.07], [-0.14, -0.1], [-0.26, -0.04]]), '#35b56f', [x - Math.sin(heading) * shift, y, z - Math.cos(heading) * shift], [-Math.PI / 2, 0, heading]),
      );
    } else if (chaos && CUCUMBER.includes(i)) {
      add(new THREE.CapsuleGeometry(0.13, 0.4, 3, 8), '#3d9b46', [x, y + 0.07, z], [0, 0, Math.PI / 2 - 0.5], [1, 1, 0.8]);
      [[-0.12, 0.02], [0.04, -0.05], [0.14, 0.04]].forEach(([dx, dz]) => add(ball(0.03, 6), '#c8ee8e', [x + dx, y + 0.17, z + dz]));
    } else if (chaos && FISH.includes(i)) {
      add(disc(0.2), '#4fb4e8', [x - 0.06, y, z], FLAT, [1.35, 0.85, 1]);
      add(decal([[0, 0], [0.2, 0.18], [0.2, -0.18]]), '#4fb4e8', [x + 0.14, y, z], FLAT);
      add(disc(0.035), '#17324a', [x - 0.19, y + 0.004, z - 0.03], FLAT);
    }
  });

  // home lanes: yours and theirs are walked; the side two are for looks
  HOME_LANES.forEach((lane, seat) => lane.forEach((cell) => tile(cell, SEAT_COLORS[seat])));
  for (let i = 1; i <= 5; i++) {
    tile([i, 7], MINT);
    tile([14 - i, 7], BUTTER);
  }
}

function centre(add: Add) {
  add(box(3, 0.22, 3, 0.04), CREAM, [0, 0.22, 0]);
  // four wedges, one per side
  [SEAT_COLORS[0], BUTTER, SEAT_COLORS[1], MINT].forEach((color, i) =>
    add(decal([[0, 0], [-1.45, -1.45], [1.45, -1.45]]), color, [0, 0.34, 0], [-Math.PI / 2, 0, (i * Math.PI) / 2]),
  );
  // the ball of yarn everyone is racing to
  add(ball(0.58, 20), '#ff8fb8', [0, 0.86, 0]);
  [[0.3, 0.2], [1.5, 0.9], [2.4, -0.6], [0.9, -1.2], [1.9, 0.1]].forEach(([a, b]) =>
    add(new THREE.TorusGeometry(0.575, 0.028, 5, 40), '#e0608f', [0, 0.86, 0], [a, b, 0]),
  );
  add(post(0.46, 0.08, 20), BUTTER, [0, 0.38, 0]);
}

// --- the corners ------------------------------------------------------------------------------

function castle(add: Add, cell: Cell, color: string) {
  const [x, z] = world(cell);
  add(box(5.5, 0.36, 5.5, 0.14), color, [x, 0.18, z]);
  add(box(4.4, 0.2, 4.4, 0.1), CREAM, [x, 0.4, z]);
  for (let cat = 0; cat < 4; cat++) {
    const [px, pz] = world(gridSpot(YARDS.indexOf(cell), cat, -1));
    add(post(0.55, 0.06, 20), color, [px, 0.51, pz]);
    add(post(0.4, 0.07, 20), '#ffffff', [px, 0.512, pz]);
  }
  // towers with cat-eared roofs. Only the outer corner's is tall: the others stand beside the
  // track and must never hide a cat on it
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const outer = sx === Math.sign(x) && sz === Math.sign(z);
    const [h, r] = outer ? [1.5, 0.46] : [0.5, 0.34];
    const [tx, tz] = [x + sx * 2.35, z + sz * 2.35];
    add(post(r, h, 14), CREAM, [tx, h / 2, tz]);
    add(post(r * 1.14, 0.14, 14), color, [tx, h, tz]);
    add(cone(r * 1.22, r * 1.4, 14), color, [tx, h + r * 0.76, tz]);
    [-1, 1].forEach((ear) => add(cone(r * 0.32, r * 0.78, 4), color, [tx + ear * r * 0.6, h + r * 1.25, tz], [0, 0, -ear * 0.35]));
    if (outer) add(box(0.18, 0.3, 0.04), '#6b4a7a', [tx, h * 0.55, tz + r - 0.01]);
  });
  // low walls with battlements on three sides
  for (let i = -1.5; i <= 1.5; i++) {
    add(box(0.5, 0.28, 0.3), color, [x + i, 0.5, z - 2.35]);
    add(box(0.3, 0.28, 0.5), color, [x - 2.35, 0.5, z + i]);
    add(box(0.3, 0.28, 0.5), color, [x + 2.35, 0.5, z + i]);
  }
}

function camp(add: Add) {
  const [x, z] = world([2.5, 2.5]);
  add(box(5.3, 0.14, 5.3, 0.06), '#b9e374', [x, 0.07, z]);
  add(cone(1.7, 2.1, 4), '#ff9f43', [x - 0.6, 1.15, z - 0.5], [0, Math.PI / 4 + 0.25, 0]);
  add(cone(0.62, 1.1, 3), '#6b3f2a', [x - 0.35, 0.62, z + 0.42], [0, 0.25, 0]);
  add(post(0.04, 0.6, 6), '#7a4a2a', [x - 0.6, 2.35, z - 0.5]);
  add(decal([[0, 0], [0.5, 0.16], [0, 0.32]]), SEAT_COLORS[0], [x - 0.58, 2.3, z - 0.5]);
  // campfire
  const [fx, fz] = [x + 1.35, z + 1.2];
  for (let i = 0; i < 7; i++) add(ball(0.15, 6), '#b8b0a0', [fx + Math.cos(i) * 0.45, 0.2, fz + Math.sin(i) * 0.45]);
  add(post(0.09, 0.8, 7), '#8a5a33', [fx, 0.24, fz], [0, 0.7, Math.PI / 2]);
  add(post(0.09, 0.8, 7), '#8a5a33', [fx, 0.26, fz], [0, -0.7, Math.PI / 2]);
  add(cone(0.24, 0.62, 7), '#ff7a2f', [fx, 0.58, fz]);
  add(cone(0.13, 0.4, 7), '#ffd84a', [fx + 0.03, 0.55, fz + 0.12]);
  // a cardboard box, because cats
  const [bx, bz] = [x + 1.3, z - 1.4];
  add(box(1.1, 0.62, 0.9, 0.02), '#d4a368', [bx, 0.45, bz], [0, -0.3, 0]);
  add(box(0.9, 0.02, 0.7, 0.005), '#8a6236', [bx, 0.77, bz], [0, -0.3, 0]);
}

function pond(add: Add) {
  const [x, z] = world([11.5, 11.5]);
  add(post(2.55, 0.12, 32), '#e8d9a8', [x, 0.06, z]);
  add(post(2.25, 0.14, 32), '#4fc3ec', [x, 0.08, z]);
  add(disc(1.3), '#7fd6f5', [x - 0.35, 0.157, z - 0.3], FLAT);
  [[-1, 0.7, 0.45], [0.9, -0.9, 0.36], [0.5, 1.2, 0.3]].forEach(([dx, dz, r]) => add(post(r, 0.05, 16), '#57b85a', [x + dx, 0.18, z + dz]));
  add(ball(0.17, 8), '#ff9ec4', [x - 1, 0.32, z + 0.7]);
  add(ball(0.08, 8), BUTTER, [x - 1, 0.46, z + 0.7]);
  [[0.1, -0.2, 0.4], [-0.5, -1.1, 2.4]].forEach(([dx, dz, turn]) => {
    add(ball(0.26, 10), '#ff8a3d', [x + dx, 0.16, z + dz], [0, turn, 0], [1.6, 0.35, 0.8]);
    add(cone(0.2, 0.3, 4), '#ff8a3d', [x + dx - Math.cos(turn) * 0.52, 0.16, z + dz + Math.sin(turn) * 0.52], [0, turn, -Math.PI / 2], [0.3, 1, 1]);
  });
  [[1.8, 0.9], [2, 0.5], [1.9, 1.35]].forEach(([dx, dz]) => {
    add(post(0.035, 0.9, 5), '#4a9a4e', [x + dx, 0.5, z + dz]);
    add(new THREE.CapsuleGeometry(0.08, 0.22, 3, 6), '#8a5a33', [x + dx, 1, z + dz]);
  });
}

// --- the surroundings -------------------------------------------------------------------------

function meadow(add: Add) {
  add(new THREE.PlaneGeometry(140, 140), '#96d65c', [0, -0.02, 0], FLAT);
  const r = rng(20261209);
  const spot = (inner: number, outer: number): [number, number] => {
    for (;;) {
      const x = (r() - 0.5) * outer * 2;
      const z = (r() - 0.5) * outer * 2.6;
      if (Math.max(Math.abs(x), Math.abs(z)) > inner) return [x, z];
    }
  };
  for (let i = 0; i < 60; i++) {
    const [x, z] = spot(8.4, 22);
    add(disc(0.6 + r() * 1.6), r() > 0.5 ? '#8ccf52' : '#a3de68', [x, -0.012 + r() * 0.008, z], FLAT);
  }
  for (let i = 0; i < 80; i++) {
    const [x, z] = spot(9.2, 20);
    const s = 0.7 + r() * 0.8;
    const leaf = ['#3fa65a', '#52b963', '#2f8f63', '#6cc24f'][Math.floor(r() * 4)];
    add(post(0.16 * s, 0.7 * s, 6), '#8a5a33', [x, 0.35 * s, z]);
    if (r() > 0.45) {
      add(cone(0.8 * s, 1.2 * s), leaf, [x, 1.15 * s, z]);
      add(cone(0.6 * s, s), leaf, [x, 1.75 * s, z]);
    } else {
      add(ball(0.72 * s), leaf, [x, 1.2 * s, z]);
      add(ball(0.45 * s), leaf, [x + 0.4 * s, 0.9 * s, z + 0.2 * s]);
    }
  }
  for (let i = 0; i < 150; i++) {
    const [x, z] = spot(7.9, 14);
    const petal = ['#ffffff', '#ffd84a', '#ff9ec4'][Math.floor(r() * 3)];
    add(disc(0.14, 7), petal, [x, 0.03, z], FLAT);
    add(disc(0.05, 6), '#ffb12f', [x, 0.04, z], FLAT);
  }
  for (let i = 0; i < 14; i++) {
    const [x, z] = spot(8.5, 12);
    add(post(0.1, 0.3, 8), CREAM, [x, 0.15, z]);
    add(new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#ff5d5d', [x, 0.28, z]);
    add(ball(0.055, 6), '#ffffff', [x + 0.1, 0.55, z + 0.12]);
    add(ball(0.045, 6), '#ffffff', [x - 0.13, 0.52, z]);
  }
  // two loose balls of yarn
  [[-8.9, 3.5, '#ffb347'], [8.8, -3, '#b18cff']].forEach(([x, z, color]) => {
    add(ball(0.55), color as string, [x as number, 0.55, z as number]);
    add(new THREE.TorusGeometry(0.55, 0.03, 5, 28), '#ffffff', [x as number, 0.55, z as number], [1.1, 0.4, 0]);
  });
}

export function buildGarden(chaos: boolean): THREE.BufferGeometry {
  const { add, merge } = bag();
  meadow(add);
  tiles(add, chaos);
  centre(add);
  YARDS.forEach((cell, seat) => castle(add, cell, SEAT_COLORS[seat]));
  camp(add);
  pond(add);
  return merge();
}

/** A round little cat, facing +z, standing on y = 0. */
export function buildCat(fur: string): THREE.BufferGeometry {
  const { add, merge } = bag();
  const belly = '#fff8ee';
  add(ball(0.27, 14), fur, [0, 0.27, -0.02], [0, 0, 0], [1, 1.05, 0.95]);
  add(ball(0.17, 12), belly, [0, 0.22, 0.13], [0, 0, 0], [1, 1.1, 0.75]);
  add(ball(0.27, 16), fur, [0, 0.66, 0.02], [0, 0, 0], [1.08, 0.92, 0.95]);
  [-1, 1].forEach((side) => {
    add(cone(0.11, 0.22, 4), fur, [side * 0.18, 0.9, 0], [0, 0, -side * 0.38]);
    add(cone(0.06, 0.13, 4), '#ff9ec4', [side * 0.172, 0.88, 0.045], [0, 0, -side * 0.38], [1, 1, 0.6]);
    add(ball(0.052, 10), '#2a1a35', [side * 0.11, 0.69, 0.262], [0, 0, 0], [0.9, 1.2, 0.55]);
    add(ball(0.017, 6), '#ffffff', [side * 0.11 + 0.017, 0.715, 0.292]);
    add(ball(0.04, 8), '#ff9ec4', [side * 0.19, 0.6, 0.225], [0, 0, 0], [1.2, 0.7, 0.4]);
    add(ball(0.09, 8), belly, [side * 0.13, 0.06, 0.19], [0, 0, 0], [1, 0.7, 1.2]);
  });
  add(ball(0.09, 10), belly, [0, 0.57, 0.235], [0, 0, 0], [1.25, 0.8, 0.6]);
  add(ball(0.028, 8), '#ff6f9f', [0, 0.605, 0.29], [0, 0, 0], [1.3, 0.9, 0.8]);
  add(new THREE.TorusGeometry(0.19, 0.032, 6, 24), '#ffd23f', [0, 0.45, 0.02], FLAT);
  add(ball(0.05, 8), '#ffd23f', [0, 0.42, 0.22]);
  const tail = new THREE.CatmullRomCurve3(
    [[0, 0.14, -0.24], [0.14, 0.14, -0.38], [0.27, 0.32, -0.3], [0.26, 0.54, -0.22]].map((p) => new THREE.Vector3(...(p as Vec))),
  );
  add(new THREE.TubeGeometry(tail, 16, 0.06, 8), fur, [0, 0, 0]);
  add(ball(0.065, 8), belly, [0.26, 0.55, -0.22]);
  return merge();
}
