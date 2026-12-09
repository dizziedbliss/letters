import { useCallback } from 'react';
import { realmApi, tablesApi } from '../../../utils/api';
import { useSharedTable, type TableGame, type TableRow } from '../useSharedTable';
import { fromDoc, newDoc, reduce, replay, toDoc, type Action, type PawDoc, type PawState, type Rules } from './game';

const LOCAL_KEY = 'pawdo-local';

const PAWDO: TableGame<PawState, PawDoc, Action, TableRow<PawDoc>> = {
  topic: 'pawdo',
  current: () => tablesApi.current<PawDoc>('pawdo'),
  start: (players, doc, replace) => tablesApi.start('pawdo', players, doc, replace),
  move: tablesApi.move,
  players: realmApi.players, // the two of you, Max first
  fromDoc,
  toDoc,
  replay,
  reduce,
  held: (s) => s.phase === 'rolling' || s.phase === 'moving',
  beat: (a) => a.type === 'diceSettled' || a.type === 'arrived',
  waitingFor: (s) => s.doc.turn,
  local: {
    read: () => {
      try {
        return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null');
      } catch {
        return null;
      }
    },
    write: (doc) => localStorage.setItem(LOCAL_KEY, JSON.stringify(doc)),
    clear: () => localStorage.removeItem(LOCAL_KEY),
  },
};

export function usePawGame(myName: string | null, onReact: (sticker: string, seat: number) => void) {
  const table = useSharedTable(PAWDO, myName, onReact);
  const { begin: beginTable } = table;
  const begin = useCallback((rules: Rules) => beginTable((names) => fromDoc(newDoc(names, rules))), [beginTable]);
  return { ...table, begin };
}
