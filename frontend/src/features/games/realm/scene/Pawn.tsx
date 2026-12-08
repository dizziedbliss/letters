import { useEffect, useRef } from 'react';
import { useFrame, useThree, type ThreeElements } from '@react-three/fiber';
import { Html, Outlines } from '@react-three/drei';
import { Sticker } from '../art/Art';
import * as THREE from 'three';
import { TILE_H, spot } from './spot';
import { INK, ramp } from './toon';

const HOP = 0.3; // seconds per square

export interface Reaction {
  id: number;
  /** A sticker id such as 'cat-love'. */
  sticker: string;
}

/**
 * A miniature that hops square by square along `path`, then calls onArrived.
 * `follow` gets the pawn's position each hop so the camera can chase it.
 */
export function Pawn({ who, pos, path, color, reaction, onArrived, follow }: {
  who: number;
  pos: number;
  path: number[];
  color: string;
  reaction: Reaction | null;
  onArrived: () => void;
  follow?: (p: THREE.Vector3) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const anim = useRef<{ queue: number[]; from: THREE.Vector3; t: number } | null>(null);
  const arrived = useRef(onArrived);
  const chase = useRef(follow);
  useEffect(() => {
    arrived.current = onArrived;
    chase.current = follow;
  });

  // Snap to the square when not hopping (start of game, sent to the Dungeon)
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!anim.current && group.current) {
      group.current.position.copy(spot(pos, who));
      invalidate(); // the board only redraws when asked
    }
  }, [pos, who, invalidate]);

  useEffect(() => {
    if (!path.length || !group.current) return;
    anim.current = { queue: [...path], from: group.current.position.clone(), t: 0 };
    chase.current?.(spot(path[0], who));
  }, [path, who]);

  useFrame((_, dt) => {
    const a = anim.current;
    const g = group.current;
    if (!g || !a) return;
    a.t += Math.min(dt, 0.1) / HOP;
    const to = spot(a.queue[0], who);
    const t = Math.min(a.t, 1);
    g.position.lerpVectors(a.from, to, t);
    g.position.y = TILE_H + Math.sin(Math.PI * t) * 0.55;
    // squash on landing, stretch in the air
    const sq = t > 0.85 ? 1 - (1 - t) * 1.2 : 1 + Math.sin(Math.PI * t) * 0.12;
    if (body.current) body.current.scale.set(2 - sq, sq, 2 - sq);
    if (a.t >= 1) {
      a.queue.shift();
      a.from = to.clone();
      a.t = 0;
      if (a.queue.length) chase.current?.(spot(a.queue[0], who));
      else {
        anim.current = null;
        if (body.current) body.current.scale.set(1, 1, 1);
        arrived.current();
      }
    }
  });

  return (
    <group ref={group}>
      {/* glow disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[0.2, 0.26, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} />
      </mesh>
      {/* the cat faces you */}
      <group ref={body} rotation={[0, Math.PI / 4, 0]}>
        {who === 0 ? <Wizard color={color} /> : <Rogue color={color} />}
      </group>
      {reaction && (
        <Html key={reaction.id} position={[0, 1.25, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <Sticker id={reaction.sticker} className="realm-pawn-pop w-11 h-11" />
        </Html>
      )}
    </group>
  );
}

/** A toon part with an ink outline. */
function Part({ color, line = 0.018, children, ...props }: { color: string; line?: number; children: React.ReactNode } & ThreeElements['mesh']) {
  return (
    <mesh {...props}>
      {children}
      <meshToonMaterial color={color} gradientMap={ramp} side={THREE.DoubleSide} />
      {line > 0 && <Outlines thickness={line} color={INK} />}
    </mesh>
  );
}

// A cat's tail: a curl up the back of the pawn
const TAIL = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0.1, -0.14),
  new THREE.Vector3(0, 0.08, -0.3),
  new THREE.Vector3(0, 0.2, -0.4),
  new THREE.Vector3(0.02, 0.38, -0.34),
  new THREE.Vector3(0.07, 0.46, -0.26),
]);

/** The face on the front of a cat's head: two eyes, a pink nose. `y` is the head's height. */
function Face({ y, r, eye }: { y: number; r: number; eye: string }) {
  return (
    <>
      <mesh position={[-0.045, y + 0.012, r - 0.004]} scale={[1, 1.35, 0.5]}>
        <sphereGeometry args={[0.017, 12, 8]} />
        <meshBasicMaterial color={eye} />
      </mesh>
      <mesh position={[0.045, y + 0.012, r - 0.004]} scale={[1, 1.35, 0.5]}>
        <sphereGeometry args={[0.017, 12, 8]} />
        <meshBasicMaterial color={eye} />
      </mesh>
      <mesh position={[0, y - 0.02, r + 0.002]} scale={[1.2, 0.8, 0.6]}>
        <sphereGeometry args={[0.012, 10, 8]} />
        <meshBasicMaterial color="#ff7ad9" />
      </mesh>
    </>
  );
}

function Ears({ y, spread, color, inner = '#ff9ee0' }: { y: number; spread: number; color: string; inner?: string }) {
  return (
    <>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * spread, y, 0]} rotation={[0, 0, -side * 0.28]}>
          <Part color={color} line={0.014}>
            <coneGeometry args={[0.05, 0.12, 4]} />
          </Part>
          <mesh position={[0, -0.01, 0.022]} scale={[0.55, 0.7, 0.4]}>
            <coneGeometry args={[0.05, 0.12, 4]} />
            <meshBasicMaterial color={inner} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function Tail({ color }: { color: string }) {
  return (
    <Part color={color} line={0.012}>
      <tubeGeometry args={[TAIL, 18, 0.024, 8, false]} />
    </Part>
  );
}

/** The wizard cat: a pale cat in a deep-violet robe, a pointed hat between the ears, a crystal staff. */
function Wizard({ color }: { color: string }) {
  const FUR = '#f3ecff';
  return (
    <>
      <Part color="#2a2550" position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.18, 0.2, 0.1, 24]} />
      </Part>
      <Tail color={FUR} />
      {/* robe */}
      <Part color="#3b2a7a" position={[0, 0.34, 0]}>
        <coneGeometry args={[0.19, 0.52, 24]} />
      </Part>
      <Part color={FUR} position={[0, 0.63, 0]}>
        <sphereGeometry args={[0.12, 24, 16]} />
      </Part>
      <Face y={0.63} r={0.12} eye="#17123a" />
      <Ears y={0.74} spread={0.1} color={FUR} />
      {/* hat */}
      <Part color={color} position={[0, 0.715, 0]}>
        <cylinderGeometry args={[0.15, 0.15, 0.02, 24]} />
      </Part>
      <Part color={color} position={[0.01, 0.88, 0]} rotation={[0, 0, 0.14]}>
        <coneGeometry args={[0.1, 0.32, 24]} />
      </Part>
      {/* staff with a crystal */}
      <Part color="#4a3550" line={0} position={[0.22, 0.38, 0]}>
        <cylinderGeometry args={[0.016, 0.016, 0.74, 8]} />
      </Part>
      <mesh position={[0.22, 0.78, 0]} scale={[0.055, 0.08, 0.055]}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#ff8ad8" />
      </mesh>
    </>
  );
}

/** The rogue cat: a dark cat with cyan eyes, a hood with ears poking out, a dagger at the hip. */
function Rogue({ color }: { color: string }) {
  const FUR = '#3a3560';
  return (
    <>
      <Part color="#2a2550" position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.18, 0.2, 0.1, 24]} />
      </Part>
      <Tail color={FUR} />
      <Part color="#232a4a" position={[0, 0.32, 0]}>
        <cylinderGeometry args={[0.1, 0.17, 0.46, 24]} />
      </Part>
      {/* cloak */}
      <Part color={color} position={[0, 0.36, -0.04]}>
        <coneGeometry args={[0.21, 0.56, 24, 1, true]} />
      </Part>
      <Part color={FUR} position={[0, 0.62, 0]}>
        <sphereGeometry args={[0.115, 24, 16]} />
      </Part>
      <Face y={0.62} r={0.115} eye="#7fe3ff" />
      {/* hood, open at the front, with the ears through it */}
      <Part color={color} position={[0, 0.66, -0.035]} scale={[1, 1.1, 1]}>
        <sphereGeometry args={[0.135, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
      </Part>
      <Ears y={0.775} spread={0.085} color={FUR} inner="#7fe3ff" />
      {/* dagger */}
      <mesh position={[0.18, 0.3, 0.06]} rotation={[0, 0, -0.4]}>
        <boxGeometry args={[0.03, 0.2, 0.012]} />
        <meshBasicMaterial color="#e6f6ff" />
      </mesh>
    </>
  );
}
