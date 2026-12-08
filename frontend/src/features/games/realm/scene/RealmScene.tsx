import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { CameraControls, CameraControlsImpl } from '@react-three/drei';
import * as THREE from 'three';
import { SIDE } from '../board';
import type { RealmState } from '../game';
import { Board } from './Board';
import { Decor } from './Decor';
import { Dice } from './Dice';
import { Pawn, type Reaction } from './Pawn';

const FOV = 38;
/** Radians from straight down: steeper on a tall phone so the board fills it, flatter on a wide screen. */
const polarFor = (aspect: number) => (aspect < 0.8 ? 0.52 : aspect < 1.2 ? 0.7 : 0.82);
const AZIMUTH = Math.PI / 4; // the start corner points at you
const EMPTY: number[] = [];

/** How far back the camera sits so the whole board fits this screen. */
function overviewDistance(aspect: number) {
  const r = SIDE * 0.72;
  const v = THREE.MathUtils.degToRad(FOV) / 2;
  const h = Math.atan(Math.tan(v) * aspect);
  return Math.max(r / Math.tan(h), (r * Math.sin(polarFor(aspect)) * 1.3) / Math.tan(v)) + 1;
}

function lookFrom(dist: number, target: THREE.Vector3, polar = 0.7, azimuth = AZIMUTH): [number, number, number, number, number, number] {
  const x = target.x + dist * Math.sin(polar) * Math.sin(azimuth);
  const y = target.y + dist * Math.cos(polar);
  const z = target.z + dist * Math.sin(polar) * Math.cos(azimuth);
  return [x, y, z, target.x, target.y, target.z];
}

/** Overview by default; while a pawn hops, swing in close and chase it, then ease back out.
 *  `touring` is the opening scene: one long glide round from the side. */
function Rig({ chasing, touring, focus }: { chasing: boolean; touring: boolean; focus: React.RefObject<THREE.Vector3 | null> }) {
  const ref = useRef<CameraControlsImpl>(null);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const far = overviewDistance(aspect);
  const polar = polarFor(aspect);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.maxDistance = far * 1.25;
    if (touring) {
      const mid = new THREE.Vector3();
      c.smoothTime = 3;
      c.setLookAt(...lookFrom(far * 0.75, mid, polar + 0.35, AZIMUTH - 1.6), false);
      // a moment later, so the first frame after a rest doesn't swallow the whole glide
      const t = setTimeout(() => c.setLookAt(...lookFrom(far, mid, polar), true), 400);
      return () => {
        clearTimeout(t);
        c.smoothTime = 0.35;
      };
    }
    if (!chasing) {
      // On a wide screen the controls take a big bite out of the bottom, so aim a little toward you: the board rides higher
      const lift = aspect > 1.2 ? 1.4 : 0;
      const aim = new THREE.Vector3(lift * Math.sin(AZIMUTH), 0, lift * Math.cos(AZIMUTH));
      const t = setTimeout(() => c.setLookAt(...lookFrom(far, aim, polar), true), 700);
      return () => clearTimeout(t);
    }
  }, [far, chasing, touring, polar, aspect]);

  // Each hop moves `focus`; follow it at a closer distance
  useEffect(() => {
    if (!chasing) return;
    const id = setInterval(() => {
      const c = ref.current;
      const f = focus.current;
      if (c && f) c.setLookAt(...lookFrom(Math.min(far * 0.55, 14), f, polar + 0.15), true);
    }, 120);
    return () => clearInterval(id);
  }, [chasing, far, focus, polar]);

  const { ACTION } = CameraControlsImpl;
  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={6}
      minPolarAngle={0.25}
      maxPolarAngle={1.2}
      smoothTime={0.35}
      mouseButtons={{ left: ACTION.ROTATE, middle: ACTION.DOLLY, right: ACTION.NONE, wheel: ACTION.DOLLY }}
      touches={{ one: ACTION.TOUCH_ROTATE, two: ACTION.TOUCH_DOLLY, three: ACTION.NONE }}
    />
  );
}

/** How long the board keeps drawing after the last move, so the camera can glide home. */
const SETTLE_MS = 2200;

/** True while something is moving. The rest of the time a frame is drawn only when something changes. */
function useAwake(busy: boolean) {
  const [awake, setAwake] = useState(true);
  if (busy && !awake) setAwake(true);
  useEffect(() => {
    if (busy) return;
    const id = window.setTimeout(() => setAwake(false), SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [busy]);
  return busy || awake;
}

const SLOW_FRAME = 1 / 40;

/** Watches the frame rate while things move, and trades some sharpness for speed if it drops. */
function Governor() {
  const setDpr = useThree((s) => s.setDpr);
  const seen = useRef({ frames: 0, time: 0 });
  useFrame((_, dt) => {
    const s = seen.current;
    if (dt > 0.4 || document.hidden) return; // that was a rest, not a slow frame
    s.frames += 1;
    s.time += dt;
    if (s.frames < 45) return;
    if (s.time / s.frames > SLOW_FRAME) setDpr(1);
    s.frames = 0;
    s.time = 0;
  });
  return null;
}

/** A resting board draws nothing, so ask for a frame when the phone comes back or the GPU was reset. */
function Redraw() {
  const invalidate = useThree((s) => s.invalidate);
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    const draw = () => invalidate();
    document.addEventListener('visibilitychange', draw);
    canvas.addEventListener('webglcontextrestored', draw);
    return () => {
      document.removeEventListener('visibilitychange', draw);
      canvas.removeEventListener('webglcontextrestored', draw);
    };
  }, [invalidate, canvas]);
  return null;
}

/** Compile the shaders of everything, hidden dice included, in the background: the first throw
 *  otherwise freezes the page while it happens. */
function Warmup() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    gl.compileAsync(scene, camera).catch(() => {}); // failing only means compiling on first sight
  }, [gl, scene, camera]);
  return null;
}

export function RealmScene({ state, reactions, onTileTap, onDiceSettled, onArrived, touring }: {
  state: RealmState;
  reactions: [Reaction | null, Reaction | null];
  onTileTap: (i: number) => void;
  onDiceSettled: () => void;
  onArrived: () => void;
  touring: boolean;
}) {
  const focus = useRef<THREE.Vector3 | null>(null);
  const follow = useCallback((p: THREE.Vector3) => {
    focus.current = p;
  }, []);
  const colors: [string, string] = [state.players[0].color, state.players[1].color];
  const moving = state.phase === 'moving';
  const awake = useAwake(moving || touring || state.phase === 'rolling');
  const phone = window.matchMedia('(pointer: coarse)').matches;

  return (
    <Canvas
      flat
      // three's shader error check stalls the page the first time each shader draws: keep it for dev
      onCreated={({ gl }) => {
        gl.debug.checkShaderErrors = import.meta.env.DEV;
      }}
      frameloop={awake ? 'always' : 'demand'}
      dpr={[1, phone ? 1.5 : 1.75]}
      camera={{ fov: FOV, near: 0.5, far: 200, position: lookFrom(40, new THREE.Vector3()).slice(0, 3) as [number, number, number] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ touchAction: 'none' }}
    >
      {/* No background colour: the page behind paints the night sky and moon. Lights never change. */}
      <fog attach="fog" args={['#0c0b26', 50, 110]} />
      <hemisphereLight args={['#c9c2ff', '#3a2f70', 1.7]} />
      <ambientLight color="#6a5fb8" intensity={0.8} />
      {/* moonlight from the back left, and a pink rim from the right */}
      <directionalLight color="#e6e0ff" intensity={1.7} position={[-10, 16, 4]} />
      <directionalLight color="#ff7ad9" intensity={0.7} position={[12, 6, -10]} />
      <Decor />
      <Board holdings={state.holdings} colors={colors} onTap={onTileTap} />
      <Dice roll={state.dice} onSettled={onDiceSettled} />
      {state.players.map((p, who) => (
        <Pawn
          key={who}
          who={who}
          pos={p.pos}
          color={p.color}
          path={moving && state.turn === who ? state.path : EMPTY}
          reaction={reactions[who]}
          onArrived={onArrived}
          follow={state.turn === who ? follow : undefined}
        />
      ))}
      <Rig chasing={moving} touring={touring} focus={focus} />
      {awake && <Governor />}
      <Redraw />
      <Warmup />
    </Canvas>
  );
}
