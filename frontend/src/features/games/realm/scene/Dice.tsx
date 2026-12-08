import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Outlines } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { dieFace } from './textures';
import { INK, ramp } from './toon';
import { THROW_SECONDS } from '../board';

const SIZE = 0.85;
const REST_Y = 0.03 + SIZE / 2;

// BoxGeometry's faces are +x, -x, +y, -y, +z, -z. Opposite faces add up to 7.
const FACE_VALUES = [2, 5, 1, 6, 3, 4];
const NORMALS: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0),
  6: new THREE.Vector3(0, -1, 0),
  2: new THREE.Vector3(1, 0, 0),
  5: new THREE.Vector3(-1, 0, 0),
  3: new THREE.Vector3(0, 0, 1),
  4: new THREE.Vector3(0, 0, -1),
};
const UP = new THREE.Vector3(0, 1, 0);

/** The rotation that leaves `value` facing up, turned by `yaw` about the vertical. */
function restingRotation(value: number, yaw: number) {
  const align = new THREE.Quaternion().setFromUnitVectors(NORMALS[value], UP);
  return new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(align);
}

interface Throw {
  from: THREE.Vector3;
  to: THREE.Vector3;
  end: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
}

/**
 * Two moonstone d6. The result is decided first; the throw is then animated so the die tumbles in
 * from the near edge, bounces twice in the summoning circle and settles showing that value.
 * The other phone gets the same numbers, so both see the same faces.
 */
export function Dice({ roll, onSettled }: { roll: { a: number; b: number; id: number } | null; onSettled: () => void }) {
  const materials = useMemo(() => FACE_VALUES.map((v) => new THREE.MeshToonMaterial({ map: dieFace(v), gradientMap: ramp })), []);
  // Rounded corners keep the faces (and their order) of a plain box, so FACE_VALUES still holds
  const geometry = useMemo(() => new RoundedBoxGeometry(SIZE, SIZE, SIZE, 3, 0.13), []);
  useEffect(() => () => {
    materials.forEach((m) => { m.map?.dispose(); m.dispose(); });
    geometry.dispose();
  }, [materials, geometry]);

  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const throws = useRef<Throw[] | null>(null);
  const clock = useRef(0);
  const done = useRef(onSettled);
  useEffect(() => {
    done.current = onSettled;
  });

  useEffect(() => {
    if (!roll) return;
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    throws.current = [roll.a, roll.b].map((v, k) => ({
      from: new THREE.Vector3(5.5 + k * 0.8, 3.5, 6.5 - k * 0.6),
      to: new THREE.Vector3(k === 0 ? -0.7 : 0.75, REST_Y, k === 0 ? 0.55 : -0.45),
      end: restingRotation(v, rand(0, Math.PI * 2)),
      axis: new THREE.Vector3(rand(-1, 1), rand(-0.3, 0.3), rand(-1, 1)).normalize(),
      spin: rand(9, 14),
    }));
    clock.current = 0;
  }, [roll]);

  useFrame((_, dt) => {
    const th = throws.current;
    if (!th) return;
    clock.current += Math.min(dt, 0.1); // the first frame after a rest reports the whole rest
    const t = Math.min(clock.current / THROW_SECONDS, 1);
    const ease = 1 - (1 - t) ** 3;
    th.forEach((d, k) => {
      const m = meshes.current[k];
      if (!m) return;
      m.position.lerpVectors(d.from, d.to, ease);
      // Two shrinking bounces on the way in
      m.position.y = REST_Y + (d.from.y - REST_Y) * (1 - t) ** 2 * Math.abs(Math.cos(t * Math.PI * 2.5));
      const left = d.spin * (1 - ease);
      m.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(d.axis, left).multiply(d.end));
    });
    if (t >= 1) {
      throws.current = null;
      done.current();
    }
  });

  return (
    <group visible={!!roll}>
      {[0, 1].map((k) => (
        <mesh key={k} ref={(m) => { meshes.current[k] = m; }} geometry={geometry} material={materials} position={[k ? 0.75 : -0.7, REST_Y, k ? -0.45 : 0.55]}>
          <Outlines thickness={0.035} color={INK} />
        </mesh>
      ))}
    </group>
  );
}
