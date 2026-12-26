// Everything on the board, and keeping it saved.
//
// Each item is its own row, and the last write to an item wins, so the two of you can work at once.
// A change shows straight away, waits in `pending`, and goes out in batches. Whatever isn't saved
// yet is also kept on this device (the outbox), so a dead signal or a closed tab loses nothing.

/** `doc` depends on `kind`. A kind this version doesn't know is kept but not shown. */
export interface BoardItem {
  id: string;
  kind: string;
  /** Stacking order: higher is on top. */
  z: number;
  doc: unknown;
}

/** One change: the item as it should be now, or `item: null` = it was removed. */
export interface Change {
  id: string;
  item: BoardItem | null;
}

export interface BoardPage {
  changes: Change[];
  /** Pass this to the next load to get only what changed after it. */
  rev: number;
  more: boolean;
}

export interface Remote {
  /** `since` -1 = the whole board as it stands, without what's been removed. */
  load(since: number): Promise<BoardPage>;
  save(changes: Change[]): Promise<void>;
}

export interface Outbox {
  read(): Promise<Change[]>;
  write(changes: Change[]): void;
}

export interface BoardState {
  /** Bottom to top. */
  items: BoardItem[];
  /** False until the saved board has arrived once. */
  loaded: boolean;
  sync: 'busy' | 'saved' | 'failed';
  canUndo: boolean;
  canRedo: boolean;
}

/** One thing you did: the items it touched, as they were and as they became. */
interface Step {
  before: Change[];
  after: Change[];
}
const MAX_STEPS = 200;

const SAVE_AFTER_MS = 500; // strokes drawn quickly go out together
const RETRY_MS = [3000, 8000, 20000, 60000];
const BATCH = 50;

/** Who wants to know about what's changed here (live.ts passes it on to the other person). */
export interface Ears {
  changed?(changes: Change[]): void;
  /** Everything so far is in the database. */
  saved?(): void;
}

export type Board = ReturnType<typeof createBoard>;

export function createBoard(remote: Remote, outbox: Outbox) {
  let items = new Map<string, BoardItem>();
  let state: BoardState = { items: [], loaded: false, sync: 'busy', canUndo: false, canRedo: false };
  const listeners = new Set<() => void>();

  const pending = new Map<string, Change>();
  let sending = new Map<string, Change>();
  let rev = -1; // nothing loaded yet
  let running = false;
  let again = false;
  let wantLoad = false;
  let fails = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let open = false;
  let heard = new Set<string>(); // told live since the current load was asked for
  let ears: Ears = {};
  let outboxRead = false;

  const emit = (patch: Partial<BoardState>, itemsChanged = false) => {
    state = { ...state, ...patch };
    if (itemsChanged) state.items = [...items.values()].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
    listeners.forEach((fn) => fn());
  };

  const keepUnsaved = () => {
    if (outboxRead) outbox.write([...new Map([...sending, ...pending]).values()]);
  };

  const put = (changes: Change[]) => {
    items = new Map(items);
    for (const c of changes) {
      if (c.item) items.set(c.id, c.item);
      else items.delete(c.id);
    }
  };

  const load = async () => {
    for (let more = true; more; ) {
      heard = new Set();
      const page = await remote.load(rev);
      // something we changed and haven't saved yet beats what the database has, and so does
      // something they told us while this was on its way (their save of it comes after)
      const news = page.changes.filter((c) => !pending.has(c.id) && !heard.has(c.id));
      if (news.length) put(news);
      rev = page.rev;
      more = page.more;
      emit({ loaded: state.loaded || !more }, news.length > 0);
    }
  };

  const save = async () => {
    const any = pending.size > 0;
    while (pending.size) {
      sending = new Map([...pending].slice(0, BATCH));
      sending.forEach((_, id) => pending.delete(id));
      try {
        await remote.save([...sending.values()]);
      } catch (err) {
        // back in the queue, unless it changed again meanwhile
        sending.forEach((c, id) => {
          if (!pending.has(id)) pending.set(id, c);
        });
        sending = new Map();
        throw err;
      }
      sending = new Map();
      keepUnsaved();
    }
    if (any) ears.saved?.();
  };

  /** One at a time: a load that overlapped a save could bring back what was just changed. */
  const sync = async (andLoad: boolean) => {
    wantLoad ||= andLoad;
    clearTimeout(timer);
    if (running) {
      again = true;
      return;
    }
    running = true;
    if (state.sync !== 'failed' && (pending.size || !state.loaded)) emit({ sync: 'busy' }); // just looking for news stays quiet
    try {
      do {
        again = false;
        if (wantLoad) {
          wantLoad = false;
          await load();
        }
        await save();
      } while (again || pending.size);
      fails = 0;
      emit({ sync: 'saved' });
    } catch {
      emit({ sync: 'failed' });
      if (open) timer = setTimeout(() => sync(true), RETRY_MS[Math.min(fails++, RETRY_MS.length - 1)]);
    } finally {
      running = false;
    }
  };

  const change = (changes: Change[]) => {
    if (!changes.length) return;
    put(changes);
    changes.forEach((c) => pending.set(c.id, c));
    ears.changed?.(changes);
    emit(state.sync === 'failed' ? {} : { sync: 'busy' }, true);
    keepUnsaved();
    if (running) again = true;
    else if (state.sync !== 'failed') {
      clearTimeout(timer);
      timer = setTimeout(() => sync(false), SAVE_AFTER_MS);
    }
  };

  // Undo covers only what you did on this visit, never the other person's work
  let done: Step[] = [];
  let undone: Step[] = [];
  const now = (id: string): Change => ({ id, item: items.get(id) ?? null });
  const remember = (step: Step) => {
    done = [...done, step].slice(-MAX_STEPS);
    undone = [];
    emit({ canUndo: true, canRedo: false });
  };
  const commit = (changes: Change[]) => {
    if (!changes.length) return;
    const before = changes.map((c) => now(c.id));
    change(changes);
    remember({ before, after: changes });
  };
  /** Go to one side of a step. An edit to something they removed meanwhile stays removed. */
  const replay = (to: Change[], from: Change[]) => {
    change(to.filter((c, i) => !(c.item && from[i].item && !items.has(c.id))));
    emit({ canUndo: done.length > 0, canRedo: undone.length > 0 });
  };

  return {
    get: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    /** Load the board, and pick up anything a previous visit couldn't save. */
    async start() {
      open = true;
      const left = await outbox.read().catch(() => []);
      outboxRead = true;
      const unsaved = left.filter((c) => !pending.has(c.id));
      unsaved.forEach((c) => pending.set(c.id, c));
      if (unsaved.length) {
        put(unsaved);
        emit({}, true);
      }
      keepUnsaved();
      await sync(true);
    },
    /** Leaving: one last save, and no more retries (the outbox has the rest). */
    stop() {
      open = false;
      clearTimeout(timer);
      if (pending.size) sync(false);
    },
    /** The other person did this just now. Theirs to save; ours wins while it's unsaved. */
    hear(changes: Change[]) {
      const news = changes.filter((c) => !pending.has(c.id) && !sending.has(c.id));
      if (!news.length) return;
      news.forEach((c) => heard.add(c.id));
      put(news);
      emit({}, true);
    },
    listen(to: Ears) {
      ears = to;
    },
    /** Save what's waiting now, and fetch what the other person changed. */
    refresh: () => sync(true),
    item: (id: string) => items.get(id),
    /** Add one on top of everything, or underneath it all. */
    add(kind: string, doc: unknown, where: 'top' | 'bottom' = 'top'): BoardItem {
      const z = where === 'top' ? (state.items.at(-1)?.z ?? 0) + 1 : (state.items[0]?.z ?? 0) - 1;
      const item = { id: crypto.randomUUID(), kind, z, doc };
      commit([{ id: item.id, item }]);
      return item;
    },
    remove(ids: Iterable<string>) {
      commit([...ids].filter((id) => items.has(id)).map((id) => ({ id, item: null })));
    },
    /** Change several at once, as one step to undo. */
    commit,
    /** Change without a step, e.g. each letter while typing. Follow with `record` once done. */
    nudge: change,
    /** One undo step for everything since `before`. Nothing changed = no step. */
    record(before: Change[]) {
      const after = before.map((c) => now(c.id));
      if (after.some((c, i) => c.item !== before[i].item)) remember({ before, after });
    },
    undo() {
      const step = done.at(-1);
      if (!step) return;
      done = done.slice(0, -1);
      undone = [...undone, step];
      replay(step.before, step.after);
    },
    redo() {
      const step = undone.at(-1);
      if (!step) return;
      undone = undone.slice(0, -1);
      done = [...done, step];
      replay(step.after, step.before);
    },
  };
}
