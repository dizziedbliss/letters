// Fingers, stylus, mouse, wheel and trackpad on the board. This file decides whether a press moves
// the board or belongs to the tool in hand; what the tool does with it is in gestures.ts.
//
// One finger (or the mouse) uses the tool. Two fingers always move and zoom. Once a stylus has been
// used, fingers only move the board, so a resting palm never draws.
import { toWorld, zoomAt, type Point, type View } from './view';

const PINCH_GRACE_MS = 250; // a second finger this soon means "pinch", so what the first one did is dropped
const TAP_PX = 5; // less than this is a tap, not a drag
const FLICK = 0.25; // px per ms

/** Where the pointer went, in world units. */
export interface Step extends Point {
  pressure: number;
}

/** What a tool does from press to release. */
export interface Session {
  move(steps: Step[], e: PointerEvent): void;
  /** `keep` false = called off (a pinch, or Esc): put things back. */
  end(keep: boolean): void;
}

/** "Drag the board instead", and what to do if it turns out to be just a tap. */
export interface Pan {
  pan: true;
  tap?: () => void;
}

export interface Hands {
  press(p: Step, e: PointerEvent): Session | Pan;
  /** The board is being dragged (for the cursor). */
  onGrab(on: boolean): void;
}

type Gesture =
  | { kind: 'none' }
  | { kind: 'tool'; pointer: number; touch: boolean; since: number; session: Session }
  | { kind: 'move'; vx: number; vy: number; at: number; travelled: number; tap?: () => void };

export function attachInput(root: HTMLElement, view: View, hands: Hands): () => void {
  const down = new Map<number, Point>();
  let gesture: Gesture = { kind: 'none' };
  let stylusSeen = false;
  let space = false;

  const spot = (e: PointerEvent | WheelEvent): Point => ({ x: e.clientX, y: e.clientY });

  /** End what's going on. `keep` false calls it off. */
  const finish = (keep: boolean) => {
    const g = gesture;
    gesture = { kind: 'none' };
    if (g.kind === 'tool') g.session.end(keep);
    if (g.kind === 'move') hands.onGrab(false);
  };

  const startMove = (tap?: () => void) => {
    gesture = { kind: 'move', vx: 0, vy: 0, at: performance.now(), travelled: 0, tap };
    hands.onGrab(true);
  };

  const step = (e: PointerEvent): Step => ({ ...toWorld(view.get(), spot(e)), pressure: e.pressure || 0.5 });

  const onDown = (e: PointerEvent) => {
    if ((e.target as Element).closest('textarea')) return; // placing the cursor in the words
    const touch = e.pointerType === 'touch';
    if (!touch && e.button !== 0 && !(e.button === 1 && e.pointerType === 'mouse')) return;
    if (e.pointerType === 'pen') {
      stylusSeen = true;
      down.clear(); // a palm that landed first
      finish(false);
    } else if (gesture.kind === 'tool' && !(touch && gesture.touch)) {
      return; // busy with the stylus or mouse: ignore the rest
    }
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.(); // done typing; the keyboard talks to the board
    view.stop();
    root.setPointerCapture(e.pointerId);
    down.set(e.pointerId, spot(e));

    if (gesture.kind === 'tool') {
      finish(performance.now() - gesture.since > PINCH_GRACE_MS);
      return startMove();
    }
    if (gesture.kind === 'move') {
      gesture.tap = undefined; // another finger joins: a pinch
      return;
    }
    if (space || e.button === 1 || (touch && stylusSeen)) return startMove();
    const what = hands.press(step(e), e);
    if ('pan' in what) startMove(what.tap);
    else gesture = { kind: 'tool', pointer: e.pointerId, touch, since: performance.now(), session: what };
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
      g.travelled += Math.hypot(b.x - a.x, b.y - a.y);
      return;
    }
    if (g.kind === 'none' || g.pointer !== e.pointerId) return;
    down.set(e.pointerId, spot(e));
    // browsers bundle fast movement into one event; the in-between points keep curves round
    const steps = e.getCoalescedEvents?.() ?? [];
    g.session.move((steps.length ? steps : [e]).map(step), e);
  };

  const onUp = (e: PointerEvent) => {
    if (!down.delete(e.pointerId)) return;
    const g = gesture;
    if (g.kind === 'move') {
      if (down.size) return; // still a finger on the board: keep moving with it
      finish(true);
      if (e.type === 'pointerup' && g.travelled < TAP_PX) return g.tap?.();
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
      const amount = Math.max(-30, Math.min(30, dy));
      view.set(zoomAt(view.get(), spot(e), Math.exp(-amount * 0.01)));
      return;
    }
    const sideways = e.shiftKey && !dx; // shift + wheel, where the browser doesn't swap it itself
    const c = view.get();
    view.set({ ...c, x: c.x - (sideways ? dy : dx), y: c.y - (sideways ? 0 : dy) });
  };

  const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && !!e.target.closest('input, textarea, button, [contenteditable="true"], [role="alertdialog"]');
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && gesture.kind === 'tool') finish(false);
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
