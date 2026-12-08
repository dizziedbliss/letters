import * as THREE from 'three';

/**
 * The anime look: every lit surface uses MeshToonMaterial with this three-step ramp, so light falls
 * in flat bands (shadow, mid, lit) instead of a glossy gradient. Nearest filtering keeps the steps hard.
 */
export const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

/** The ink line drawn around models. */
export const INK = '#07061a';

/** Seeded so the scenery is laid out the same on every phone. */
export function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}
