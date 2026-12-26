import { describe, expect, it } from 'vitest';
import { atDoor } from './motion';

/** Where the cropped, shrunk page ends up on screen. */
const box = (f: Keyframe, vw: number, vh: number) => {
  const [, x, y, s] = /translate\((.+)px, (.+)px\) scale\((.+)\)/.exec(String(f.transform))!.map(Number);
  const [, right, bottom] = /inset\(0 (.+?)px (.+?)px/.exec(String(f.clipPath))!.map(Number);
  return { x, y, w: (vw - right) * s, h: (vh - bottom) * s };
};

describe('a page folded into its door', () => {
  it('covers the door exactly, whatever its shape', () => {
    for (const door of [{ x: 20, y: 300, w: 160, h: 140 }, { x: 40, y: 90, w: 700, h: 80 }, { x: 5, y: 5, w: 60, h: 400 }]) {
      const b = box(atDoor(door, 390, 844), 390, 844);
      expect(b.x).toBe(door.x);
      expect(b.y).toBe(door.y);
      expect(b.w).toBeCloseTo(door.w);
      expect(b.h).toBeCloseTo(door.h);
    }
  });
});
