import { describe, expect, it } from 'vitest';
import { addPoint, strokeBox, strokePath, toDoc, touchesStroke, type Draft } from './stroke';

const draft = (points: [number, number, number][], stylus = false): Draft => ({ pen: 'marker', color: '#111114', size: 4, stylus, points });
const line = toDoc(draft([[100, 100, 0.5], [200, 100, 0.5]]), 1);

describe('strokes', () => {
  it('saves points relative to where the stroke began', () => {
    expect(line).toMatchObject({ x: 100, y: 100, points: [0, 0, 100, 0] });
    expect(line.pressure).toBeUndefined();
  });

  it('keeps pressure only from a stylus, one value per point', () => {
    expect(toDoc(draft([[0, 0, 0.123], [5, 5, 0.9]], true), 1).pressure).toEqual([0.12, 0.9]);
  });

  it('keeps finer points when drawn close up', () => {
    const d = draft([[0.123, 0, 0.5], [0.456, 0, 0.5]]);
    expect(toDoc(d, 1).points[2]).toBe(0.4);
    expect(toDoc(d, 8).points[2]).toBe(0.34);
  });

  it('skips points too close to the last one', () => {
    const d = draft([[0, 0, 0.5]]);
    expect(addPoint(d, { x: 0.2, y: 0 }, 0.5, 1)).toBe(false);
    expect(addPoint(d, { x: 3, y: 0 }, 0.5, 1)).toBe(true);
    expect(d.points).toHaveLength(2);
  });

  it('a single tap still draws a dot', () => {
    const dot = toDoc(draft([[10, 10, 0.5]]), 1);
    expect(strokePath(dot)).toMatch(/^M.*Z$/);
    expect(touchesStroke(dot, { x: 11, y: 10 }, { x: 11, y: 10 }, 1)).toBe(true);
  });

  it('fits its thickness inside its box', () => {
    expect(strokeBox(line)).toEqual({ left: 96, top: 96, right: 204, bottom: 104 });
  });
});

describe('the eraser', () => {
  it('hits when it touches, misses when it does not', () => {
    expect(touchesStroke(line, { x: 150, y: 108 }, { x: 150, y: 108 }, 7)).toBe(true);
    expect(touchesStroke(line, { x: 150, y: 120 }, { x: 150, y: 120 }, 7)).toBe(false);
  });

  it('a fast swipe across counts, even with no point near the line', () => {
    expect(touchesStroke(line, { x: 150, y: 0 }, { x: 150, y: 300 }, 1)).toBe(true);
  });

  it('inside the box but off the ink is a miss', () => {
    const diagonal = toDoc(draft([[0, 0, 0.5], [100, 100, 0.5]]), 1);
    expect(touchesStroke(diagonal, { x: 90, y: 10 }, { x: 90, y: 10 }, 5)).toBe(false);
  });
});
