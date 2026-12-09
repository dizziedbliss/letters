import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { HOME, YARD, gridSpot } from './board';
import { SEAT_COLORS } from './colors';
import { movable, type PawState } from './game';
import { TILE_TOP, YARD_TOP, buildCat, buildGarden, world } from './garden';
import { playCoin, playHop, playMeow } from '../sound';

const FOV = 30;
const CAT = 1.38; // cats are drawn bigger than their square, so they read on a phone
const HOP_SECONDS = 0.17;
const FLY_SECONDS = 0.55;
const SEATS = [0, 1] as const;

const surface = (progress: number) => (progress === YARD ? YARD_TOP + 0.03 : progress === HOME ? 0.36 : TILE_TOP);
const stand = (seat: number, cat: number, progress: number) => {
  const [x, z] = world(gridSpot(seat, cat, progress));
  return new THREE.Vector3(x, surface(progress), z);
};

/** Cats sharing a square shrink and shuffle apart, so every one stays visible. */
function placed(cats: PawState['cats']) {
  const crowd = new Map<string, number[]>();
  const key = (seat: number, cat: number) => {
    const p = cats[seat][cat];
    return p === YARD || p === HOME ? `own-${seat}-${cat}` : gridSpot(seat, cat, p).join();
  };
  SEATS.forEach((seat) => cats[seat].forEach((_, cat) => crowd.set(key(seat, cat), [...(crowd.get(key(seat, cat)) ?? []), seat * 4 + cat])));
  return SEATS.map((seat) =>
    cats[seat].map((progress, cat) => {
      const at = stand(seat, cat, progress);
      const group = crowd.get(key(seat, cat))!;
      let scale = CAT * (progress === HOME ? 0.75 : 1);
      if (group.length > 1) {
        const i = group.indexOf(seat * 4 + cat);
        scale = CAT * 0.68;
        at.x += (i % 2 ? 1 : -1) * 0.24;
        at.z += (Math.floor(i / 2) - (group.length > 2 ? 0.5 : 0)) * 0.38;
      }
      return { at, scale };
    }),
  );
}

interface Leg {
  mesh: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  seconds: number;
  height: number;
  sound: () => void;
}

/** The walk to play for the last move: hops, a chaos fling, then anyone caught flies home. */
function journey(s: PawState): Leg[] {
  const m = s.doc.move!;
  const legs: Leg[] = [];
  let from = stand(m.who, m.cat, s.cats[m.who][m.cat]);
  const go = (progress: number, seconds: number, height: number, sound: () => void) => {
    const to = stand(m.who, m.cat, progress);
    legs.push({ mesh: m.who * 4 + m.cat, from, to, seconds, height, sound });
    from = to;
  };
  m.path.forEach((p) => go(p, HOP_SECONDS, 0.55, p === HOME ? playCoin : playHop));
  if (m.flung !== null) go(m.flung, FLY_SECONDS, 1.8, playMeow);
  const them = m.who === 0 ? 1 : 0;
  m.caught.forEach((cat) =>
    legs.push({ mesh: them * 4 + cat, from: stand(them, cat, s.cats[them][cat]), to: stand(them, cat, YARD), seconds: FLY_SECONDS, height: 3.2, sound: playMeow }),
  );
  return legs;
}

function Cats({ state, flipped, choices, onArrived }: { state: PawState; flipped: boolean; choices: number[]; onArrived: () => void }) {
  const geometry = useMemo(() => SEAT_COLORS.map((c) => buildCat(c)), []);
  useEffect(() => () => geometry.forEach((g) => g.dispose()), [geometry]);
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const rings = useRef<THREE.Group>(null);
  const legs = useRef<{ list: Leg[]; i: number; t: number } | null>(null);
  const done = useRef(onArrived);
  useEffect(() => {
    done.current = onArrived;
  });
  const invalidate = useThree((s) => s.invalidate);
  const spots = useMemo(() => placed(state.cats), [state.cats]);

  useLayoutEffect(() => {
    if (state.phase === 'moving') {
      if (!legs.current) {
        legs.current = { list: journey(state), i: 0, t: 0 };
        legs.current.list[0]?.sound();
      }
    } else {
      legs.current = null;
      spots.forEach((seat, s) =>
        seat.forEach(({ at, scale }, c) => {
          const m = meshes.current[s * 4 + c];
          m?.position.copy(at);
          m?.scale.setScalar(scale);
          m?.rotation.set(0, flipped ? Math.PI : 0, 0);
        }),
      );
    }
    invalidate();
  }, [state, spots, flipped, invalidate]);

  useFrame((three, dt) => {
    // cats you can move bob up and down over a pulsing ring
    const beat = three.clock.elapsedTime * 6;
    if (state.phase === 'pick') {
      choices.forEach((c) => {
        const m = meshes.current[state.doc.turn * 4 + c];
        if (m) m.position.y = spots[state.doc.turn][c].at.y + Math.abs(Math.sin(beat * 0.7 + c)) * 0.22;
      });
      rings.current?.children.forEach((ring) => ring.scale.setScalar(1 + Math.sin(beat) * 0.1));
    }

    const walk = legs.current;
    if (!walk) return;
    const leg = walk.list[walk.i];
    if (!leg) {
      legs.current = null;
      done.current();
      return;
    }
    walk.t += Math.min(dt, 0.1) / leg.seconds; // the first frame after a rest reports the whole rest
    const t = Math.min(walk.t, 1);
    const m = meshes.current[leg.mesh];
    if (m) {
      m.position.lerpVectors(leg.from, leg.to, t);
      m.position.y += Math.sin(Math.PI * t) * leg.height;
      const squash = 1 + Math.sin(Math.PI * t) * 0.18;
      m.scale.set(2 - squash, squash, 2 - squash).multiplyScalar(CAT);
      // a flung cat tumbles; a hopping one stays upright
      m.rotation.x = leg.height > 1 && t < 1 ? t * Math.PI * 2 : 0;
    }
    if (walk.t >= 1) {
      m?.scale.setScalar(CAT);
      walk.i += 1;
      walk.t = 0;
      walk.list[walk.i]?.sound();
    }
  });

  return (
    <>
      {SEATS.map((seat) =>
        [0, 1, 2, 3].map((cat) => (
          <mesh key={`${seat}-${cat}`} ref={(m) => { meshes.current[seat * 4 + cat] = m; }} geometry={geometry[seat]}>
            <meshLambertMaterial vertexColors />
          </mesh>
        )),
      )}
      <group ref={rings}>
        {choices.map((c) => (
          <mesh key={c} position={[spots[state.doc.turn][c].at.x, spots[state.doc.turn][c].at.y + 0.04, spots[state.doc.turn][c].at.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.36, 0.52, 28]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        ))}
      </group>
    </>
  );
}

/** A still camera that fits the board to the screen, leaving room for the badges and the die. */
function Camera() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const aspect = size.width / size.height;
    const v = THREE.MathUtils.degToRad(FOV) / 2;
    // radians from straight down: nearly overhead on an upright screen, so the board stands tall
    const tilt = aspect < 0.8 ? 0.4 : 0.62;
    // how much of the height the board may take: wide screens keep the controls in the side
    // corners; a tablet needs the bottom strip for them; a phone is limited by its width anyway
    const share = aspect >= 1 ? 0.84 : 0.58;
    const across = 7.55 / (Math.tan(v) * aspect);
    const down = (7.9 * Math.cos(tilt)) / (Math.tan(v) * share);
    const d = Math.max(across, down);
    camera.position.set(0, d * Math.cos(tilt), d * Math.sin(tilt) + 0.3);
    camera.lookAt(0, 0, 0.3);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, invalidate]);
  return null;
}

function Garden({ chaos }: { chaos: boolean }) {
  const geometry = useMemo(() => buildGarden(chaos), [chaos]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
    </mesh>
  );
}

export function PawScene({ state, flipped, canPick, onPick, onArrived }: {
  state: PawState;
  /** Turn the board so the second seat's yard is nearest. */
  flipped: boolean;
  canPick: boolean;
  onPick: (cat: number) => void;
  onArrived: () => void;
}) {
  const choices = useMemo(() => (canPick && state.phase === 'pick' ? movable(state.doc) : []), [canPick, state]);
  const busy = state.phase === 'moving' || choices.length > 0;

  // Fingers are fat: a tap picks the nearest movable cat, not only an exact hit
  const tap = (e: ThreeEvent<MouseEvent>) => {
    if (!choices.length) return;
    const point = flipped ? { x: -e.point.x, z: -e.point.z } : e.point;
    const near = choices
      .map((c) => {
        const at = stand(state.doc.turn, c, state.cats[state.doc.turn][c]);
        // a tap on a cat's head lands a little behind its feet
        return { c, d: Math.hypot(point.x - at.x, point.z - (at.z - (flipped ? -0.3 : 0.3))) };
      })
      .sort((a, b) => a.d - b.d)[0];
    if (near.d < 1.8) onPick(near.c);
  };

  return (
    <Canvas
      flat
      frameloop={busy ? 'always' : 'demand'}
      dpr={[1, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 1.75]}
      camera={{ fov: FOV, near: 1, far: 300, position: [0, 40, 30] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.debug.checkShaderErrors = import.meta.env.DEV; // the check stalls phones on first draw
      }}
      style={{ touchAction: 'manipulation' }}
    >
      <color attach="background" args={['#96d65c']} />
      <hemisphereLight args={['#ffffff', '#9ab86a', 2.1]} />
      <directionalLight color="#fff0cf" intensity={1.35} position={[-8, 14, 9]} />
      <Camera />
      <group rotation={[0, flipped ? Math.PI : 0, 0]}>
        <Garden chaos={state.doc.rules.chaos} />
        <Cats state={state} flipped={flipped} choices={choices} onArrived={onArrived} />
        <mesh position={[0, 0.4, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={tap}>
          <planeGeometry args={[18, 18]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      </group>
    </Canvas>
  );
}
