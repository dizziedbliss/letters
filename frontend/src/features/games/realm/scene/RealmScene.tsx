import { useCallback, useEffect, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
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

function lookFrom(dist: number, target: THREE.Vector3, polar = 0.7): [number, number, number, number, number, number] {
  const x = target.x + dist * Math.sin(polar) * Math.sin(AZIMUTH);
  const y = target.y + dist * Math.cos(polar);
  const z = target.z + dist * Math.sin(polar) * Math.cos(AZIMUTH);
  return [x, y, z, target.x, target.y, target.z];
}

/** Overview by default; while a pawn hops, swing in close and chase it, then ease back out. */
function Rig({ chasing, focus }: { chasing: boolean; focus: React.RefObject<THREE.Vector3 | null> }) {
  const ref = useRef<CameraControlsImpl>(null);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const far = overviewDistance(aspect);
  const polar = polarFor(aspect);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.maxDistance = far * 1.25;
    if (!chasing) {
      // On a wide screen the controls take a big bite out of the bottom, so aim a little toward you: the board rides higher
      const lift = aspect > 1.2 ? 1.4 : 0;
      const aim = new THREE.Vector3(lift * Math.sin(AZIMUTH), 0, lift * Math.cos(AZIMUTH));
      const t = setTimeout(() => c.setLookAt(...lookFrom(far, aim, polar), true), 700);
      return () => clearTimeout(t);
    }
  }, [far, chasing, polar, aspect]);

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

export function RealmScene({ state, reactions, onTileTap, onDiceSettled, onArrived }: {
  state: RealmState;
  reactions: [Reaction | null, Reaction | null];
  onTileTap: (i: number) => void;
  onDiceSettled: () => void;
  onArrived: () => void;
}) {
  const focus = useRef<THREE.Vector3 | null>(null);
  const follow = useCallback((p: THREE.Vector3) => {
    focus.current = p;
  }, []);
  const colors: [string, string] = [state.players[0].color, state.players[1].color];
  const moving = state.phase === 'moving';

  return (
    <Canvas
      flat
      dpr={[1, 1.75]}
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
      <Rig chasing={moving} focus={focus} />
    </Canvas>
  );
}
