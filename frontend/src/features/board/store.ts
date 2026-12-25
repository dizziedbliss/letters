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
}

const SAVE_AFTER_MS = 500; // strokes drawn quickly go out together
const RETRY_MS = [3000, 8000, 20000, 60000];
const BATCH = 50;

export type Board = ReturnType<typeof createBoard>;

export function createBoard(remote: Remote, outbox: Outbox) {
  let items = new Map<string, BoardItem>();
  let state: BoardState = { items: [], loaded: false, sync: 'busy' };
  const listeners = new Set<() => void>();

  const pending = new Map<string, Change>();
  let sending = new Map<string, Change>();
  let rev = 0;
  let running = false;
  let again = false;
  let wantLoad = false;
  let fails = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let open = false;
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
      const page = await remote.load(rev);
      // something we changed and haven't saved yet beats what the database has
      const news = page.changes.filter((c) => !pending.has(c.id));
      if (news.length) put(news);
      rev = page.rev;
      more = page.more;
      emit({ loaded: state.loaded || !more }, news.length > 0);
    }
  };

  const save = async () => {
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
    if (state.sync !== 'failed') emit({ sync: 'busy' });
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
    emit(state.sync === 'failed' ? {} : { sync: 'busy' }, true);
    keepUnsaved();
    if (running) again = true;
    else if (state.sync !== 'failed') {
      clearTimeout(timer);
      timer = setTimeout(() => sync(false), SAVE_AFTER_MS);
    }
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
    /** Save what's waiting now, and fetch what the other person changed. */
    refresh: () => sync(true),
    add(kind: string, doc: unknown): BoardItem {
      const item = { id: crypto.randomUUID(), kind, z: (state.items.at(-1)?.z ?? 0) + 1, doc };
      change([{ id: item.id, item }]);
      return item;
    },
    remove(ids: Iterable<string>) {
      change([...ids].filter((id) => items.has(id)).map((id) => ({ id, item: null })));
    },
  };
}
