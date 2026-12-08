import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ThreeEvent } from '@react-three/fiber';
import { Outlines } from '@react-three/drei';
import { TILES, placeOf } from '../board';
import type { Holding } from '../game';
import { TILE_H } from './spot';
import { fontsReady, tileTexture } from './textures';
import { INK, ramp } from './toon';

/** All forty squares as one block of stone, so they cost one draw (and one outline) instead of eighty. */
function slabs() {
  const parts = TILES.map((t) => {
    const p = placeOf(t.i);
    return new THREE.BoxGeometry(p.w - 0.04, TILE_H, p.d - 0.04).rotateY(p.rotY).translate(p.x, TILE_H / 2, p.z);
  });
  const all = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return all;
}

const COLS = 8;
const SLOT_W = 256;
const SLOT_H = 416; // a side square's face is the tallest

/** Every face painted onto one sheet, and one mesh of forty quads that each show their own patch. */
function faces() {
  const sheet = document.createElement('canvas');
  sheet.width = COLS * SLOT_W;
  sheet.height = Math.ceil(TILES.length / COLS) * SLOT_H;
  const ctx = sheet.getContext('2d')!;
  const parts = TILES.map((t) => {
    const p = placeOf(t.i);
    const face = tileTexture(t);
    const img = face.image as HTMLCanvasElement;
    const x = (t.i % COLS) * SLOT_W;
    const y = Math.floor(t.i / COLS) * SLOT_H;
    const h = Math.min(img.height, SLOT_H);
    ctx.drawImage(img, x, y, SLOT_W, h);
    face.dispose();
    const quad = new THREE.PlaneGeometry(p.w - 0.08, p.d - 0.08);
    const uv = quad.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) {
      uv.setXY(k, (x + uv.getX(k) * SLOT_W) / sheet.width, 1 - (y + (1 - uv.getY(k)) * h) / sheet.height);
    }
    return quad.rotateX(-Math.PI / 2).rotateY(p.rotY).translate(p.x, TILE_H + 0.002, p.z);
  });
  const geometry = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { geometry, map };
}

/** The forty squares. A tap (not a drag) on one opens its card. */
export function Board({ holdings, colors, onTap }: {
  holdings: Record<number, Holding>;
  colors: [string, string];
  onTap: (i: number) => void;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    fontsReady().then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);

  const stone = useMemo(() => slabs(), []);
  const face = useMemo(() => (ready ? faces() : null), [ready]);
  useEffect(() => () => stone.dispose(), [stone]);
  useEffect(
    () => () => {
      face?.geometry.dispose();
      face?.map.dispose();
    },
    [face],
  );

  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 8 || e.faceIndex == null) return; // that was a drag of the camera
    onTap(Math.floor(e.faceIndex / 12)); // twelve triangles to a box
  };

  return (
    <group>
      <mesh geometry={stone} onClick={tap}>
        <meshToonMaterial color="#4a4590" gradientMap={ramp} />
        <Outlines thickness={0.03} color={INK} />
      </mesh>
      {face && (
        <mesh geometry={face.geometry}>
          {/* unlit, so the face reads flat like a drawing and the text stays sharp */}
          <meshBasicMaterial map={face.map} />
        </mesh>
      )}
      {Object.entries(holdings).map(([i, h]) => {
        const p = placeOf(Number(i));
        return (
          <group key={i} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
            <Holdings towers={h.towers} color={colors[h.owner]} d={p.d} />
          </group>
        );
      })}
    </group>
  );
}

/** The owner's banner, and towers (or a keep) on the inner edge. */
function Holdings({ towers, color, d }: { towers: number; color: string; d: number }) {
  const z = -d / 2 + 0.28; // inner edge, over the realm band
  return (
    <group position={[0, TILE_H, 0]}>
      {/* banner on the outer edge */}
      <mesh position={[0.36, 0.3, d / 2 - 0.18]}>
        <cylinderGeometry args={[0.018, 0.018, 0.6, 5]} />
        <meshBasicMaterial color={INK} />
      </mesh>
      <mesh position={[0.25, 0.48, d / 2 - 0.18]}>
        <boxGeometry args={[0.22, 0.16, 0.02]} />
        <meshBasicMaterial color={color} side={THREE.DoubleSide} />
      </mesh>
      {towers === 5 ? (
        <group position={[0, 0, z]}>
          <mesh position={[0, 0.25, 0]}>
            <boxGeometry args={[0.6, 0.5, 0.36]} />
            <meshToonMaterial color="#cfc8ec" gradientMap={ramp} />
            <Outlines thickness={0.02} color={INK} />
          </mesh>
          {[-0.26, 0.26].map((x) => (
            <mesh key={x} position={[x, 0.5, 0]}>
              <coneGeometry args={[0.13, 0.3, 12]} />
              <meshToonMaterial color={color} gradientMap={ramp} />
              <Outlines thickness={0.02} color={INK} />
            </mesh>
          ))}
        </group>
      ) : (
        Array.from({ length: towers }, (_, k) => (
          <group key={k} position={[-0.33 + k * 0.22, 0, z]}>
            <mesh position={[0, 0.16, 0]}>
              <cylinderGeometry args={[0.07, 0.08, 0.32, 12]} />
              <meshToonMaterial color="#cfc8ec" gradientMap={ramp} />
              <Outlines thickness={0.02} color={INK} />
            </mesh>
            <mesh position={[0, 0.39, 0]}>
              <coneGeometry args={[0.1, 0.16, 12]} />
              <meshToonMaterial color={color} gradientMap={ramp} />
              <Outlines thickness={0.02} color={INK} />
            </mesh>
          </group>
        ))
      )}
    </group>
  );
}
