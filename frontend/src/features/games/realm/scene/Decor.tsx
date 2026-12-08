import { useLayoutEffect, useMemo, useRef } from 'react';
import { Outlines } from '@react-three/drei';
import * as THREE from 'three';
import { CORNER, SIDE, placeOf } from '../board';
import { INK, ramp, rng } from './toon';

// Nothing in here moves: the scenery is a still, cel-shaded diorama. Only pawns and dice animate.

const HALF = SIDE / 2;
const IN = SIDE / 2 - CORNER; // half the width of the open middle

// Where the set pieces stand in the middle. The camera looks from the (+x,+z) corner, so (-,-) is the
// back of the picture, (+,-) its right and (-,+) its left. The middle stays clear for the dice.
const CASTLE: [number, number] = [-IN + 1.85, -IN + 1.85];
const CRYSTALS: [number, number] = [IN - 1.45, -IN + 1.5];
const POND: [number, number] = [-IN + 1.6, IN - 1.7];
const STONES: [number, number] = [IN - 1.5, IN - 1.5];

function Toon({ color, emissive, emissiveIntensity }: { color: string; emissive?: string; emissiveIntensity?: number }) {
  return <meshToonMaterial color={color} gradientMap={ramp} emissive={emissive ?? '#000000'} emissiveIntensity={emissiveIntensity ?? 0} />;
}

/** The floating rock the board sits on, with a few stones hanging still beneath it. */
function Island() {
  return (
    <group>
      <mesh position={[0, -0.25, 0]}>
        <boxGeometry args={[SIDE + 0.8, 0.5, SIDE + 0.8]} />
        <Toon color="#3a3470" />
        <Outlines thickness={0.06} color={INK} />
      </mesh>
      <mesh position={[0, -3.6, 0]} rotation={[Math.PI, Math.PI / 8, 0]}>
        <coneGeometry args={[SIDE * 0.72, 6.4, 8, 2]} />
        <Toon color="#1a1638" />
      </mesh>
      {[[-9, -2.5, 3, 0.9], [8.5, -3.5, -4, 0.7], [-5, -5, -9, 1.1], [7, -1.8, 8, 0.5]].map(([x, y, z, s], k) => (
        <mesh key={k} position={[x, y, z]} scale={s} rotation={[k, k * 2, 0]}>
          <dodecahedronGeometry args={[1, 0]} />
          <Toon color="#2c2752" />
          <Outlines thickness={0.05} color={INK} />
        </mesh>
      ))}
    </group>
  );
}

/** Night meadow filling the middle of the ring. */
function Meadow() {
  return (
    <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[IN * 2, IN * 2]} />
      <Toon color="#2b3f6e" />
    </mesh>
  );
}

/** The rune circle the dice land in. Drawn flat, no glow pulse. */
function RuneCircle() {
  const dots = Array.from({ length: 8 }, (_, k) => (k / 8) * Math.PI * 2);
  return (
    <group position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <ringGeometry args={[1.95, 2.02, 64]} />
        <meshBasicMaterial color="#c8a8ff" transparent opacity={0.7} />
      </mesh>
      <mesh>
        <ringGeometry args={[1.62, 1.65, 64]} />
        <meshBasicMaterial color="#c8a8ff" transparent opacity={0.35} />
      </mesh>
      {dots.map((a) => (
        <mesh key={a} position={[Math.cos(a) * 1.8, Math.sin(a) * 1.8, 0]} rotation={[0, 0, a]}>
          <planeGeometry args={[0.16, 0.05]} />
          <meshBasicMaterial color="#c8a8ff" transparent opacity={0.7} />
        </mesh>
      ))}
    </group>
  );
}

/** A pale castle on a hill at the back, its windows lit. */
function Castle() {
  const stone = '#cfc8ec';
  const roof = '#8a5cf0';
  const towers: [number, number, number][] = [[-0.75, -0.7, 1.7], [0.8, -0.65, 1.35], [-0.7, 0.75, 1.2]];
  const windows: [number, number, number][] = [[0.15, 1.05, 0.53], [-0.2, 1.35, 0.53], [0.25, 1.55, 0.53]];
  return (
    <group position={[CASTLE[0], 0, CASTLE[1]]}>
      <mesh position={[0, 0.22, 0]}>
        <cylinderGeometry args={[1.35, 1.75, 0.45, 24]} />
        <Toon color="#24365a" />
        <Outlines thickness={0.04} color={INK} />
      </mesh>
      {/* the keep */}
      <mesh position={[0, 0.45 + 0.6, 0]}>
        <boxGeometry args={[1.05, 1.2, 1.05]} />
        <Toon color={stone} />
        <Outlines thickness={0.035} color={INK} />
      </mesh>
      <mesh position={[0, 0.45 + 1.2 + 0.35, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[0.82, 0.7, 4]} />
        <Toon color={roof} />
        <Outlines thickness={0.035} color={INK} />
      </mesh>
      {windows.map(([x, y, z], k) => (
        <group key={k}>
          <mesh position={[x, y, z]}>
            <planeGeometry args={[0.12, 0.2]} />
            <meshBasicMaterial color="#ffd98a" />
          </mesh>
          <mesh position={[z, y, x]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[0.12, 0.2]} />
            <meshBasicMaterial color="#ffd98a" />
          </mesh>
        </group>
      ))}
      {towers.map(([x, z, h], k) => (
        <group key={k} position={[x, 0.45, z]}>
          <mesh position={[0, h / 2, 0]}>
            <cylinderGeometry args={[0.24, 0.27, h, 16]} />
            <Toon color={stone} />
            <Outlines thickness={0.03} color={INK} />
          </mesh>
          <mesh position={[0, h + 0.3, 0]}>
            <coneGeometry args={[0.34, 0.62, 16]} />
            <Toon color={k === 0 ? '#e25aa8' : roof} />
            <Outlines thickness={0.03} color={INK} />
          </mesh>
        </group>
      ))}
      {/* banner on the tallest tower */}
      <group position={[-0.75, 0.45 + 1.7 + 0.6, -0.7]}>
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.5, 5]} />
          <meshBasicMaterial color={INK} />
        </mesh>
        <mesh position={[0.14, 0.4, 0]}>
          <planeGeometry args={[0.26, 0.14]} />
          <meshBasicMaterial color="#ff6fc8" side={THREE.DoubleSide} />
        </mesh>
      </group>
      <pointLight color="#ffcf8a" intensity={4} distance={4} decay={2} position={[0.9, 1.4, 0.9]} />
    </group>
  );
}

/** Tall crystals on the right, giving off a steady violet light. */
function Crystals() {
  const shards: [number, number, number, number, string][] = [
    [0, 0, 1.6, 0, '#a98bff'],
    [0.5, 0.25, 1.0, 0.35, '#7fe3ff'],
    [-0.45, 0.3, 0.9, -0.3, '#c9a8ff'],
    [0.15, -0.5, 0.75, 0.2, '#7fe3ff'],
  ];
  return (
    <group position={[CRYSTALS[0], 0, CRYSTALS[1]]}>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.9, 1.05, 0.24, 9]} />
        <Toon color="#2c2752" />
        <Outlines thickness={0.03} color={INK} />
      </mesh>
      {shards.map(([x, z, h, tilt, c], k) => (
        <mesh key={k} position={[x, 0.24 + h / 2, z]} rotation={[tilt * 0.6, k, tilt]} scale={[0.28, h, 0.28]}>
          <octahedronGeometry args={[1, 0]} />
          <Toon color={c} emissive={c} emissiveIntensity={0.45} />
          <Outlines thickness={0.025} color={INK} />
        </mesh>
      ))}
      <pointLight color="#a98bff" intensity={9} distance={6} decay={1.6} position={[0, 1.6, 0.4]} />
    </group>
  );
}

/** A still pond on the left that catches the moonlight. */
function Pond() {
  return (
    <group position={[POND[0], 0.03, POND[1]]} rotation={[-Math.PI / 2, 0, 0.4]}>
      <mesh scale={[1.25, 0.85, 1]}>
        <circleGeometry args={[1.15, 32]} />
        <meshBasicMaterial color="#141c36" />
      </mesh>
      <mesh position={[0, 0, 0.01]} scale={[1.25, 0.85, 1]}>
        <circleGeometry args={[1, 32]} />
        <meshBasicMaterial color="#5fd2f0" transparent opacity={0.85} />
      </mesh>
      {/* moon glints */}
      {[[-0.3, 0.15, 0.4], [0.25, -0.1, 0.25]].map(([x, y, w], k) => (
        <mesh key={k} position={[x, y, 0.02]}>
          <planeGeometry args={[w, 0.035]} />
          <meshBasicMaterial color="#e6fbff" />
        </mesh>
      ))}
    </group>
  );
}

/** Two-tier pines scattered around the set pieces, never in the dice circle. */
function Forest() {
  const lower = useRef<THREE.InstancedMesh>(null);
  const upper = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const trees = useMemo(() => {
    const r = rng(19);
    const out: { x: number; z: number; s: number }[] = [];
    const clear: [number, number, number][] = [[0, 0, 2.35], [CASTLE[0], CASTLE[1], 1.9], [CRYSTALS[0], CRYSTALS[1], 1.25], [POND[0], POND[1], 1.4], [STONES[0], STONES[1], 1.2]];
    for (let tries = 0; tries < 400 && out.length < 26; tries++) {
      const x = (r() * 2 - 1) * (IN - 0.35);
      const z = (r() * 2 - 1) * (IN - 0.35);
      if (x > 0.8 && z > 0.8) continue; // keep the near corner low so nothing hides the board
      if (clear.some(([cx, cz, rad]) => Math.hypot(x - cx, z - cz) < rad)) continue;
      if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 0.6)) continue;
      out.push({ x, z, s: 0.7 + r() * 0.5 });
    }
    return out;
  }, []);

  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    trees.forEach((t, k) => {
      const set = (m: THREE.InstancedMesh | null, y: number, sc: number) => {
        if (!m) return;
        o.position.set(t.x, y * t.s, t.z);
        o.scale.setScalar(t.s * sc);
        o.rotation.set(0, k, 0);
        o.updateMatrix();
        m.setMatrixAt(k, o.matrix);
      };
      set(trunks.current, 0.12, 1);
      set(lower.current, 0.55, 1);
      set(upper.current, 0.95, 0.72);
    });
    [lower, upper, trunks].forEach((m) => {
      if (!m.current) return;
      m.current.instanceMatrix.needsUpdate = true;
    });
  }, [trees]);

  return (
    <group>
      <instancedMesh ref={trunks} args={[undefined, undefined, trees.length]}>
        <cylinderGeometry args={[0.06, 0.08, 0.26, 6]} />
        <Toon color="#3a2a3e" />
      </instancedMesh>
      <instancedMesh ref={lower} args={[undefined, undefined, trees.length]}>
        <coneGeometry args={[0.42, 0.75, 12]} />
        <Toon color="#2f8a8c" />
        <Outlines thickness={0.03} color={INK} />
      </instancedMesh>
      <instancedMesh ref={upper} args={[undefined, undefined, trees.length]}>
        <coneGeometry args={[0.42, 0.75, 12]} />
        <Toon color="#46b0a6" />
        <Outlines thickness={0.03} color={INK} />
      </instancedMesh>
    </group>
  );
}

/** A ring of standing stones in the near corner, kept low. */
function StandingStones() {
  const n = 6;
  return (
    <group position={[STONES[0], 0, STONES[1]]}>
      {Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        const h = 0.35 + (k % 3) * 0.12;
        return (
          <mesh key={k} position={[Math.cos(a) * 0.75, h / 2, Math.sin(a) * 0.75]} rotation={[0, -a, (k % 2 ? 1 : -1) * 0.08]}>
            <boxGeometry args={[0.16, h, 0.22]} />
            <Toon color="#8c86b8" />
            <Outlines thickness={0.025} color={INK} />
          </mesh>
        );
      })}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.3, 6]} />
        <meshBasicMaterial color="#7fe3ff" transparent opacity={0.6} />
      </mesh>
    </group>
  );
}

/** Bars around the Dungeon corner. */
function Cell() {
  const p = placeOf(10);
  const s = CORNER / 2 - 0.08;
  const bars: [number, number][] = [];
  for (let k = 0; k <= 6; k++) {
    const t = -s + (k * 2 * s) / 6;
    bars.push([t, -s], [s, t]); // the two inner edges
  }
  return (
    <group position={[p.x, 0.22, p.z]}>
      {bars.map(([x, z], k) => (
        <mesh key={k} position={[x, 0.45, z]}>
          <cylinderGeometry args={[0.03, 0.03, 0.9, 6]} />
          <Toon color="#3d3a5c" />
        </mesh>
      ))}
      <mesh position={[0, 0.92, -s]}>
        <boxGeometry args={[2 * s, 0.06, 0.06]} />
        <Toon color="#2e2b48" />
      </mesh>
      <mesh position={[s, 0.92, 0]}>
        <boxGeometry args={[0.06, 0.06, 2 * s]} />
        <Toon color="#2e2b48" />
      </mesh>
    </group>
  );
}

/** Crystal lamps on the four outer corners. The light is steady: no flicker. */
function Lamps() {
  const o = HALF + 0.15;
  const spots: [number, number, string][] = [[o, o, '#ff7ad9'], [-o, o, '#7fe3ff'], [-o, -o, '#ff7ad9'], [o, -o, '#7fe3ff']];
  return (
    <>
      {spots.map(([x, z, c], k) => (
        <group key={k} position={[x, 0, z]}>
          <mesh position={[0, 0.6, 0]}>
            <cylinderGeometry args={[0.06, 0.09, 1.2, 8]} />
            <Toon color="#2a2550" />
            <Outlines thickness={0.03} color={INK} />
          </mesh>
          <mesh position={[0, 1.42, 0]} scale={[0.13, 0.24, 0.13]}>
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color={c} />
          </mesh>
          <pointLight color={c} intensity={14} distance={9} decay={1.5} position={[0, 1.6, 0]} />
        </group>
      ))}
    </>
  );
}

/** A still field of stars around the island. */
function Stars({ count = 260 }: { count?: number }) {
  const positions = useMemo(() => {
    const r = rng(5);
    const a = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      const th = r() * Math.PI * 2;
      const ph = Math.acos(r() * 1.4 - 0.4); // mostly above the horizon
      const rad = 45 + r() * 15;
      a[k * 3] = rad * Math.sin(ph) * Math.cos(th);
      a[k * 3 + 1] = rad * Math.cos(ph) - 6;
      a[k * 3 + 2] = rad * Math.sin(ph) * Math.sin(th);
    }
    return a;
  }, [count]);
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#d9ccff" size={2} sizeAttenuation={false} transparent opacity={0.8} depthWrite={false} fog={false} />
    </points>
  );
}

export function Decor() {
  return (
    <>
      <Island />
      <Meadow />
      <RuneCircle />
      <Castle />
      <Crystals />
      <Pond />
      <Forest />
      <StandingStones />
      <Cell />
      <Lamps />
      <Stars />
    </>
  );
}
