import { describe, expect, it } from 'vitest';
import { boxOf, cellAt, frameOf, hits, middleOf, moveDoc, regrid, resizeDoc, topAt, turn, turnDoc, withContents, type BoxDoc, type Doc, type LineDoc } from './items';
import type { BoardItem } from './store';
import type { StrokeDoc } from './stroke';

const note: BoxDoc = { x: 0, y: 0, w: 100, h: 60, text: 'hi' };
const item = (id: string, kind: string, doc: Doc, z = 0): BoardItem => ({ id, kind, z, doc });
const cornerOf = (f: BoxDoc, sx: number, sy: number) => {
  const m = middleOf(f);
  const c = turn({ x: (sx * f.w) / 2, y: (sy * f.h) / 2 }, f.rot);
  return { x: m.x + c.x, y: m.y + c.y };
};

describe('things on the board', () => {
  it('a turned box hits where it is drawn, not where it was', () => {
    const upright = { ...note, w: 100, h: 20 };
    const turned = { ...upright, rot: 90 };
    expect(hits('note', upright, { x: 95, y: 10 }, 0)).toBe(true);
    expect(hits('note', turned, { x: 95, y: 10 }, 0)).toBe(false);
    expect(hits('note', turned, { x: 50, y: 55 }, 0)).toBe(true);
    expect(boxOf('note', turned).bottom).toBeCloseTo(60);
  });

  it('a section is held by its tab or edge; its inside is just board', () => {
    const s: BoxDoc = { x: 0, y: 0, w: 400, h: 300, text: 'plans' };
    expect(hits('section', s, { x: 200, y: 150 }, 6)).toBe(false);
    expect(hits('section', s, { x: 1, y: 150 }, 6)).toBe(true);
    expect(hits('section', s, { x: 20, y: -15 }, 6)).toBe(true);
  });

  it('picks the top one, and ignores kinds it does not know', () => {
    const items = [item('low', 'note', note), item('high', 'note', note), item('new', 'hologram', note)];
    expect(topAt(items, { x: 10, y: 10 }, 0)?.id).toBe('high');
    expect(topAt(items, { x: 500, y: 10 }, 0)).toBeNull();
  });

  it('moving a section brings what is inside, not what is outside', () => {
    const items = [
      item('s', 'section', { x: 0, y: 0, w: 500, h: 500 }),
      item('in', 'note', note),
      item('out', 'note', { ...note, x: 900 }),
    ];
    expect([...withContents(items, new Set(['s']))].sort()).toEqual(['in', 's']);
    expect([...withContents(items, new Set(['in']))]).toEqual(['in']);
  });
});

describe('resizing', () => {
  it('keeps the opposite corner still, even when turned', () => {
    for (const rot of [0, 30, 135, 270]) {
      const f = { ...note, rot };
      const to = cornerOf({ ...f, w: 260, h: 200 }, 1, 1);
      const out = resizeDoc('note', f, 'se', to, false) as BoxDoc;
      expect(cornerOf(out, -1, -1).x).toBeCloseTo(cornerOf(f, -1, -1).x, 1);
      expect(cornerOf(out, -1, -1).y).toBeCloseTo(cornerOf(f, -1, -1).y, 1);
    }
  });

  it('photos keep their proportions; nothing turns inside out', () => {
    const photo = resizeDoc('image', { x: 0, y: 0, w: 200, h: 100, src: 'x' }, 'se', { x: 400, y: 110 }, false) as BoxDoc;
    expect(photo.w / photo.h).toBeCloseTo(2);
    const tiny = resizeDoc('note', note, 'se', { x: -500, y: -500 }, false) as BoxDoc;
    expect(tiny).toMatchObject({ x: 0, y: 0, w: 16, h: 16 });
  });

  it('a drawing scales with its line, from its corner', () => {
    const s: StrokeDoc = { pen: 'marker', x: 10, y: 10, color: '#000', size: 4, points: [0, 0, 100, 50] };
    const f = frameOf('stroke', s);
    const big = resizeDoc('stroke', s, 'se', { x: f.x + f.w * 2, y: f.y + f.h * 2 }, false) as StrokeDoc;
    expect(big.size).toBeCloseTo(8);
    expect(big.points[2]).toBeCloseTo(200);
    expect(frameOf('stroke', big).x).toBeCloseTo(f.x);
  });
});

describe('moving and turning', () => {
  it('moves lines and boxes alike', () => {
    const line: LineDoc = { x: 1, y: 2, dx: 50, dy: 0, color: '#000', size: 3 };
    expect(moveDoc(line, 10, -5)).toEqual({ ...line, x: 11, y: -3 });
  });

  it('eases onto straight angles', () => {
    expect(turnDoc(note, { x: 50, y: -500 }).rot).toBe(0);
    expect(turnDoc(note, { x: 900, y: 35 }).rot).toBe(90);
    expect(turnDoc(note, { x: 50 + 100, y: 30 - 260 }).rot).toBe(21);
  });
});

describe('tables', () => {
  const t: BoxDoc = { x: 0, y: 0, w: 200, h: 100, cells: [['a', 'b'], ['c', 'd']] };
  it('finds the cell under a tap', () => {
    expect(cellAt(t, { x: 150, y: 20 })).toEqual([0, 1]);
    expect(cellAt({ ...t, rot: 180 }, { x: 150, y: 20 })).toEqual([1, 0]);
  });
  it('grows and shrinks without moving what is in it', () => {
    const big = regrid(t, 3, 2);
    expect(big).toMatchObject({ w: 200, h: 150, cells: [['a', 'b'], ['c', 'd'], ['', '']] });
    expect(regrid(big, 2, 1)).toMatchObject({ w: 100, h: 100, cells: [['a'], ['c']] });
  });
});
