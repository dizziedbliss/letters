import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { Outlines } from '@react-three/drei';
import { TILES, placeOf } from '../board';
import type { Holding } from '../game';
import { TILE_H } from './spot';
import { fontsReady, tileTexture } from './textures';
import { INK, ramp } from './toon';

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

  const textures = useMemo(() => (ready ? TILES.map(tileTexture) : null), [ready]);
  useEffect(() => () => textures?.forEach((t) => t.dispose()), [textures]);

  const tap = (i: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 8) return; // that was a drag of the camera
    onTap(i);
  };

  return (
    <group>
      {TILES.map((t) => {
        const p = placeOf(t.i);
        const h = holdings[t.i];
        return (
          <group key={t.i} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
            <mesh position={[0, TILE_H / 2, 0]} onClick={tap(t.i)}>
              <boxGeometry args={[p.w - 0.04, TILE_H, p.d - 0.04]} />
              <meshToonMaterial color="#4a4590" gradientMap={ramp} />
              <Outlines thickness={0.03} color={INK} />
            </mesh>
            {textures && (
              <mesh position={[0, TILE_H + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[p.w - 0.08, p.d - 0.08]} />
                {/* unlit, so the face reads flat like a drawing and the text stays sharp */}
                <meshBasicMaterial map={textures[t.i]} />
              </mesh>
            )}
            {h && <Holdings towers={h.towers} color={colors[h.owner]} d={p.d} />}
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
