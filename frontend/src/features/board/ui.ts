// What this person is doing on the board right now: tool in hand, selection, things mid-drag.
// None of it is saved. Lives outside React so the pointer code can read and write it directly.
import type { Doc, ShapeName } from './items';
import { PAPERS, STAMPS, START_INKS, type Ink, type Inked, type Tool } from './tools';
import type { Box } from './view';

export interface UiState {
  tool: Tool;
  inks: Record<Inked, Ink>;
  /** The paper colour for new notes, shapes and sections. */
  papers: { note: string; shape: string; section: string; table: string };
  shape: ShapeName;
  stamp: string;
  selected: ReadonlySet<string>;
  /** The item whose words are being typed. */
  editing: string | null;
  /** ...and which of its cells, for a table: row, column. */
  cell: readonly [number, number];
  /** Items mid-drag, as they'd be if let go now. */
  moved: ReadonlyMap<string, Doc>;
  /** Something being dragged out for the first time. */
  ghost: { kind: string; doc: Doc } | null;
  marquee: Box | null;
  /** Just put down by you: it lands with a little bounce. */
  fresh: string | null;
  /** Touched by the eraser. */
  fading: ReadonlySet<string>;
}

export const NONE: ReadonlySet<string> = new Set();
export const STILL: ReadonlyMap<string, Doc> = new Map();

export type Ui = ReturnType<typeof createUi>;

export function createUi() {
  let state: UiState = {
    tool: 'select',
    inks: START_INKS,
    papers: { note: PAPERS[4].hex, shape: PAPERS[7].hex, section: PAPERS[7].hex, table: PAPERS[6].hex },
    shape: 'square',
    stamp: STAMPS[0],
    selected: NONE,
    editing: null,
    cell: [0, 0],
    moved: STILL,
    ghost: null,
    marquee: null,
    fresh: null,
    fading: NONE,
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<UiState>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  return {
    get: () => state,
    set,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    /** Pick a tool up. Anything but the pointer lets go of the selection. */
    pick(tool: Tool) {
      (document.activeElement as HTMLElement | null)?.blur?.(); // finish typing first (iPhones don't do it by themselves)
      set(tool === 'select' ? { tool } : { tool, selected: NONE, editing: null });
    },
    select(ids: Iterable<string>) {
      set({ selected: new Set(ids) });
    },
  };
}
