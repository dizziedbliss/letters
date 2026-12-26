// The other person, live: their cursor, the stroke they're drawing, what they're dragging and have
// picked, and every change the moment it's made. Nothing here is saved; the store does that.
//
// Messages on the "board" channel, all with `who` (user id):
//   here / bye     someone's looking at the board (a heartbeat), or stopped
//   look           is anyone there? (the home page asks)
//   now            what I'm doing: only the parts that changed since the last one
//   changed        items as they are now, before they're saved
//   saved          the database has it all: fetch, in case a message went missing
import type { joinRoom, LiveRoom, LiveStatus } from '../../lib/live';
import type { Doc } from './items';
import type { Board, Change } from './store';
import type { Draft, Pen } from './stroke';
import type { Ui } from './ui';
import { visibleBox, type Box, type Point, type View } from './view';

export const ROOM = 'board';
export const HEARTBEAT_MS = 8000;
export const GONE_MS = 20_000; // no sign of them for this long = they left
const GAP_MS = 50; // between messages
const CATCH_UP_MS = 45; // how softly their cursor and drags follow the messages
const LIFTED_MS = 1200; // a finger's cursor stays this long after it's lifted
const TELL_AFTER_MS = 10_000; // drawing alone for this long buzzes the other phone
const TELL_AGAIN_MS = 60 * 60_000;
const MAX_CHARS = 100_000; // bigger changes just wait for `saved`
const MAX_MOVED_CHARS = 12_000;

export interface Friend {
  name: string;
  selected: ReadonlySet<string>;
  /** Things they're dragging, on their way to where the last message put them. */
  moved: ReadonlyMap<string, Doc>;
  /** Something they're dragging out for the first time. */
  ghost: { kind: string; doc: Doc } | null;
}
export interface LiveState {
  status: LiveStatus;
  friend: Friend | null;
}

interface Now {
  c?: [number, number] | null;
  /** The part of the board on their screen. */
  v?: [number, number, number, number];
  s?: string[];
  g?: Friend['ghost'];
  /** Items mid-drag: only what differs from the item itself. */
  m?: [string, Partial<Doc>][];
  d?: { id: number; from: number; pen: Pen; color: string; size: number; stylus: boolean; points: Draft['points'] } | null;
}

const NOBODY: ReadonlySet<string> = new Set();
const NOTHING: ReadonlyMap<string, Doc> = new Map();
const SLIDES = ['x', 'y', 'w', 'h', 'dx', 'dy'] as const;
const tenth = (n: number) => Math.round(n * 10) / 10;

/** `from` a bit closer to `to`: position and size slide, everything else is as in `to`. */
export function slide(from: Doc, to: Doc, k: number): Doc {
  const a = from as unknown as Record<string, number | undefined>;
  const next = { ...to } as unknown as Record<string, number | undefined>;
  let far = false;
  for (const key of SLIDES) {
    const [was, goal] = [a[key], next[key]];
    if (was === undefined || goal === undefined || Math.abs(goal - was) < 0.3) continue;
    next[key] = was + (goal - was) * k;
    far = true;
  }
  return far ? (next as unknown as Doc) : to;
}

/** The fields of `doc` that aren't as in `base`. */
export function patchOf(base: Doc, doc: Doc): Partial<Doc> {
  const b = base as unknown as Record<string, unknown>;
  return Object.fromEntries(Object.entries(doc).filter(([k, v]) => b[k] !== v)) as Partial<Doc>;
}

export type Live = ReturnType<typeof createLive>;

interface Deps {
  board: Board;
  view: View;
  ui: Ui;
  /** Tell the other person's phone someone is drawing. */
  announce(): Promise<void>;
  join: typeof joinRoom;
}

export function createLive({ board, view, ui, announce, join }: Deps) {
  let state: LiveState = { status: 'connecting', friend: null };
  const listeners = new Set<() => void>();
  const emit = (patch: Partial<LiveState>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const setFriend = (patch: Partial<Friend>) => state.friend && emit({ friend: { ...state.friend, ...patch } });

  let room: LiveRoom | null = null;
  let me = { id: '', name: '' };
  let away = false; // this page is in the background

  // ---- telling them ----

  let news: Now = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastSent = 0;
  let draft: Draft | null = null;
  let draftId = 0;
  let sentPoints = 0;
  let hand: { at: Point } | null = null; // on this screen
  let lifted: ReturnType<typeof setTimeout> | undefined;

  const send = (event: string, payload: object = {}) => {
    // before it's connected, supabase-js would post each message to its web address instead
    if (state.status === 'live') room?.send(event, { ...payload, who: me.id });
  };
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    const out = news;
    news = {};
    if (draft && draft.points.length > sentPoints) {
      const { pen, color, size, stylus, points } = draft;
      const fine = view.get().zoom > 2 ? 100 : 10;
      const round = (n: number) => Math.round(n * fine) / fine;
      out.d = { id: draftId, from: sentPoints, pen, color, size, stylus, points: points.slice(sentPoints).map((p) => [round(p[0]), round(p[1]), Math.round(p[2] * 100) / 100]) };
      sentPoints = points.length;
    }
    if (!Object.keys(out).length) return;
    lastSent = performance.now();
    send('now', out);
  };
  const tell = (part: Now) => {
    if (!state.friend) return; // nobody to tell; they get everything when they arrive
    Object.assign(news, part);
    timer ??= setTimeout(flush, Math.max(0, GAP_MS - (performance.now() - lastSent)));
  };

  const cursor = (): Now['c'] => {
    if (!hand) return null;
    const c = view.get();
    return [tenth((hand.at.x - c.x) / c.zoom), tenth((hand.at.y - c.y) / c.zoom)];
  };
  const seen = (): Now['v'] => {
    const b = visibleBox(view.get(), window.innerWidth, window.innerHeight);
    return [b.left, b.top, b.right, b.bottom].map(Math.round) as Now['v'];
  };
  const dragged = (): Now['m'] => {
    const all: [string, Partial<Doc>][] = [];
    let room = MAX_MOVED_CHARS;
    for (const [id, doc] of ui.get().moved) {
      const item = board.item(id);
      if (!item) continue;
      const patch = patchOf(item.doc as Doc, doc);
      room -= JSON.stringify(patch).length + 40;
      if (room < 0) break; // too much to stream: the rest moves when it's let go
      all.push([id, patch]);
    }
    return all;
  };
  const picked = () => [...ui.get().selected].slice(0, 60);
  const everything = () => {
    sentPoints = 0;
    const { ghost, moved } = ui.get();
    tell({ c: cursor(), v: seen(), s: picked(), g: ghost, ...(moved.size ? { m: dragged() } : {}) });
  };

  let was = ui.get();
  const onUi = () => {
    const is = ui.get();
    if (is.selected !== was.selected) tell({ s: picked() });
    if (is.ghost !== was.ghost) tell({ g: is.ghost });
    if (is.moved !== was.moved) tell({ m: dragged() });
    was = is;
  };
  const onView = () => tell(hand ? { v: seen(), c: cursor() } : { v: seen() });

  // Alone on the board: buzz the other phone once you've really started
  let telling: ReturnType<typeof setTimeout> | undefined;
  let toldAt = -Infinity;
  const buzz = () => {
    clearTimeout(telling);
    telling = undefined;
    if (state.friend) return;
    toldAt = Date.now();
    announce().catch(() => {
      toldAt = -Infinity; // no signal: the next change tries again
    });
  };
  const changed = (changes: Change[]) => {
    if (!state.friend && Date.now() - toldAt > TELL_AGAIN_MS) telling ??= setTimeout(buzz, TELL_AFTER_MS);
    if (state.friend && JSON.stringify(changes).length < MAX_CHARS) send('changed', { changes });
  };

  // ---- hearing them ----

  let lastSeen = 0;
  let at: Point | null = null; // their cursor as shown...
  let goal: Point | null = null; // ...and where it really is
  let theirs: { id: number; draft: Draft; shown: number } | null = null;
  let targets = new Map<string, Doc>();
  let theirView: Box | null = null;
  let frame = 0;
  let last = 0;
  const painters = new Set<() => void>();

  const step = (time: number) => {
    const k = 1 - Math.exp(-Math.min(64, time - last) / CATCH_UP_MS);
    last = time;
    let going = false;
    if (theirs) {
      const { draft: d } = theirs;
      const left = d.points.length - theirs.shown;
      if (left > 0) {
        theirs.shown += Math.max(1, Math.round(left * k));
        going ||= theirs.shown < d.points.length;
      }
      const tip = d.points[theirs.shown - 1]; // the cursor holds the pen
      if (tip) at = { x: tip[0], y: tip[1] };
    } else if (goal) {
      const gap = at ? Math.hypot(goal.x - at.x, goal.y - at.y) * view.get().zoom : 0;
      at = at && gap > 0.5 ? { x: at.x + (goal.x - at.x) * k, y: at.y + (goal.y - at.y) * k } : goal;
      going ||= at !== goal;
    }
    if (targets.size && state.friend) {
      const moved = new Map<string, Doc>();
      for (const [id, to] of targets) {
        const next = slide(state.friend.moved.get(id) ?? (board.item(id)?.doc as Doc | undefined) ?? to, to, k);
        moved.set(id, next);
        going ||= next !== to;
        if (next === to && board.item(id)?.doc === to) {
          targets.delete(id); // let go, and home
          moved.delete(id);
        }
      }
      setFriend({ moved: moved.size ? moved : NOTHING });
    }
    painters.forEach((fn) => fn());
    frame = going ? requestAnimationFrame(step) : 0;
  };
  const wake = () => {
    if (frame) return;
    last = performance.now() - 16;
    frame = requestAnimationFrame(step);
  };

  const forget = () => {
    at = goal = theirs = theirView = null;
    targets = new Map();
    if (state.friend) emit({ friend: null });
    wake(); // wipe what they were drawing
  };
  const heardFrom = (name?: unknown) => {
    lastSeen = Date.now();
    if (state.friend) {
      if (name && name !== state.friend.name) setFriend({ name: String(name) });
      return;
    }
    emit({ friend: { name: String(name || 'them'), selected: NOBODY, moved: NOTHING, ghost: null } });
    clearTimeout(telling);
    telling = undefined;
    everything();
  };
  /** Theirs let go of: head for where the item really is. */
  const release = (ids: Iterable<string>) => {
    for (const id of ids) {
      const doc = board.item(id)?.doc as Doc | undefined;
      if (doc) targets.set(id, doc);
      else targets.delete(id);
    }
    if (state.friend && [...state.friend.moved.keys()].some((id) => !targets.has(id))) {
      setFriend({ moved: new Map([...state.friend.moved].filter(([id]) => targets.has(id))) });
    }
  };
  const onNow = (p: Now) => {
    if (p.c !== undefined) goal = p.c && { x: p.c[0], y: p.c[1] };
    if (p.v) theirView = { left: p.v[0], top: p.v[1], right: p.v[2], bottom: p.v[3] };
    if (p.d) {
      const { id, from, points, ...pen } = p.d;
      if (theirs?.id !== id) theirs = { id, draft: { ...pen, points: [] }, shown: 0 };
      theirs.draft.points.splice(from, Infinity, ...points);
      theirs.shown = Math.min(theirs.shown, theirs.draft.points.length);
    } else if (p.d === null) theirs = null;
    if (p.m) {
      const held = new Set(p.m.map(([id]) => id));
      release([...targets.keys()].filter((id) => !held.has(id)));
      for (const [id, patch] of p.m) {
        const item = board.item(id);
        if (item) targets.set(id, { ...(item.doc as Doc), ...patch } as Doc);
      }
    }
    if (p.s || p.g !== undefined) setFriend({ ...(p.s ? { selected: new Set(p.s) } : {}), ...(p.g !== undefined ? { ghost: p.g } : {}) });
    wake();
  };

  const here = (greet = false) => send('here', { name: me.name, greet });
  /** Only what the other person sends, not what you do on your own second device. */
  const other = (fn: (p: Record<string, unknown>) => void) => (p: Record<string, unknown>) => {
    if (p.who !== me.id) fn(p);
  };
  const handlers = {
    here: other((p) => {
      heardFrom(p.name);
      if (!p.greet) return;
      if (!away) here(); // they just arrived: say hi back
      everything();
    }),
    bye: other(forget),
    look: other(() => {
      if (!away) here();
    }),
    now: other((p) => {
      heardFrom();
      onNow(p as Now);
    }),
    changed: (p: Record<string, unknown>) => {
      const changes = p.changes as Change[];
      board.hear(changes);
      release(changes.map((c) => c.id).filter((id) => targets.has(id)));
      wake();
    },
    saved: () => {
      board.refresh();
    },
  };

  const beat = () => {
    if (!away) here();
    if (state.friend && Date.now() - lastSeen > GONE_MS) forget();
  };
  const onVisible = () => {
    away = document.visibilityState === 'hidden';
    if (away) send('bye');
    else here(true);
  };
  const onLeave = () => send('bye');

  return {
    get: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    start(who: { id: string; name: string }) {
      me = who;
      away = document.visibilityState === 'hidden';
      room = join(ROOM, handlers, (status) => {
        emit({ status });
        if (status !== 'live') return forget();
        board.refresh(); // whatever happened while this was off
        if (!away) here(true);
      });
      board.listen({ changed, saved: () => send('saved') });
      const beats = setInterval(beat, HEARTBEAT_MS);
      const offs = [ui.subscribe(onUi), view.subscribe(onView)];
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('pagehide', onLeave);
      return () => {
        if (telling) buzz(); // left something and went: still worth a buzz
        onLeave();
        board.listen({});
        clearInterval(beats);
        clearTimeout(timer);
        timer = undefined;
        clearTimeout(lifted);
        offs.forEach((off) => off());
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('pagehide', onLeave);
        room?.leave();
        room = null;
        forget();
        cancelAnimationFrame(frame);
        frame = 0;
      };
    },

    /** Your pointer is here on the screen; null = it left. */
    point(p: Point | null) {
      clearTimeout(lifted);
      hand = p && { at: p };
      tell({ c: cursor() });
    },
    /** A finger was lifted: its cursor lingers a moment, or a quick tap would never be seen. */
    lift() {
      clearTimeout(lifted);
      lifted = setTimeout(() => {
        hand = null;
        tell({ c: null });
      }, LIFTED_MS);
    },
    /** The stroke you're drawing; null = finished. */
    draw(d: Draft | null) {
      if (d && d !== draft) {
        draftId++;
        sentPoints = 0;
      }
      draft = d;
      if (d) return tell({});
      if (!state.friend) return;
      news.d = null;
      flush(); // at once: the finished stroke is already on its way
    },

    /** Called on every frame in which their cursor or stroke moved. */
    onPaint(fn: () => void) {
      painters.add(fn);
      return () => {
        painters.delete(fn);
      };
    },
    /** Where their cursor is, and what's visible of the stroke they're drawing. */
    pen: () => ({ at, resting: !goal && !theirs, draft: theirs && theirs.shown > 0 ? { ...theirs.draft, points: theirs.draft.points.slice(0, theirs.shown) } : null }),
    /** What's on their screen. */
    theirView: () => theirView,
  };
}
