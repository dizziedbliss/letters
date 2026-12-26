// How one page turns into the next, played on the browser's own pictures of both pages (the View
// Transitions API), so it stays smooth however heavy the pages are.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const GROW_MS = 460;
const SHRINK_MS = 400;
const SLIDE_MS = 320;
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'; // quick off the mark, long soft landing
const CORNER = 20;

/** The whole page, shrunk and cropped to sit exactly where the door is. */
export function atDoor(door: Rect, vw: number, vh: number): Keyframe {
  const s = Math.max(door.w / vw, door.h / vh);
  return {
    transform: `translate(${door.x}px, ${door.y}px) scale(${s})`,
    clipPath: `inset(0 ${vw - door.w / s}px ${vh - door.h / s}px 0 round ${CORNER / s}px)`,
  };
}
const fullPage: Keyframe = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0 0px 0px 0 round 0px)' };

let playing: Animation[] = [];
const play = (which: 'old' | 'new', frames: Keyframe[], duration: number, easing = EASE) => {
  playing.push(document.documentElement.animate(frames, { duration, easing, fill: 'both', pseudoElement: `::view-transition-${which}(root)` }));
};

/** Once a transition is over: let go of its animations, or their last frame would hold on to the next one. */
export function settle() {
  playing.forEach((a) => a.cancel());
  playing = [];
}

const origin = (r: Rect) => `${r.x + r.w / 2}px ${r.y + r.h / 2}px`;

export function grow(door: Rect) {
  const start = atDoor(door, window.innerWidth, window.innerHeight);
  play('new', [{ ...start, opacity: 0 }, { opacity: 1, offset: 0.3 }, { ...fullPage, opacity: 1 }], GROW_MS);
  play('old', [{ transform: 'scale(1)', transformOrigin: origin(door) }, { transform: 'scale(1.06)', transformOrigin: origin(door) }], GROW_MS);
}

export function shrink(door: Rect) {
  const end = atDoor(door, window.innerWidth, window.innerHeight);
  play('old', [{ ...fullPage, opacity: 1 }, { opacity: 1, offset: 0.6 }, { ...end, opacity: 0 }], SHRINK_MS);
  play('new', [{ transform: 'scale(1.06)', transformOrigin: origin(door) }, { transform: 'scale(1)', transformOrigin: origin(door) }], SHRINK_MS);
}

export function slide(way: 1 | -1) {
  play('old', [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${way * -48}px)` }], SLIDE_MS * 0.5, 'ease-in');
  play('new', [{ opacity: 0, transform: `translateX(${way * 48}px)` }, { opacity: 0, offset: 0.2 }, { opacity: 1, transform: 'none' }], SLIDE_MS);
}

export function rise() {
  play('old', [{ opacity: 1 }, { opacity: 0 }], SLIDE_MS * 0.5, 'ease-in');
  play('new', [{ opacity: 0, transform: 'translateY(18px) scale(0.985)' }, { opacity: 1, transform: 'none' }], SLIDE_MS);
}
