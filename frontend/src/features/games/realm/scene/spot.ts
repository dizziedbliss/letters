import * as THREE from 'three';
import { placeOf } from '../board';

/** How tall a square is; pawns, towers and banners stand on top of it. */
export const TILE_H = 0.22;

/** Where a player's pawn stands on a square; the two of them stand side by side. */
export function spot(i: number, who: number): THREE.Vector3 {
  const p = placeOf(i);
  const off = new THREE.Vector3(who === 0 ? -0.2 : 0.2, 0, 0.12).applyAxisAngle(new THREE.Vector3(0, 1, 0), p.rotY);
  return new THREE.Vector3(p.x + off.x, TILE_H, p.z + off.z);
}
