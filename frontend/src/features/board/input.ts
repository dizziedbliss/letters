// Fingers, stylus, mouse, wheel and trackpad on the board, turned into drawing, erasing and moving.
//
// One finger (or the mouse) uses the tool in hand. Two fingers always move and zoom. Once a stylus
// has been used, fingers only move the board, so a resting palm never draws.
import { addPoint, MAX_POINTS, type Draft } from './stroke';
import { isPen, type Ink, type Tool } from './tools';
import { toWorld, zoomAt, type Point, type View } from './view';

const ERASER_PX = 9; // radius on screen
const PINCH_GRACE_MS = 250; // a second finger this soon means "pinch", so the first one's mark is dropped
const MIN_GAP_PX = 0.8;
const FLICK = 0.25; // px per ms

export interface InputHandlers {
  tool(): Tool;
  ink(): Ink;
  /** The stroke being drawn changed; null = nothing being drawn. */
  onDraft(d: Draft | null): void;
  onStroke(d: Draft): void;
  /** The eraser went from a to b (world). */
  onErase(a: Point, b: Point, radius: number): void;
  /** Eraser lifted: remove what it touched, or not. */
  onEraseEnd(remove: boolean): void;
  /** The hand is dragging the board (for the cursor). */
  onGrab(on: boolean): void;
}

type Gesture =
  | { kind: 'none' }
  | { kind: 'draw'; pointer: number; touch: boolean; since: number; draft: Draft }
  | { kind: 'erase'; pointer: number; touch: boolean; since: number; last: Point }
  | { kind: 'move'; vx: number; vy: number; at: number };

export function attachInput(root: HTMLElement, view: View, on: InputHandlers): () => void {
  const down = new Map<number, Point>();
  let gesture: Gesture = { kind: 'none' };
  let stylusSeen = false;
  let space = false;

  const spot = (e: PointerEvent | WheelEvent): Point => ({ x: e.clientX, y: e.clientY });

  /** Finish what's being drawn or erased. `keep` false throws it away. */
  const finish = (keep: boolean) => {
    const g = gesture;
    gesture = { kind: 'none' };
    if (g.kind === 'draw') {
      if (keep) on.onStroke(g.draft);
      on.onDraft(null);
    }
    if (g.kind === 'erase') on.onEraseEnd(keep);
    if (g.kind === 'move') on.onGrab(false);
  };

  const startMove = () => {
    gesture = { kind: 'move', vx: 0, vy: 0, at: performance.now() };
    on.onGrab(true);
  };

  const onDown = (e: PointerEvent) => {
    const touch = e.pointerType === 'touch';
    if (!touch && e.button !== 0 && !(e.button === 1 && e.pointerType === 'mouse')) return;
    if (e.pointerType === 'pen') {
      stylusSeen = true;
      down.clear(); // a palm that landed first
      finish(false);
    } else if ((gesture.kind === 'draw' || gesture.kind === 'erase') && !(touch && gesture.touch)) {
      return; // busy with the stylus or mouse: ignore the rest
    }
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.(); // so the keyboard talks to the board
    view.stop();
    root.setPointerCapture(e.pointerId);
    const p = spot(e);
    down.set(e.pointerId, p);

    if (gesture.kind === 'draw' || gesture.kind === 'erase') {
      finish(performance.now() - gesture.since > PINCH_GRACE_MS);
      startMove();
      return;
    }
    if (gesture.kind === 'move') return; // another finger joins the pinch

    const tool = on.tool();
    if (tool === 'hand' || space || e.button === 1 || (touch && stylusSeen)) return startMove();
    const base = { pointer: e.pointerId, touch, since: performance.now() };
    const world = toWorld(view.get(), p);
    if (isPen(tool)) {
      const draft: Draft = { pen: tool, ...on.ink(), stylus: e.pointerType === 'pen', points: [[world.x, world.y, e.pressure || 0.5]] };
      gesture = { kind: 'draw', ...base, draft };
      on.onDraft(draft);
    } else {
      gesture = { kind: 'erase', ...base, last: world };
      on.onErase(world, world, ERASER_PX / view.get().zoom);
    }
  };

  const middle = (): Point & { spread: number } => {
    const pts = [...down.values()];
    const x = pts.reduce((n, p) => n + p.x, 0) / pts.length;
    const y = pts.reduce((n, p) => n + p.y, 0) / pts.length;
    return { x, y, spread: pts.reduce((n, p) => n + Math.hypot(p.x - x, p.y - y), 0) / pts.length };
  };

  const onMove = (e: PointerEvent) => {
    if (!down.has(e.pointerId)) return;
    const g = gesture;
    if (g.kind === 'move') {
      const a = middle();
      down.set(e.pointerId, spot(e));
      const b = middle();
      const moved = { ...view.get() };
      moved.x += b.x - a.x;
      moved.y += b.y - a.y;
      view.set(a.spread > 1 && b.spread > 1 ? zoomAt(moved, b, b.spread / a.spread) : moved);
      const now = performance.now();
      const dt = Math.max(1, now - g.at);
      const k = Math.min(1, dt / 40); // the last ~40 ms decide the flick
      g.vx += ((b.x - a.x) / dt - g.vx) * k;
      g.vy += ((b.y - a.y) / dt - g.vy) * k;
      g.at = now;
      return;
    }
    if (g.kind === 'none' || g.pointer !== e.pointerId) return;
    down.set(e.pointerId, spot(e));
    const camera = view.get();
    // browsers bundle fast movement into one event; the in-between points keep curves round
    const steps = e.getCoalescedEvents?.() ?? [];
    for (const step of steps.length ? steps : [e]) {
      const p = toWorld(camera, spot(step));
      if (g.kind === 'draw') {
        addPoint(g.draft, p, step.pressure || 0.5, MIN_GAP_PX / camera.zoom);
        if (g.draft.points.length >= MAX_POINTS) {
          on.onStroke(g.draft);
          g.draft = { ...g.draft, points: g.draft.points.slice(-1) };
        }
      } else {
        on.onErase(g.last, p, ERASER_PX / camera.zoom);
        g.last = p;
      }
    }
    if (g.kind === 'draw') on.onDraft(g.draft);
  };

  const onUp = (e: PointerEvent) => {
    if (!down.delete(e.pointerId)) return;
    const g = gesture;
    if (g.kind === 'move') {
      if (down.size) return; // still a finger on the board: keep moving with it
      finish(true);
      if (e.type === 'pointerup' && performance.now() - g.at < 50 && Math.hypot(g.vx, g.vy) > FLICK) view.glide(g.vx, g.vy);
    } else if (g.kind !== 'none' && g.pointer === e.pointerId) {
      finish(true);
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    if (e.ctrlKey || e.metaKey) {
      // a trackpad pinch arrives as ctrl + wheel with small steps; a mouse wheel sends big ones
      const step = Math.max(-30, Math.min(30, dy));
      view.set(zoomAt(view.get(), spot(e), Math.exp(-step * 0.01)));
      return;
    }
    const sideways = e.shiftKey && !dx; // shift + wheel, where the browser doesn't swap it itself
    const c = view.get();
    view.set({ ...c, x: c.x - (sideways ? dy : dx), y: c.y - (sideways ? 0 : dy) });
  };

  const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && !!e.target.closest('input, textarea, button, [contenteditable="true"], [role="alertdialog"]');
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && (gesture.kind === 'draw' || gesture.kind === 'erase')) finish(false);
    if (e.code !== 'Space' || typing(e)) return;
    e.preventDefault();
    if (space === (e.type === 'keydown')) return;
    space = e.type === 'keydown';
    root.toggleAttribute('data-space', space);
  };
  const onBlur = () => {
    space = false;
    root.removeAttribute('data-space');
  };
  const stopDefault = (e: Event) => e.preventDefault();

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('gesturestart', stopDefault); // Safari's own pinch-zoom of the page
  root.addEventListener('contextmenu', stopDefault); // long press while drawing
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', onBlur);
  return () => {
    finish(true); // leaving mid-stroke keeps it
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    root.removeEventListener('wheel', onWheel);
    root.removeEventListener('gesturestart', stopDefault);
    root.removeEventListener('contextmenu', stopDefault);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    window.removeEventListener('blur', onBlur);
  };
}
