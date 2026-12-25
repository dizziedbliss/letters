import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, MIN_ZOOM, clampCamera, contains, fitBox, toWorld, unionBox, visibleBox, zoomAt } from './view';

describe('the board camera', () => {
  it('keeps the spot under your fingers still while zooming', () => {
    const at = { x: 120, y: 300 };
    const before = { x: 37, y: -80, zoom: 0.7 };
    const after = zoomAt(before, at, 2.3);
    expect(after.zoom).toBeCloseTo(1.61);
    expect(toWorld(after, at).x).toBeCloseTo(toWorld(before, at).x);
    expect(toWorld(after, at).y).toBeCloseTo(toWorld(before, at).y);
  });

  it('stops zooming at the limits without sliding away', () => {
    const at = { x: 50, y: 50 };
    const max = zoomAt({ x: 5, y: 5, zoom: MAX_ZOOM }, at, 3);
    expect(max).toEqual({ x: 5, y: 5, zoom: MAX_ZOOM });
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, at, 0.0001).zoom).toBe(MIN_ZOOM);
  });

  it('fits everything on screen, centred, and never blows a dot up', () => {
    const box = { left: -4000, top: 100, right: 2000, bottom: 900 };
    const c = fitBox(box, 390, 844);
    expect(contains(visibleBox(c, 390, 844), box)).toBe(true);
    expect(fitBox({ left: 0, top: 0, right: 2, bottom: 2 }, 390, 844).zoom).toBe(1);
  });

  it('cannot get lost past the far edge', () => {
    expect(clampCamera({ x: -1e12, y: 0, zoom: 1 }).x).toBeGreaterThan(-1e6);
  });

  it('unions boxes, and has none for an empty board', () => {
    expect(unionBox([])).toBeNull();
    expect(unionBox([{ left: 0, top: 0, right: 1, bottom: 1 }, { left: -5, top: 2, right: 0, bottom: 9 }])).toEqual({ left: -5, top: 0, right: 1, bottom: 9 });
  });
});
