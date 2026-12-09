import { useCallback, useState } from 'react';
import { realmApi, type RealmChatDto, type RealmTableDto } from '../../../utils/api';
import { useSharedTable, type TableGame, type TableMode } from '../useSharedTable';
import type { HouseRules } from './engine/types/game.interfaces';
import { fromDoc, newDoc, reduce, replay, toDoc, type Action, type LogEntry, type RealmDoc, type RealmState } from './game';

const LOCAL_KEY = 'realm-local';

export type RealmMode = TableMode;

const chatEntry = (c: RealmChatDto): LogEntry => ({ id: `chat-${c.id}`, at: c.at, kind: 'chat', who: c.seat, text: c.text });

const readLocal = (): { doc: RealmDoc; chat: LogEntry[] } | null => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null');
  } catch {
    return null;
  }
};
const writeLocal = (doc: RealmDoc, chat: LogEntry[]) => localStorage.setItem(LOCAL_KEY, JSON.stringify({ doc, chat }));

const REALM: TableGame<RealmState, RealmDoc, Action, RealmTableDto<RealmDoc>> = {
  topic: 'realm',
  current: () => realmApi.current<RealmDoc>(),
  start: realmApi.start,
  move: realmApi.move,
  players: realmApi.players,
  fromDoc,
  toDoc,
  replay,
  reduce,
  held: (s) => !!s.held,
  beat: (a) => a.type === 'diceSettled' || a.type === 'arrived',
  waitingFor: (s) => s.actor,
  local: {
    read: () => readLocal()?.doc ?? null,
    write: (doc) => writeLocal(doc, readLocal()?.chat ?? []),
    clear: () => localStorage.removeItem(LOCAL_KEY),
  },
};

/** Gold & Glory's table: the shared board game, plus its chat. */
export function useRealmGame(myName: string | null, onReact: (sticker: string, seat: number) => void) {
  const [chat, setChat] = useState<LogEntry[]>(() => readLocal()?.chat ?? []);
  const table = useSharedTable(REALM, myName, onReact, (row) => setChat(row?.chat.map(chatEntry) ?? []));
  const { begin: beginTable, nudge, tableId, peek, setNotice } = table;

  /** Start a new tale (replacing the one on the table). */
  const begin = useCallback(
    (rules: HouseRules) => beginTable((names) => reduce(fromDoc(newDoc(names, rules)), { type: 'start', now: Date.now() })),
    [beginTable],
  );

  const say = useCallback(
    async (text: string) => {
      const id = tableId();
      if (!id) {
        const now = peek();
        const line: LogEntry = { id: crypto.randomUUID(), at: Date.now(), kind: 'chat', who: now?.actor ?? 0, text };
        setChat((c) => {
          const next = [...c, line].slice(-80);
          if (now) writeLocal(toDoc(now), next);
          return next;
        });
        return;
      }
      try {
        await realmApi.say(id, text);
        nudge();
      } catch {
        setNotice('No signal. That message didn’t send.');
      }
    },
    [nudge, peek, setNotice, tableId],
  );

  return { ...table, chat, begin, say };
}
