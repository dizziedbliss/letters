// A pretend Supabase that lives in the browser, for `npm run demo`.
// supabase-js gets this as its `fetch`, so the app runs unchanged against fake data.
// It speaks just enough of PostgREST / GoTrue / Storage for this app, and mirrors
// the real lock rules from migration 0005. State persists in localStorage.

import { USERS, seed, type Tables } from './seed';

type Row = Record<string, unknown>;

const STORE_KEY = 'letters-demo-db-v2'; // bump when the fake schema changes

// ?reset-demo in the URL wipes the fake database back to the seed
if (new URLSearchParams(location.search).has('reset-demo')) localStorage.removeItem(STORE_KEY);

const db: Tables = (() => {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved) return JSON.parse(saved) as Tables;
  } catch {
    // fall through to a fresh seed
  }
  return seed();
})();

const persist = () => {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch {
    // quota exceeded etc: the demo just won't remember
  }
};

const PK: Record<string, string[]> = {
  profiles: ['id'],
  letters: ['id'],
  letter_bodies: ['letter_id'],
  letter_groups: ['id'],
  letter_opens: ['reader_id', 'letter_id'],
  intros: ['for_user'],
  intro_pages: ['for_user'],
  intro_drafts: ['for_user'],
};

// ---- tiny JWT so supabase-js treats the session as real -----------------------

const b64url = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

function sessionFor(user: (typeof USERS)[number]) {
  const exp = Math.floor(Date.now() / 1000) + 7 * 86400;
  const access_token = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated', email: user.email })}.demo`;
  return {
    access_token,
    refresh_token: `demo-refresh-${user.id}`,
    token_type: 'bearer',
    expires_in: 7 * 86400,
    expires_at: exp,
    user: { id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, app_metadata: {}, user_metadata: {}, created_at: new Date(0).toISOString() },
  };
}

function currentUser(req: Request): string | null {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return USERS.some((u) => u.id === payload.sub) ? payload.sub : null;
  } catch {
    return null;
  }
}

// ---- responses -----------------------------------------------------------------

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === undefined || status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const pgError = (status: number, message: string, code = 'P0001', hint: string | null = null) =>
  json({ code, message, hint, details: null }, status);

// ---- the lock rules (mirror of letter_lock / letter_group_usage in SQL) -------

function periodStart(period: string, now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  if (period === 'month') d.setDate(1);
  return d;
}

function nextReset(period: string): Date {
  const s = periodStart(period);
  if (period === 'day') s.setDate(s.getDate() + 1);
  if (period === 'week') s.setDate(s.getDate() + 7);
  if (period === 'month') s.setMonth(s.getMonth() + 1);
  return s;
}

function usage(groupId: unknown, reader: string) {
  const g = db.letter_groups.find((x) => x.id === groupId);
  if (!g) return null;
  const since = periodStart(g.period as string).getTime();
  const used = db.letter_opens.filter((o) => {
    if (o.reader_id !== reader || Date.parse(o.opened_at as string) < since) return false;
    return db.letters.find((l) => l.id === o.letter_id)?.group_id === g.id;
  }).length;
  return { quota: g.quota as number | null, period: g.period as string, used, next: nextReset(g.period as string).toISOString() };
}

const opened = (letterId: unknown, reader: string) =>
  db.letter_opens.find((o) => o.letter_id === letterId && o.reader_id === reader);

function lockOf(l: Row, reader: string): { locked: boolean; reason: string | null; unlockAt: string | null } {
  if (opened(l.id, reader)) return { locked: false, reason: null, unlockAt: null };
  const rule = l.rule as Row | null;
  if (rule?.kind === 'date' && Date.now() < Date.parse(rule.at as string)) return { locked: true, reason: 'date', unlockAt: rule.at as string };
  if (rule?.kind === 'after' && !opened(rule.letter_id, reader)) return { locked: true, reason: 'after', unlockAt: null };
  if (rule?.kind === 'manual' && !l.unlocked_by_writer) return { locked: true, reason: 'manual', unlockAt: null };
  const u = usage(l.group_id, reader);
  if (u && u.quota != null && u.used >= u.quota) return { locked: true, reason: 'quota', unlockAt: u.next };
  return { locked: false, reason: null, unlockAt: null };
}

function rpc(name: string, args: Row, me: string | null): Response {
  if (!me) return pgError(401, 'not signed in', '28000');

  if (name === 'letter_index') {
    const rows = db.letters
      .filter((l) => l.author_id !== me && l.published_at)
      .sort((a, b) => Date.parse(b.published_at as string) - Date.parse(a.published_at as string))
      .map((l) => {
        const o = opened(l.id, me);
        const lk = lockOf(l, me);
        const u = usage(l.group_id, me);
        const rule = l.rule as Row | null;
        const after = lk.reason === 'after' ? db.letters.find((a) => a.id === rule?.letter_id && a.published_at) : null;
        return {
          id: l.id,
          title: l.sealed && !o ? null : l.title,
          sealed: l.sealed,
          section: l.section,
          group_name: db.letter_groups.find((g) => g.id === l.group_id)?.name ?? null,
          group_quota: u?.quota ?? null,
          group_period: u?.period ?? null,
          group_used: u?.used ?? null,
          created_at: l.published_at,
          opened_at: o?.opened_at ?? null,
          locked: lk.locked,
          lock_reason: lk.reason,
          unlock_at: lk.unlockAt,
          after_title: after ? (after.sealed ? null : after.title) : null,
        };
      });
    return json(rows);
  }

  if (name === 'open_letter') {
    const l = db.letters.find((x) => x.id === args.p_id && x.author_id !== me && x.published_at);
    if (!l) return pgError(400, 'letter not found', 'P0002');
    const lk = lockOf(l, me);
    if (lk.locked) return pgError(400, `locked: ${lk.reason}`, 'P0001', lk.unlockAt ?? '');
    let o = opened(l.id, me);
    if (!o) {
      o = { reader_id: me, letter_id: l.id, opened_at: new Date().toISOString() };
      db.letter_opens.push(o);
      persist();
    }
    const body = db.letter_bodies.find((b) => b.letter_id === l.id);
    return json([{ id: l.id, title: l.title, greeting: l.greeting, doc: body?.doc ?? [], banner: body?.banner ?? null, look: body?.look ?? null, opened_at: o.opened_at, edited_at: l.edited_at ?? null }]);
  }

  if (name === 'unlock_letter') {
    const l = db.letters.find((x) => x.id === args.p_id && x.author_id === me);
    if (l) {
      l.unlocked_by_writer = true;
      persist();
    }
    return json(null, 204);
  }

  // ---- threads (0012) ----
  if (['get_thread', 'add_reply', 'toggle_reaction', 'mark_thread_seen', 'delete_reply', 'thread_activity'].includes(name)) {
    db.letter_replies ??= [];
    db.letter_reactions ??= [];
    db.letter_thread_seen ??= [];
    const canThread = (id: unknown) => {
      const l = db.letters.find((x) => x.id === id && x.published_at);
      return !!l && (l.author_id === me || !!opened(l.id, me));
    };
    const seenAt = (id: unknown) => (db.letter_thread_seen.find((x) => x.user_id === me && x.letter_id === id)?.seen_at as string) ?? '';
    const markSeen = (id: unknown) => {
      db.letter_thread_seen = db.letter_thread_seen.filter((x) => !(x.user_id === me && x.letter_id === id));
      db.letter_thread_seen.push({ user_id: me, letter_id: id, seen_at: new Date().toISOString() });
    };
    if (name === 'thread_activity') {
      const rows = db.letters
        .filter((l) => canThread(l.id))
        .map((l) => ({
          letter_id: l.id,
          unread: [...db.letter_replies.filter((r) => r.letter_id === l.id && r.author_id !== me), ...db.letter_reactions.filter((x) => x.letter_id === l.id && x.user_id !== me)].filter(
            (x) => (x.created_at as string) > seenAt(l.id)
          ).length,
        }));
      return json(rows);
    }
    if (name === 'delete_reply') {
      db.letter_replies = db.letter_replies.filter((r) => !(r.id === args.p_id && r.author_id === me));
      db.letter_reactions = db.letter_reactions.filter((x) => x.reply_id !== args.p_id || db.letter_replies.some((r) => r.id === args.p_id));
      persist();
      return json(null, 204);
    }
    if (!canThread(args.p_letter)) return pgError(403, 'not your thread', '42501');
    if (name === 'get_thread') {
      return json({
        replies: db.letter_replies.filter((r) => r.letter_id === args.p_letter),
        reactions: db.letter_reactions.filter((x) => x.letter_id === args.p_letter),
      });
    }
    if (name === 'mark_thread_seen') {
      markSeen(args.p_letter);
      persist();
      return json(null, 204);
    }
    if (name === 'add_reply') {
      const body = args.p_kind === 'text' ? String(args.p_body ?? '').trim() : null;
      if (args.p_kind === 'text' ? !body : !args.p_media) return pgError(400, 'empty reply', '23514');
      const r = { id: Date.now(), letter_id: args.p_letter, author_id: me, kind: args.p_kind, body, media: args.p_kind === 'text' ? null : args.p_media, created_at: new Date().toISOString() };
      db.letter_replies.push(r);
      markSeen(args.p_letter);
      persist();
      return json(r);
    }
    // toggle_reaction
    const same = (x: Row) => x.letter_id === args.p_letter && (x.reply_id ?? null) === (args.p_reply ?? null) && x.user_id === me && x.emoji === args.p_emoji;
    const had = db.letter_reactions.some(same);
    db.letter_reactions = had
      ? db.letter_reactions.filter((x) => !same(x))
      : [...db.letter_reactions, { letter_id: args.p_letter, reply_id: args.p_reply ?? null, user_id: me, emoji: args.p_emoji, created_at: new Date().toISOString() }];
    persist();
    return json(!had);
  }

  // The gate's drawing lives in its own key, read fresh each time, so two demo tabs share it
  if (name === 'get_gate') return json(readGate().map(([k, color]) => ({ x: +k.split(',')[0], y: +k.split(',')[1], color })));
  if (name === 'paint_cells') {
    const gate = new Map(readGate());
    for (const c of args.p_cells as { x: number; y: number; c: number }[]) {
      if (c.c) gate.set(`${c.x},${c.y}`, c.c);
      else gate.delete(`${c.x},${c.y}`);
    }
    writeGate([...gate]);
    return json(null, 204);
  }
  // The jigsaw lives in its own key, read fresh each time, so two demo tabs share it
  if (name === 'get_jigsaw') {
    const g = readJigsaw();
    if (!g) return json(null);
    const end = g.finishedAt ?? Date.now();
    return json({
      id: g.id, cols: g.cols, rows: g.rows, cut: g.cut, image: g.image, pieces: g.pieces,
      elapsed_ms: end - g.startedAt,
      duration_ms: g.finishedAt ? g.finishedAt - g.startedAt : null,
    });
  }
  // one demo account, so every piece counts as yours
  if (name === 'get_jigsaw_stats') {
    const n = readJigsaw()?.pieces.filter((p) => p.placed).length ?? 0;
    return json({
      people: n ? [{ mine: true, name: 'You', here: n, total: n, days: 1 }] : [],
      run: n ? { mine: true, count: n } : null,
    });
  }
  if (name === 'start_jigsaw') {
    const id = crypto.randomUUID();
    writeJigsaw({
      id, cols: args.p_cols, rows: args.p_rows, cut: args.p_cut, image: args.p_image, pieces: args.p_pieces,
      startedAt: Date.now(), finishedAt: null,
    } as DemoJigsaw);
    return json(id);
  }
  if (name === 'move_piece') {
    const g = readJigsaw();
    const i = args.p_piece as number;
    if (!g || g.id !== args.p_game || g.finishedAt || !g.pieces[i]) return json(null, 204);
    const pc = g.pieces[i];
    if (args.p_placed) {
      if (Math.abs((args.p_x as number) - pc.col) > 0.5 || Math.abs((args.p_y as number) - pc.row) > 0.5) {
        return pgError(400, 'that piece does not go there', 'P0001');
      }
      Object.assign(pc, { x: pc.col, y: pc.row, placed: true });
    } else {
      Object.assign(pc, { x: args.p_x, y: args.p_y, placed: false });
    }
    if (g.pieces.every((q) => q.placed)) g.finishedAt = Date.now();
    writeJigsaw(g);
    return json(null, 204);
  }
  // Gold & Glory: also its own key, so two demo tabs (max and saumi) share one table
  if (name === 'get_realm') {
    const g = readRealm();
    if (!g || !me) return json(null);
    return json({ id: g.id, version: g.version, seat: g.players.indexOf(me), doc: g.doc, chat: g.chat });
  }
  if (name === 'start_realm') {
    const g = readRealm();
    if (g && g.id !== args.p_replace) return json(g.id);
    const id = crypto.randomUUID();
    writeRealm({ id, version: 1, players: args.p_players as string[], doc: args.p_doc, chat: [] });
    return json(id);
  }
  if (name === 'move_realm') {
    const g = readRealm();
    if (!g || g.id !== args.p_game || g.version !== args.p_version) return json(null);
    writeRealm({ ...g, doc: args.p_doc, version: g.version + 1 });
    return json(g.version + 1);
  }
  if (name === 'say_realm') {
    const g = readRealm();
    if (!g || g.id !== args.p_game || !me) return pgError(400, 'not your table', 'P0001');
    const said = { id: g.chat.length + 1, seat: g.players.indexOf(me), text: String(args.p_body).trim().slice(0, 300), at: Date.now() };
    writeRealm({ ...g, chat: [...g.chat, said].slice(-80) });
    return json(said.id);
  }
  // the smaller board games: one demo table per kind
  if (name === 'get_table') {
    const g = readTable(String(args.p_kind));
    if (!g || !me) return json(null);
    return json({ id: g.id, version: g.version, seat: g.players.indexOf(me), doc: g.doc });
  }
  if (name === 'start_table') {
    const kind = String(args.p_kind);
    const g = readTable(kind);
    if (g && g.id !== args.p_replace) return json(g.id);
    const id = crypto.randomUUID();
    writeTable(kind, { id, version: 1, players: args.p_players as string[], doc: args.p_doc });
    return json(id);
  }
  if (name === 'move_table') {
    const g = readTable('pawdo');
    if (!g || g.id !== args.p_game || g.version !== args.p_version) return json(null);
    writeTable('pawdo', { ...g, doc: args.p_doc, version: g.version + 1 });
    return json(g.version + 1);
  }
  // The board: its own key too, so two demo tabs share it
  if (name === 'get_board') {
    const since = args.p_since as number;
    const news = readBoard().filter((r) => r.rev > since && (since >= 0 || r.doc !== null)).sort((a, b) => a.rev - b.rev);
    return json({ rev: news.at(-1)?.rev ?? Math.max(since, 0), more: false, items: news });
  }
  if (name === 'save_board') {
    const rows = new Map(readBoard().map((r) => [r.id, r]));
    let rev = Math.max(0, ...[...rows.values()].map((r) => r.rev));
    for (const it of args.p_items as DemoBoardItem[]) {
      const old = rows.get(it.id);
      if (it.doc === null && !old) continue;
      rows.set(it.id, { id: it.id, kind: it.kind ?? old!.kind, z: it.z ?? old!.z, doc: it.doc, rev: ++rev });
    }
    writeBoard([...rows.values()]);
    return json(null, 204);
  }
  if (name === 'announce_board') {
    // no phones to buzz here: just remember when, for the once-an-hour rule
    const told = Number(localStorage.getItem(`${BOARD_KEY}-told`) ?? 0);
    if (Date.now() - told < 3_600_000) return json(false);
    localStorage.setItem(`${BOARD_KEY}-told`, String(Date.now()));
    return json(true);
  }
  if (name === 'clear_gate') {
    writeGate([]);
    return json(null, 204);
  }

  return pgError(404, `function ${name} not found`, 'PGRST202');
}

interface DemoJigsaw {
  id: string;
  cols: number;
  rows: number;
  cut: unknown;
  image: string;
  pieces: { row: number; col: number; x: number; y: number; placed: boolean }[];
  startedAt: number;
  finishedAt: number | null;
}
interface DemoRealm {
  id: string;
  version: number;
  players: string[];
  doc: unknown;
  chat: { id: number; seat: number; text: string; at: number }[];
}
const REALM_KEY = 'letters-demo-realm';
const readRealm = (): DemoRealm | null => {
  try {
    return JSON.parse(localStorage.getItem(REALM_KEY) ?? 'null');
  } catch {
    return null;
  }
};
const writeRealm = (g: DemoRealm) => localStorage.setItem(REALM_KEY, JSON.stringify(g));

interface DemoTable {
  id: string;
  version: number;
  players: string[];
  doc: unknown;
}
const readTable = (kind: string): DemoTable | null => {
  try {
    return JSON.parse(localStorage.getItem(`letters-demo-table-${kind}`) ?? 'null');
  } catch {
    return null;
  }
};
const writeTable = (kind: string, g: DemoTable) => localStorage.setItem(`letters-demo-table-${kind}`, JSON.stringify(g));

const JIGSAW_KEY = 'letters-demo-jigsaw';
const readJigsaw = (): DemoJigsaw | null => {
  try {
    return JSON.parse(localStorage.getItem(JIGSAW_KEY) ?? 'null');
  } catch {
    return null;
  }
};
const writeJigsaw = (g: DemoJigsaw) => {
  try {
    localStorage.setItem(JIGSAW_KEY, JSON.stringify(g));
  } catch {
    // full: the demo just forgets
  }
};

interface DemoBoardItem {
  id: string;
  kind: string;
  z: number;
  /** null = removed */
  doc: unknown;
  rev: number;
}
const BOARD_KEY = 'letters-demo-board';
const readBoard = (): DemoBoardItem[] => {
  try {
    return JSON.parse(localStorage.getItem(BOARD_KEY) ?? '[]');
  } catch {
    return [];
  }
};
const writeBoard = (rows: DemoBoardItem[]) => {
  try {
    localStorage.setItem(BOARD_KEY, JSON.stringify(rows));
  } catch {
    // full: the demo just forgets
  }
};

const GATE_KEY = 'letters-demo-gate';
const readGate = (): [string, number][] => {
  try {
    return JSON.parse(localStorage.getItem(GATE_KEY) ?? '[]');
  } catch {
    return [];
  }
};
const writeGate = (cells: [string, number][]) => {
  try {
    localStorage.setItem(GATE_KEY, JSON.stringify(cells));
  } catch {
    // full: the demo just forgets
  }
};

// ---- row-level security, roughly as the real policies --------------------------

function canSee(table: string, r: Row, me: string): boolean {
  switch (table) {
    case 'letters':
      return r.author_id === me;
    case 'letter_bodies':
      return db.letters.find((l) => l.id === r.letter_id)?.author_id === me;
    case 'letter_opens':
      return r.reader_id === me || db.letters.find((l) => l.id === r.letter_id)?.author_id === me;
    case 'intro_drafts':
      return r.for_user !== me;
    default:
      return true;
  }
}

function canWrite(table: string, r: Row, me: string): boolean {
  switch (table) {
    case 'letters':
      return r.author_id === me;
    case 'letter_bodies':
      return db.letters.find((l) => l.id === r.letter_id)?.author_id === me;
    case 'letter_groups':
      return r.owner_id === me;
    case 'profiles':
      return r.id === me;
    case 'intros':
    case 'intro_pages':
    case 'intro_drafts':
      return r.for_user !== me;
    default:
      return false;
  }
}

// ---- PostgREST query bits ----------------------------------------------------------

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function matches(r: Row, params: URLSearchParams): boolean {
  for (const [key, raw] of params) {
    if (RESERVED.has(key)) continue;
    const dot = raw.indexOf('.');
    const op = raw.slice(0, dot);
    const val = raw.slice(dot + 1);
    const cell = r[key];
    if (op === 'eq' && String(cell) !== val) return false;
    if (op === 'neq' && (cell == null || String(cell) === val)) return false; // SQL: null never matches neq
    if (op === 'is' && val === 'null' && cell != null) return false;
    if (op === 'in' && !val.replace(/^\(|\)$/g, '').split(',').includes(String(cell))) return false;
  }
  return true;
}

/** "id, title, authorId:author_id" -> picks/renames columns. "*" keeps everything. */
function project(rows: Row[], select: string | null): Row[] {
  if (!select || select.trim() === '*') return rows;
  const cols = select.split(',').map((c) => c.trim()).filter(Boolean).map((c) => {
    const [alias, col] = c.includes(':') ? c.split(':') : [c, c];
    return { alias: alias.trim(), col: col.trim() };
  });
  return rows.map((r) => Object.fromEntries(cols.map(({ alias, col }) => [alias, r[col] ?? null])));
}

function sortRows(rows: Row[], order: string | null): Row[] {
  if (!order) return rows;
  const [col, dir] = order.split('.');
  return [...rows].sort((a, b) => {
    const x = a[col] as string | number;
    const y = b[col] as string | number;
    const c = x < y ? -1 : x > y ? 1 : 0;
    return dir === 'desc' ? -c : c;
  });
}

const pkOf = (table: string, r: Row) => (PK[table] ?? ['id']).map((k) => String(r[k])).join('|');

function withDefaults(table: string, r: Row, me: string): Row {
  const now = new Date().toISOString();
  if (table === 'letters') {
    const nextId = Math.max(0, ...db.letters.map((l) => l.id as number)) + 1;
    const section = (r.section as string) ?? 'random';
    const group = db.letter_groups.find((g) => g.owner_id === (r.author_id ?? me) && g.default_for === section);
    return {
      id: nextId, author_id: me, title: '', body: '', section, sealed: false, greeting: '', rule: null,
      unlocked_by_writer: false, group_id: group?.id ?? null, created_at: now, updated_at: now, published_at: null, ...r,
    };
  }
  if (table === 'letter_groups') {
    const nextId = Math.max(0, ...db.letter_groups.map((g) => g.id as number)) + 1;
    return { id: nextId, owner_id: me, quota: null, period: 'week', default_for: null, created_at: now, ...r };
  }
  if (table === 'letter_bodies') return { doc: [], banner: null, look: null, updated_at: now, ...r };
  if (table === 'intro_pages') return { updated_by: me, published_at: now, ...r };
  if (table === 'intro_drafts') return { updated_at: now, ...r };
  return r;
}

async function rest(req: Request, url: URL, table: string, me: string | null): Promise<Response> {
  if (!me) return pgError(401, 'JWT expired', 'PGRST301');
  const rows = db[table];
  if (!rows) return pgError(404, `relation "${table}" does not exist`, '42P01');

  const params = url.searchParams;
  const wantsObject = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
  const prefer = req.headers.get('prefer') ?? '';
  const returnRows = prefer.includes('return=representation') || params.has('select');

  const respond = (out: Row[], status = 200) => {
    const shaped = project(out, params.get('select'));
    if (!returnRows && req.method !== 'GET') return json(undefined, status === 200 ? 204 : status);
    if (wantsObject) {
      if (shaped.length !== 1) return pgError(406, 'JSON object requested, multiple (or no) rows returned', 'PGRST116');
      return json(shaped[0], status);
    }
    return json(shaped, status);
  };

  if (req.method === 'GET' || req.method === 'HEAD') {
    let out = rows.filter((r) => canSee(table, r, me) && matches(r, params));
    out = sortRows(out, params.get('order'));
    const limit = params.get('limit');
    if (limit) out = out.slice(0, Number(limit));
    return respond(out);
  }

  if (req.method === 'POST') {
    const body = await req.json();
    const incoming: Row[] = Array.isArray(body) ? body : [body];
    const upsert = prefer.includes('resolution=merge-duplicates');
    const out: Row[] = [];
    for (const raw of incoming) {
      const existing = upsert ? rows.find((r) => pkOf(table, r) === pkOf(table, { ...raw })) : undefined;
      if (existing) {
        const merged = { ...existing, ...raw };
        if (!canWrite(table, merged, me)) return pgError(403, `new row violates row-level security policy for table "${table}"`, '42501');
        Object.assign(existing, raw);
        out.push(existing);
      } else {
        const row = withDefaults(table, raw, me);
        if (!canWrite(table, row, me)) return pgError(403, `new row violates row-level security policy for table "${table}"`, '42501');
        rows.push(row);
        out.push(row);
      }
    }
    persist();
    return respond(out, 201);
  }

  if (req.method === 'PATCH') {
    const patch = await req.json();
    const out = rows.filter((r) => canSee(table, r, me) && canWrite(table, r, me) && matches(r, params));
    for (const r of out) Object.assign(r, patch);
    if (table === 'letters' && 'section' in patch) {
      // mirror the trigger: follow the new section's default group
      for (const r of out) {
        const g = db.letter_groups.find((x) => x.owner_id === r.author_id && x.default_for === r.section);
        if (g) r.group_id = g.id;
      }
    }
    persist();
    return respond(out);
  }

  if (req.method === 'DELETE') {
    const out = rows.filter((r) => canSee(table, r, me) && canWrite(table, r, me) && matches(r, params));
    db[table] = rows.filter((r) => !out.includes(r));
    if (table === 'letters') {
      const ids = new Set(out.map((r) => r.id));
      db.letter_bodies = db.letter_bodies.filter((b) => !ids.has(b.letter_id));
      db.letter_opens = db.letter_opens.filter((o) => !ids.has(o.letter_id));
    }
    persist();
    return respond(out);
  }

  return pgError(405, 'method not allowed');
}

// ---- storage: uploads become data URLs, kept in localStorage ------------------------

const MEDIA_KEY = 'letters-demo-media-v1';
const media: Record<string, string> = (() => {
  try {
    return JSON.parse(localStorage.getItem(MEDIA_KEY) ?? '{}');
  } catch {
    return {};
  }
})();

/** Used by lib/media.ts in demo mode: a "storage:" path -> its data URL. */
export const demoMediaUrl = (path: string): string | null => {
  if (!media[path]) {
    // another tab may have uploaded it since we loaded
    try {
      Object.assign(media, JSON.parse(localStorage.getItem(MEDIA_KEY) ?? '{}'));
    } catch {
      // keep what we have
    }
  }
  return media[path] ?? null;
};

async function storage(req: Request, url: URL): Promise<Response> {
  const path = url.pathname.replace(/^\/storage\/v1\/object\//, '');
  if (req.method === 'POST' && path.startsWith('sign/')) {
    return json({ signedURL: '/favicon.svg' }); // the demo resolves media via demoMediaUrl instead
  }
  if (req.method === 'POST' || req.method === 'PUT') {
    const key = decodeURIComponent(path.replace(/^[^/]+\//, ''));
    // supabase-js sends uploads as multipart form data: keep the file, not the form
    let blob: Blob = await req.clone().blob();
    if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
      const form = await req.formData();
      const file = [...form.values()].find((v): v is File => typeof v !== 'string');
      if (file) blob = file;
    }
    const dataUrl = await new Promise<string>((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result as string);
      fr.readAsDataURL(blob);
    });
    media[key] = dataUrl;
    try {
      localStorage.setItem(MEDIA_KEY, JSON.stringify(media));
    } catch {
      // too big for localStorage: it still works until the tab closes
    }
    return json({ Key: path, Id: crypto.randomUUID() });
  }
  return json({ message: 'not found' }, 404);
}

// ---- router ----------------------------------------------------------------------------

export const fakeFetch: typeof fetch = async (input, init) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  const me = currentUser(req);
  await new Promise((r) => setTimeout(r, 120)); // feel like a network

  if (url.pathname === '/auth/v1/token') {
    const body = await req.json().catch(() => ({}));
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      const user = USERS.find((u) => body.refresh_token === `demo-refresh-${u.id}`);
      return user ? json(sessionFor(user)) : json({ error: 'invalid_grant' }, 400);
    }
    const user = USERS.find((u) => u.email === body.email && u.password === body.password);
    return user ? json(sessionFor(user)) : json({ error: 'invalid_grant', error_description: 'Invalid login credentials' }, 400);
  }
  if (url.pathname === '/auth/v1/user') {
    const user = USERS.find((u) => u.id === me);
    return user ? json(sessionFor(user).user) : json({ message: 'invalid JWT' }, 401);
  }
  if (url.pathname === '/auth/v1/logout') return json(undefined, 204);

  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const args = await req.json().catch(() => ({}));
    return rpc(url.pathname.slice('/rest/v1/rpc/'.length), args, me);
  }
  if (url.pathname.startsWith('/rest/v1/')) return rest(req, url, url.pathname.slice('/rest/v1/'.length), me);
  if (url.pathname.startsWith('/storage/v1/object/')) return storage(req, url);

  return json({ message: `demo: no fake for ${url.pathname}` }, 404);
};
