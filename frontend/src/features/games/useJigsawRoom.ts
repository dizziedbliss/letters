import { usePresenceRoom } from './usePresenceRoom';

/** What travels on the "jigsaw" channel. Positions are in cells, so any screen size agrees. */
export type JigsawEvent =
  | { type: 'grab'; piece: number }
  | { type: 'move'; piece: number; x: number; y: number }
  | { type: 'drop'; piece: number; x: number; y: number; placed: boolean }
  /** Where their finger or mouse is on the table. */
  | { type: 'cursor'; x: number; y: number }
  /** Someone started a new puzzle: fetch it. */
  | { type: 'fresh' };

const EVENTS = ['grab', 'move', 'drop', 'cursor', 'fresh'] as const;

/**
 * One room is shared by the Games page and the board, because a second join of the same channel
 * would fight the first. `partner` is who else is on the Games page right now.
 */
export const useJigsawRoom = (active: boolean, myName: string | null) =>
  usePresenceRoom<JigsawEvent>('jigsaw', EVENTS, active, myName);
