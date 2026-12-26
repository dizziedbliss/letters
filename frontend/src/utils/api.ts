// Data layer: talks to Supabase directly, row-level security decides who sees what.
import { forgetAll } from './remember';
import type { PostgrestError } from '@supabase/supabase-js';
import type { Cell } from '../components/background/TileGridBackground';
import { supabase } from '../lib/supabase';
import { releasePush } from '../lib/push';
import type { IntroDoc } from '../features/intro/doc';
import type { Banner, LetterLook } from '../features/letters/banner';
import type { CutDto, PieceDto } from '../features/games/jigsaw';
import type { BoardPage, Change } from '../features/board/store';

export interface Letter {
  id: number;
  title: string;
  body: string;
  authorId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** True when the error means "you're not (or no longer) signed in". */
export const isAuthError = (err: unknown) => {
  const e = err as Partial<PostgrestError> & { status?: number };
  return e?.status === 401 || e?.code === 'PGRST301' || e?.code === 'PGRST303';
};

// ---- session ---------------------------------------------------------------

const accountEmails = (import.meta.env.VITE_ACCOUNT_EMAILS ?? '')
  .split(',')
  .map((e: string) => e.trim())
  .filter(Boolean);

/**
 * The secret code is each person's password. The one field on the landing page
 * tries both accounts, so there's still just "type the code".
 */
export async function login(code: string): Promise<boolean> {
  for (const email of accountEmails) {
    const { error } = await supabase.auth.signInWithPassword({ email, password: code });
    if (!error) return true;
  }
  return false;
}

export const logout = async () => {
  forgetAll();
  // before signing out: dropping the subscription needs the session
  await releasePush().catch(() => {});
  try {
    sessionStorage.removeItem('signed-media-v1'); // the image links cache in lib/media.ts
  } catch {
    // blocked storage: nothing was cached
  }
  return supabase.auth.signOut();
};

/** Save this browser's timezone on my profile, so letter quotas reset on my Monday. */
export async function syncTimezone(): Promise<void> {
  const id = await currentUserId();
  if (!id) return;
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  await supabase.from('profiles').update({ timezone }).eq('id', id).neq('timezone', timezone);
  // a null timezone doesn't match neq, so fill that case too
  await supabase.from('profiles').update({ timezone }).eq('id', id).is('timezone', null);
}

export async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/** Display name of whoever is signed in, or null. */
export async function myName(): Promise<string | null> {
  const id = await currentUserId();
  if (!id) return null;
  const { data } = await supabase.from('profiles').select('display_name').eq('id', id).maybeSingle();
  return data?.display_name ?? null;
}

// ---- reading (her "more?" button, and his) ---------------------------------

// ---- letters index (reader side; bodies only ever come through open_letter) -----

export type LockReason = 'date' | 'after' | 'manual' | 'quota';

export interface IndexLetter {
  id: number;
  title: string | null; // null while a sealed letter is unopened
  sealed: boolean;
  section: 'random' | 'open_when';
  groupName: string | null;
  groupQuota: number | null; // null = unlimited
  groupPeriod: 'day' | 'week' | 'month' | null;
  groupUsed: number | null;
  createdAt: string;
  openedAt: string | null;
  locked: boolean;
  lockReason: LockReason | null;
  unlockAt: string | null;
  afterTitle: string | null;
}

/** Letters written for me, with sealed titles and secrets hidden until opened. */
export async function letterIndex(): Promise<IndexLetter[]> {
  const { data, error } = await supabase.rpc('letter_index');
  if (error) throw error;
  return ((data ?? []) as Record<string, never>[]).map((r) => ({
    id: r.id,
    title: r.title,
    sealed: r.sealed,
    section: r.section,
    groupName: r.group_name,
    groupQuota: r.group_quota,
    groupPeriod: r.group_period,
    groupUsed: r.group_used,
    createdAt: r.created_at,
    openedAt: r.opened_at,
    locked: r.locked,
    lockReason: r.lock_reason,
    unlockAt: r.unlock_at,
    afterTitle: r.after_title,
  }));
}

export interface OpenedLetter {
  id: number;
  title: string;
  greeting: string;
  doc: unknown[];
  banner: Banner | null;
  look: LetterLook | null;
  openedAt: string;
  /** Set when the writer changed it after sending */
  editedAt: string | null;
}

/** Thrown when the database refuses to open a letter yet. */
export class LockedError extends Error {
  reason: LockReason;
  unlockAt: string | null;
  constructor(reason: LockReason, unlockAt: string | null) {
    super(`locked: ${reason}`);
    this.reason = reason;
    this.unlockAt = unlockAt;
  }
}

/** Open (or re-read) a letter. Counts toward the quota the first time only. */
export async function openLetter(id: number): Promise<OpenedLetter> {
  const { data, error } = await supabase.rpc('open_letter', { p_id: id });
  if (error) {
    const m = /^locked: (\w+)/.exec(error.message);
    if (m) throw new LockedError(m[1] as LockReason, error.hint || null);
    throw error;
  }
  const row = (data as Record<string, never>[])[0];
  return { id: row.id, title: row.title, greeting: row.greeting, doc: row.doc ?? [], banner: row.banner ?? null, look: row.look ?? null, openedAt: row.opened_at, editedAt: row.edited_at ?? null };
}

/** id -> display name for the two accounts. */
export async function profileNames(): Promise<Record<string, string>> {
  const { data, error } = await supabase.from('profiles').select('id, display_name');
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.display_name]));
}

// ---- intro pages ("Hello, ___"), each written by the other person ----------

export interface Intro {
  nickname: string;
  intro: string;
  aside: string;
  note: string;
}

const INTRO_COLS = 'nickname, intro, aside, note';

/** The other person's display name (the one who writes my letters). */
export async function otherName(): Promise<string | null> {
  const other = await otherUserId();
  if (!other) return null;
  return (await profileNames())[other] ?? null;
}

/** The other account's id (there are exactly two). */
async function otherUserId(): Promise<string | null> {
  const me = await currentUserId();
  const { data, error } = await supabase.from('profiles').select('id').neq('id', me ?? '').limit(1);
  if (error) throw error;
  return data?.[0]?.id ?? null;
}

/** My intro page, as the other person wrote it. Null if they haven't yet. */
export async function myIntro(): Promise<Intro | null> {
  const me = await currentUserId();
  if (!me) return null;
  const { data, error } = await supabase.from('intros').select(INTRO_COLS).eq('for_user', me).maybeSingle();
  if (error) throw error;
  return data;
}

// ---- intro page builder docs -------------------------------------------------

/** My published intro page doc (raw JSON; run it through parseDoc). Null if not published yet. */
export async function myIntroPage(): Promise<unknown | null> {
  const me = await currentUserId();
  if (!me) return null;
  const { data, error } = await supabase.from('intro_pages').select('doc').eq('for_user', me).maybeSingle();
  if (error) throw error;
  return data?.doc ?? null;
}

/** Everything the builder needs about the page I'm building for the other person. */
export async function theirBuilderState(): Promise<{
  name: string | null;
  draft: unknown | null;
  published: unknown | null;
  intro: Intro | null;
}> {
  const other = await otherUserId();
  if (!other) return { name: null, draft: null, published: null, intro: null };
  const [draft, published, intro, names] = await Promise.all([
    supabase.from('intro_drafts').select('doc').eq('for_user', other).maybeSingle(),
    supabase.from('intro_pages').select('doc').eq('for_user', other).maybeSingle(),
    supabase.from('intros').select(INTRO_COLS).eq('for_user', other).maybeSingle(),
    profileNames(),
  ]);
  for (const r of [draft, published, intro]) if (r.error) throw r.error;
  return {
    name: names[other] ?? null,
    draft: draft.data?.doc ?? null,
    published: published.data?.doc ?? null,
    intro: intro.data,
  };
}

/** Autosave: only I (the builder) can ever read this draft. */
export async function saveTheirDraft(doc: IntroDoc): Promise<void> {
  const other = await otherUserId();
  if (!other) throw new Error('no one to build for yet');
  const { error } = await supabase
    .from('intro_drafts')
    .upsert({ for_user: other, doc, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/** Make the doc their live page. */
export async function publishTheirPage(doc: IntroDoc): Promise<void> {
  const other = await otherUserId();
  if (!other) throw new Error('no one to build for yet');
  const { error } = await supabase
    .from('intro_pages')
    .upsert({ for_user: other, doc, published_at: new Date().toISOString() });
  if (error) throw error;
}

// ---- writing (my own letters; bodies live in the author-only letter_bodies) ------

export type LetterRule = { kind: 'date'; at: string } | { kind: 'after'; letter_id: number } | { kind: 'manual' };

export interface MyLetter {
  id: number;
  title: string;
  section: 'random' | 'open_when';
  groupId: number | null;
  sealed: boolean;
  greeting: string;
  rule: LetterRule | null;
  unlockedByWriter: boolean;
  createdAt: string;
  updatedAt: string;
  /** null = draft (only the writer can see it); set when sent. */
  publishedAt: string | null;
  /** When the other person opened it (they can't see it before then). */
  openedAt: string | null;
  /** Optional custom push notification text (0010); empty = the rotating defaults. */
  notifyTitle: string | null;
  notifyBody: string | null;
  /** Changed after it was sent (0012); the reader sees "edited" */
  editedAt: string | null;
}

const MY_COLS =
  'id, title, section, groupId:group_id, sealed, greeting, rule, unlockedByWriter:unlocked_by_writer, createdAt:created_at, updatedAt:updated_at, publishedAt:published_at, notifyTitle:notify_title, notifyBody:notify_body, editedAt:edited_at';

type MetaPatch = Partial<Pick<MyLetter, 'title' | 'section' | 'sealed' | 'greeting' | 'rule' | 'groupId' | 'notifyTitle' | 'notifyBody'>>;

const toColumns = (p: MetaPatch) => {
  const { groupId, notifyTitle, notifyBody, ...rest } = p;
  return {
    ...rest,
    ...(groupId !== undefined ? { group_id: groupId } : {}),
    ...(notifyTitle !== undefined ? { notify_title: notifyTitle } : {}),
    ...(notifyBody !== undefined ? { notify_body: notifyBody } : {}),
  };
};

export const lettersApi = {
  mine: async (): Promise<MyLetter[]> => {
    const userId = await currentUserId();
    if (!userId) throw Object.assign(new Error('not signed in'), { status: 401 });
    const [letters, opens] = await Promise.all([
      supabase.from('letters').select(MY_COLS).eq('author_id', userId).order('updated_at', { ascending: false }),
      supabase.from('letter_opens').select('letter_id, opened_at'),
    ]);
    if (letters.error) throw letters.error;
    if (opens.error) throw opens.error;
    const openedAt = new Map((opens.data ?? []).map((o) => [o.letter_id as number, o.opened_at as string]));
    return ((letters.data ?? []) as unknown as Omit<MyLetter, 'openedAt'>[]).map((l) => ({
      ...l,
      openedAt: openedAt.get(l.id) ?? null,
    }));
  },

  create: async (section: MyLetter['section']): Promise<MyLetter> => {
    const { data, error } = await supabase.from('letters').insert({ title: 'untitled', section }).select(MY_COLS).single();
    if (error) throw error;
    const letter = data as unknown as Omit<MyLetter, 'openedAt'>;
    const { error: e2 } = await supabase.from('letter_bodies').insert({ letter_id: letter.id, doc: [] });
    if (e2) throw e2;
    return { ...letter, openedAt: null };
  },

  updateMeta: async (id: number, patch: MetaPatch): Promise<Omit<MyLetter, 'openedAt'>> => {
    const { data, error } = await supabase
      .from('letters')
      .update({ ...toColumns(patch), updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(MY_COLS)
      .single();
    if (error) throw error;
    return data as unknown as Omit<MyLetter, 'openedAt'>;
  },

  body: async (id: number): Promise<{ doc: unknown[]; banner: Banner | null; look: LetterLook | null }> => {
    const { data, error } = await supabase.from('letter_bodies').select('doc, banner, look').eq('letter_id', id).maybeSingle();
    if (error) throw error;
    return {
      doc: (data?.doc as unknown[]) ?? [],
      banner: (data?.banner as Banner | null) ?? null,
      look: (data?.look as LetterLook | null) ?? null,
    };
  },

  saveLook: async (id: number, look: LetterLook): Promise<void> => {
    const { error } = await supabase.from('letter_bodies').upsert({ letter_id: id, look, updated_at: new Date().toISOString() });
    if (error) throw error;
  },

  saveBanner: async (id: number, banner: Banner | null): Promise<void> => {
    const { error } = await supabase
      .from('letter_bodies')
      .upsert({ letter_id: id, banner, updated_at: new Date().toISOString() });
    if (error) throw error;
  },

  saveBody: async (id: number, doc: unknown[]): Promise<void> => {
    const { error } = await supabase
      .from('letter_bodies')
      .upsert({ letter_id: id, doc, updated_at: new Date().toISOString() });
    if (error) throw error;
  },

  remove: async (id: number): Promise<void> => {
    const { error } = await supabase.from('letters').delete().eq('id', id);
    if (error) throw error;
  },

  /** Send a draft: from now on it shows up for the other person. */
  publish: async (id: number): Promise<string> => {
    const publishedAt = new Date().toISOString();
    const { error } = await supabase.from('letters').update({ published_at: publishedAt }).eq('id', id);
    if (error) throw error;
    return publishedAt;
  },

  /** Take a sent (but unopened) letter back to drafts. */
  unpublish: async (id: number): Promise<void> => {
    const { error } = await supabase.from('letters').update({ published_at: null }).eq('id', id);
    if (error) throw error;
  },

  /** For "I'll unlock it" letters: let the reader in now. */
  unlock: async (id: number): Promise<void> => {
    const { error } = await supabase.rpc('unlock_letter', { p_id: id });
    if (error) throw error;
  },
};

// ---- quota groups ("2 per week") -------------------------------------------------

export interface LetterGroup {
  id: number;
  name: string;
  quota: number | null; // null = unlimited
  period: 'day' | 'week' | 'month';
  defaultFor: 'random' | 'open_when' | null;
}

const GROUP_COLS = 'id, name, quota, period, defaultFor:default_for';

export const groupsApi = {
  mine: async (): Promise<LetterGroup[]> => {
    const me = await currentUserId();
    const { data, error } = await supabase.from('letter_groups').select(GROUP_COLS).eq('owner_id', me ?? '').order('id');
    if (error) throw error;
    return (data ?? []) as unknown as LetterGroup[];
  },
  create: async (g: Pick<LetterGroup, 'name' | 'quota' | 'period'>): Promise<LetterGroup> => {
    const { data, error } = await supabase.from('letter_groups').insert(g).select(GROUP_COLS).single();
    if (error) throw error;
    return data as unknown as LetterGroup;
  },
  update: async (id: number, patch: Partial<Pick<LetterGroup, 'name' | 'quota' | 'period'>>): Promise<void> => {
    const { error } = await supabase.from('letter_groups').update(patch).eq('id', id);
    if (error) throw error;
  },
  remove: async (id: number): Promise<void> => {
    const { error } = await supabase.from('letter_groups').delete().eq('id', id);
    if (error) throw error;
  },
};

// ---- the gate's shared grid (0011) ------------------------------------------------------

export const gateApi = {
  load: async (): Promise<Cell[]> => {
    const { data, error } = await supabase.rpc('get_gate');
    if (error) throw error;
    return ((data ?? []) as { x: number; y: number; color: number }[]).map((r) => ({ x: r.x, y: r.y, c: r.color }));
  },
  paint: async (cells: Cell[]): Promise<void> => {
    const { error } = await supabase.rpc('paint_cells', { p_cells: cells });
    if (error) throw error;
  },
  clear: async (): Promise<void> => {
    const { error } = await supabase.rpc('clear_gate');
    if (error) throw error;
  },
};

// ---- threads under letters: replies + reactions (0012) ----------------------------------

export interface ReplyMedia {
  url: string;
  width?: number;
  height?: number;
}

export interface Reply {
  id: number;
  authorId: string;
  kind: 'text' | 'gif' | 'sticker';
  body: string | null;
  media: ReplyMedia | null;
  createdAt: string;
}

export interface Reaction {
  replyId: number | null; // null = on the letter itself
  userId: string;
  emoji: string;
}

export interface Thread {
  replies: Reply[];
  reactions: Reaction[];
}

type RawReply = { id: number; author_id: string; kind: Reply['kind']; body: string | null; media: ReplyMedia | null; created_at: string };
const toReply = (r: RawReply): Reply => ({ id: r.id, authorId: r.author_id, kind: r.kind, body: r.body, media: r.media, createdAt: r.created_at });

export const threadsApi = {
  get: async (letterId: number): Promise<Thread> => {
    const { data, error } = await supabase.rpc('get_thread', { p_letter: letterId });
    if (error) throw error;
    const d = data as { replies: RawReply[]; reactions: { reply_id: number | null; user_id: string; emoji: string }[] };
    return {
      replies: d.replies.map(toReply),
      reactions: d.reactions.map((x) => ({ replyId: x.reply_id, userId: x.user_id, emoji: x.emoji })),
    };
  },
  reply: async (letterId: number, kind: Reply['kind'], body: string | null, media: ReplyMedia | null): Promise<Reply> => {
    const { data, error } = await supabase.rpc('add_reply', { p_letter: letterId, p_kind: kind, p_body: body, p_media: media });
    if (error) throw error;
    return toReply(data as RawReply);
  },
  deleteReply: async (id: number): Promise<void> => {
    const { error } = await supabase.rpc('delete_reply', { p_id: id });
    if (error) throw error;
  },
  /** Resolves to true if the reaction is now on, false if it was taken back. */
  toggleReaction: async (letterId: number, replyId: number | null, emoji: string): Promise<boolean> => {
    const { data, error } = await supabase.rpc('toggle_reaction', { p_letter: letterId, p_reply: replyId, p_emoji: emoji });
    if (error) throw error;
    return data as boolean;
  },
  markSeen: async (letterId: number): Promise<void> => {
    const { error } = await supabase.rpc('mark_thread_seen', { p_letter: letterId });
    if (error) throw error;
  },
  /** letter id -> replies/reactions from the other person you haven't seen yet */
  unread: async (): Promise<Map<number, number>> => {
    const { data, error } = await supabase.rpc('thread_activity');
    if (error) throw error;
    return new Map(((data ?? []) as { letter_id: number; unread: number }[]).filter((r) => r.unread > 0).map((r) => [r.letter_id, r.unread]));
  },
};

// ---- the jigsaw you both play (0014) ----------------------------------------------------

export interface JigsawGame {
  id: string;
  cols: number;
  rows: number;
  cut: CutDto;
  /** Path in the media bucket, e.g. "games/<uuid>.jpg" */
  image: string;
  pieces: PieceDto[];
  /** How long it's been going (or took), by the database's clock */
  elapsedMs: number;
  /** Set once every piece is placed */
  durationMs: number | null;
}

export interface JigsawStats {
  people: { mine: boolean; name: string; here: number; total: number; days: number }[];
  run: { mine: boolean; count: number } | null;
}

export const jigsawApi = {
  current: async (): Promise<JigsawGame | null> => {
    const { data, error } = await supabase.rpc('get_jigsaw');
    if (error) throw error;
    if (!data) return null;
    const g = data as Record<string, unknown>;
    return {
      id: g.id as string,
      cols: g.cols as number,
      rows: g.rows as number,
      cut: g.cut as CutDto,
      image: g.image as string,
      pieces: g.pieces as PieceDto[],
      elapsedMs: Number(g.elapsed_ms),
      durationMs: g.duration_ms == null ? null : Number(g.duration_ms),
    };
  },
  start: async (g: { cols: number; rows: number; cut: CutDto; image: string; pieces: PieceDto[] }): Promise<string> => {
    const { data, error } = await supabase.rpc('start_jigsaw', {
      p_cols: g.cols,
      p_rows: g.rows,
      p_cut: g.cut,
      p_image: g.image,
      p_pieces: g.pieces,
    });
    if (error) throw error;
    return data as string;
  },
  move: async (game: string, piece: number, x: number, y: number, placed: boolean): Promise<void> => {
    const { error } = await supabase.rpc('move_piece', { p_game: game, p_piece: piece, p_x: x, p_y: y, p_placed: placed });
    if (error) throw error;
  },
  stats: async (game: string): Promise<JigsawStats> => {
    const { data, error } = await supabase.rpc('get_jigsaw_stats', {
      p_game: game,
      p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (error) throw error;
    return data as JigsawStats;
  },
};

// ---- Gold & Glory, the board game (0016) ------------------------------------------------

export interface RealmChatDto {
  id: number;
  /** Which seat said it (0 or 1). */
  seat: number;
  text: string;
  at: number;
}

export interface RealmTableDto<Doc> {
  id: string;
  version: number;
  /** Which seat is yours. */
  seat: number;
  doc: Doc;
  chat: RealmChatDto[];
}

export const realmApi = {
  /** The two of you, wizard seat first (Max), whoever is asking. */
  players: async (): Promise<{ id: string; name: string }[]> => {
    const { data, error } = await supabase.from('profiles').select('id, display_name').order('id').limit(2);
    if (error) throw error;
    const people = (data ?? []).map((p) => ({ id: p.id as string, name: p.display_name as string }));
    return people.sort((a, b) => Number(b.name.toLowerCase().startsWith('max')) - Number(a.name.toLowerCase().startsWith('max')));
  },
  current: async <Doc>(): Promise<RealmTableDto<Doc> | null> => {
    const { data, error } = await supabase.rpc('get_realm');
    if (error) throw error;
    return (data as RealmTableDto<Doc> | null) ?? null;
  },
  start: async (players: string[], doc: unknown, replace: string | null): Promise<string> => {
    const { data, error } = await supabase.rpc('start_realm', { p_players: players, p_doc: doc, p_replace: replace });
    if (error) throw error;
    return data as string;
  },
  /** The new version, or null when our picture was stale. */
  move: async (game: string, version: number, doc: unknown): Promise<number | null> => {
    const { data, error } = await supabase.rpc('move_realm', { p_game: game, p_version: version, p_doc: doc });
    if (error) throw error;
    return (data as number | null) ?? null;
  },
  say: async (game: string, body: string): Promise<void> => {
    const { error } = await supabase.rpc('say_realm', { p_game: game, p_body: body });
    if (error) throw error;
  },
};

// ---- Shared tables for the smaller board games (0018) -----------------------------------

export const tablesApi = {
  current: async <Doc>(kind: string): Promise<{ id: string; version: number; seat: number; doc: Doc } | null> => {
    const { data, error } = await supabase.rpc('get_table', { p_kind: kind });
    if (error) throw error;
    return data ?? null;
  },
  start: async (kind: string, players: string[], doc: unknown, replace: string | null): Promise<string> => {
    const { data, error } = await supabase.rpc('start_table', { p_kind: kind, p_players: players, p_doc: doc, p_replace: replace });
    if (error) throw error;
    return data as string;
  },
  /** The new version, or null when our picture was stale. */
  move: async (game: string, version: number, doc: unknown): Promise<number | null> => {
    const { data, error } = await supabase.rpc('move_table', { p_game: game, p_version: version, p_doc: doc });
    if (error) throw error;
    return (data as number | null) ?? null;
  },
};

// ---- the endless board (0019) -----------------------------------------------------------

export const boardApi = {
  /** Everything that changed after `since` (-1 = the whole board), a page at a time. */
  load: async (since: number): Promise<BoardPage> => {
    const { data, error } = await supabase.rpc('get_board', { p_since: since });
    if (error) throw error;
    const d = data as { rev: number; more: boolean; items: { id: string; kind: string; z: number; doc: unknown }[] };
    return {
      rev: d.rev,
      more: d.more,
      changes: d.items.map((r) => ({ id: r.id, item: r.doc === null ? null : { id: r.id, kind: r.kind, z: r.z, doc: r.doc } })),
    };
  },
  save: async (changes: Change[]): Promise<void> => {
    const { error } = await supabase.rpc('save_board', { p_items: changes.map((c) => c.item ?? { id: c.id, doc: null }) });
    if (error) throw error;
  },
  /** Buzz the other person that you're drawing. The database keeps it to once an hour. */
  announce: async (): Promise<void> => {
    const { error } = await supabase.rpc('announce_board');
    if (error) throw error;
  },
};
