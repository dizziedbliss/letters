// What each tool does when you press, drag and let go.
import type { Hands, Pan, Session, Step } from './input';
import {
  boxOf, cellAt, dragged, hasWords, isBoxed, isKnown, isLine, moveDoc, resizeDoc, topAt, turnDoc, withContents,
  type BoxDoc, type Corner, type Doc, type LineDoc,
} from './items';
import type { Board, BoardItem, Change } from './store';
import { addPoint, MAX_POINTS, toDoc, touchesStroke, type Draft, type StrokeDoc } from './stroke';
import { type Tool } from './tools';
import { NONE, STILL, type Ui } from './ui';
import { overlaps, type Point, type View } from './view';

const ERASER_PX = 9; // radius on screen
const GRAB_PX = 6; // how near counts as touching
const DRAG_PX = 4; // before a press becomes a drag
const DOUBLE_MS = 400;
const NOTE = 200;
const TEXT_W = 300;

export interface GestureDeps {
  board: Board;
  view: View;
  ui: Ui;
  /** The stroke being drawn changed; null = nothing being drawn. */
  onDraft(d: Draft | null): void;
}

export function createGestures({ board, view, ui, onDraft }: GestureDeps): Hands['press'] {
  let lastTap = { id: '', at: 0 };
  const px = (n: number) => n / view.get().zoom;
  const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

  // ---- select, move, resize, turn ----

  /** Tapped: select it, and a second tap starts typing. */
  const tapped = (item: BoardItem, p: Point) => {
    const again = lastTap.id === item.id && performance.now() - lastTap.at < DOUBLE_MS;
    lastTap = { id: item.id, at: performance.now() };
    if (again && item.kind === 'table') ui.set({ cell: cellAt(item.doc as BoxDoc, p) });
    ui.set({ selected: new Set([item.id]), editing: again && hasWords(item.kind) ? item.id : null });
  };

  /** Save everything that was dragged as one step. */
  const drop = (keep: boolean) => {
    const { moved } = ui.get();
    if (keep) {
      board.commit(
        [...moved].flatMap(([id, doc]): Change[] => {
          const item = board.item(id); // gone if they removed it mid-drag
          return item ? [{ id, item: { ...item, doc } }] : [];
        }),
      );
    }
    ui.set({ moved: STILL });
  };

  const dragItems = (start: Step, ids: ReadonlySet<string>, onTap: () => void): Session => {
    const all = withContents(board.get().items, ids);
    const from = [...all].flatMap((id) => board.item(id) ?? []);
    let going = false;
    return {
      move(steps) {
        const p = steps.at(-1)!;
        going ||= gap(p, start) > px(DRAG_PX);
        if (going) ui.set({ moved: new Map(from.map((i) => [i.id, moveDoc(i.doc as Doc, p.x - start.x, p.y - start.y)])) });
      },
      end(keep) {
        if (going) drop(keep);
        else if (keep) onTap();
      },
    };
  };

  const dragHandle = (handle: string, item: BoardItem): Session => {
    const doc = item.doc as Doc;
    return {
      move(steps, e) {
        const p = steps.at(-1)!;
        let next: Doc;
        if (handle === 'turn') next = turnDoc(doc as BoxDoc, p);
        else if (handle === 'from' || handle === 'to') {
          const l = doc as LineDoc;
          const [a, b] = handle === 'from' ? [p, { x: l.x + l.dx, y: l.y + l.dy }] : [l, p];
          next = { ...l, x: a.x, y: a.y, dx: b.x - a.x, dy: b.y - a.y };
        } else next = resizeDoc(item.kind, doc, handle as Corner, p, e.shiftKey);
        ui.set({ moved: new Map([[item.id, next]]) });
      },
      end: drop,
    };
  };

  const marquee = (start: Step, already: ReadonlySet<string>): Session => ({
    move(steps) {
      const f = dragged(start, steps.at(-1)!);
      const box = { left: f.x, top: f.y, right: f.x + f.w, bottom: f.y + f.h };
      const inside = board.get().items.filter((i) => {
        if (!isKnown(i.kind)) return false;
        const b = boxOf(i.kind, i.doc as Doc);
        // a section only when all of it is inside, or you'd pick one up whenever you select in it
        return i.kind === 'section' ? b.left >= box.left && b.right <= box.right && b.top >= box.top && b.bottom <= box.bottom : overlaps(b, box);
      });
      ui.set({ marquee: box, selected: new Set([...already, ...inside.map((i) => i.id)]) });
    },
    end(keep) {
      ui.set(keep ? { marquee: null } : { marquee: null, selected: already });
    },
  });

  const select = (p: Step, e: PointerEvent): Session | Pan => {
    const { selected } = ui.get();
    const handle = (e.target as Element).closest<HTMLElement>('[data-handle]')?.dataset.handle;
    const only = selected.size === 1 ? board.item([...selected][0]) : undefined;
    if (handle && only) return dragHandle(handle, only);

    const touch = e.pointerType === 'touch';
    const item = topAt(board.get().items, p, px(touch ? GRAB_PX * 2 : GRAB_PX));
    if (item && e.shiftKey) {
      const next = new Set(selected);
      if (!next.delete(item.id)) next.add(item.id);
      ui.select(next);
      return { move() {}, end() {} };
    }
    if (item && selected.has(item.id)) return dragItems(p, selected, () => tapped(item, p));
    // On a phone a drag moves the board unless you've picked the thing up with a tap first
    if (touch) return { pan: true, tap: () => (item ? tapped(item, p) : ui.select([])) };
    if (item) {
      ui.select([item.id]);
      return dragItems(p, new Set([item.id]), () => tapped(item, p));
    }
    const already = e.shiftKey ? selected : NONE;
    ui.select(already);
    return marquee(p, already);
  };

  // ---- drawing and erasing ----

  const draw = (tool: 'marker' | 'highlighter', p: Step, e: PointerEvent): Session => {
    let draft: Draft = { pen: tool, ...ui.get().inks[tool], stylus: e.pointerType === 'pen', points: [[p.x, p.y, p.pressure]] };
    const save = () => board.add('stroke', toDoc(draft, view.get().zoom));
    onDraft(draft);
    return {
      move(steps) {
        for (const s of steps) {
          addPoint(draft, s, s.pressure, px(0.8));
          if (draft.points.length >= MAX_POINTS) {
            save();
            draft = { ...draft, points: draft.points.slice(-1) };
          }
        }
        onDraft(draft);
      },
      end(keep) {
        if (keep) save();
        onDraft(null);
      },
    };
  };

  const erase = (start: Step): Session => {
    const hit = new Set<string>();
    let last: Point = start;
    const rub = (to: Point) => {
      const before = hit.size;
      const r = px(ERASER_PX);
      for (const i of board.get().items) {
        if (hit.has(i.id)) continue;
        if (i.kind === 'stroke' && touchesStroke(i.doc as StrokeDoc, last, to, r)) hit.add(i.id);
        // tape is a straight strip: a thin stroke along it hits the same
        if (i.kind === 'tape' && touchesStroke(asStroke(i.doc as LineDoc), last, to, r)) hit.add(i.id);
      }
      if (hit.size > before) ui.set({ fading: new Set(hit) });
      last = to;
    };
    rub(start);
    return {
      move: (steps) => steps.forEach(rub),
      end(keep) {
        if (keep) board.remove(hit);
        ui.set({ fading: NONE });
      },
    };
  };

  // ---- putting new things down ----

  /** Add it, pick it up, and go back to the pointer. */
  const place = (kind: string, doc: Doc, type = false) => {
    const item = board.add(kind, doc, kind === 'section' ? 'bottom' : 'top');
    ui.set({ tool: 'select', ghost: null, selected: new Set([item.id]), editing: type ? item.id : null, fresh: item.id });
  };

  const onRelease = (go: () => void): Session => ({
    move() {},
    end(keep) {
      if (keep) go();
    },
  });

  /** Drag out a box, or tap for one of the usual size. */
  const dragBox = (kind: string, start: Step, usual: { w: number; h: number }, make: (f: { x: number; y: number; w: number; h: number }) => BoxDoc): Session => {
    let doc: BoxDoc | null = null;
    return {
      move(steps, e) {
        const p = { ...steps.at(-1)! };
        if (e.shiftKey) {
          const side = Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y));
          p.x = start.x + side * Math.sign(p.x - start.x);
          p.y = start.y + side * Math.sign(p.y - start.y);
        }
        const f = dragged(start, p);
        doc = Math.max(f.w, f.h) > px(DRAG_PX * 2) ? make({ ...f, w: Math.max(f.w, 16), h: Math.max(f.h, 16) }) : null;
        ui.set({ ghost: doc && { kind, doc } });
      },
      end(keep) {
        ui.set({ ghost: null });
        if (keep) place(kind, doc ?? make({ x: start.x - usual.w / 2, y: start.y - usual.h / 2, ...usual }));
      },
    };
  };

  const dragLine = (kind: 'arrow' | 'tape', start: Step): Session => {
    let doc: LineDoc | null = null;
    return {
      move(steps) {
        const p = steps.at(-1)!;
        doc = gap(p, start) > px(DRAG_PX * 2) ? { x: start.x, y: start.y, dx: p.x - start.x, dy: p.y - start.y, ...ui.get().inks[kind] } : null;
        ui.set({ ghost: doc && { kind, doc } });
      },
      end(keep) {
        ui.set({ ghost: null });
        if (!keep || !doc) return;
        // tape stays in hand, like a pen
        if (kind === 'tape') board.add(kind, doc);
        else place(kind, doc);
      },
    };
  };

  const use: Record<Exclude<Tool, 'select' | 'hand'>, (p: Step, e: PointerEvent) => Session> = {
    marker: (p, e) => draw('marker', p, e),
    highlighter: (p, e) => draw('highlighter', p, e),
    eraser: erase,
    tape: (p) => dragLine('tape', p),
    arrow: (p) => dragLine('arrow', p),
    note: (p) => onRelease(() => place('note', { x: p.x - NOTE / 2, y: p.y - NOTE / 2, w: NOTE, h: NOTE, color: ui.get().papers.note, text: '' }, true)),
    text: (p) =>
      onRelease(() => {
        const ink = ui.get().inks.text;
        place('text', { x: p.x, y: p.y - ink.size * 0.65, w: Math.max(TEXT_W, ink.size * 9), h: ink.size * 1.3, text: '', ...ink }, true);
      }),
    shape: (p) => dragBox('shape', p, { w: 160, h: 160 }, (f) => ({ ...f, shape: ui.get().shape, color: ui.get().papers.shape, text: '' })),
    section: (p) => dragBox('section', p, { w: 640, h: 420 }, (f) => ({ ...f, color: ui.get().papers.section, text: 'Section' })),
    table: (p) =>
      dragBox('table', p, { w: 420, h: 180 }, (f) => {
        // about as many cells as fit where you dragged
        const rows = Math.min(12, Math.max(1, Math.round(f.h / 60)));
        const cols = Math.min(12, Math.max(1, Math.round(f.w / 140)));
        return { ...f, color: ui.get().papers.table, cells: Array.from({ length: rows }, () => Array<string>(cols).fill('')) };
      }),
    stamp: (p) =>
      onRelease(() => {
        const size = Math.max(56, px(56)); // stays easy to see when you're zoomed out
        const item = board.add('stamp', { x: p.x - size / 2, y: p.y - size / 2, w: size, h: size, emoji: ui.get().stamp, rot: Math.round(Math.random() * 30 - 15 + 360) % 360 });
        ui.set({ fresh: item.id });
      }),
  };

  return (p, e) => {
    const { tool } = ui.get();
    if (tool === 'hand') return { pan: true };
    if (tool === 'select') return select(p, e);
    return use[tool](p, e);
  };
}

const strokes = new WeakMap<LineDoc, StrokeDoc>();
function asStroke(l: LineDoc): StrokeDoc {
  let s = strokes.get(l);
  if (!s) strokes.set(l, (s = { pen: 'marker', x: l.x, y: l.y, color: l.color, size: l.size, points: [0, 0, l.dx, l.dy] }));
  return s;
}

/** Copies of these, a little down and to the right, picked up. */
export function duplicate(board: Board, ui: Ui, items: BoardItem[]) {
  let z = board.get().items.at(-1)?.z ?? 0;
  const copies = items.filter((i) => isKnown(i.kind)).map((i) => ({ ...i, id: crypto.randomUUID(), z: i.kind === 'section' ? i.z : ++z, doc: moveDoc(i.doc as Doc, 28, 28) }));
  board.commit(copies.map((item) => ({ id: item.id, item })));
  ui.set({ tool: 'select', selected: new Set(copies.map((i) => i.id)), editing: null });
}

/** Which handles a selected thing gets. */
export function handlesFor(kind: string): string[] {
  if (isLine(kind)) return ['from', 'to'];
  const corners = ['nw', 'ne', 'se', 'sw'];
  return isBoxed(kind) && kind !== 'section' ? [...corners, 'turn'] : corners;
}


