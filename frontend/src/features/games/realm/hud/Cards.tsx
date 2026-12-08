import type { ReactNode } from 'react';
import { KIND_LABEL, REALMS, TILES, type Tile } from '../board';
import type { RealmState } from '../game';
import { rulesOf } from '../engine/rules/houseRules';
import type { DeckCard, HouseRules } from '../engine/types/game.interfaces';
import { Art } from '../art/Art';
import { MARKS } from '../art/symbols';

/** A tiny seeded random source, so a card's splash is the same every render. */
function seeded(seed: number) {
  let s = seed * 7 + 13;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

/** An ink splash in the card's corner. */
function Splash({ color, seed }: { color: string; seed: number }) {
  const r = seeded(seed);
  // a lumpy blob: points round a wobbling circle, joined by curves through their midpoints
  const n = 14;
  const pts = Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    const rad = 30 + r() * 12 + (k % 3 === 0 ? r() * 10 : 0);
    return [70 + Math.cos(a) * rad, 30 + Math.sin(a) * rad];
  });
  const mid = (k: number) => {
    const [ax, ay] = pts[k % n];
    const [bx, by] = pts[(k + 1) % n];
    return `${((ax + bx) / 2).toFixed(1)} ${((ay + by) / 2).toFixed(1)}`;
  };
  let d = `M${mid(0)} `;
  for (let k = 1; k <= n; k++) d += `Q${pts[k % n][0].toFixed(1)} ${pts[k % n][1].toFixed(1)} ${mid(k)} `;
  const drops = Array.from({ length: 7 }, () => [10 + r() * 60, 40 + r() * 50, 0.8 + r() * 3.2]);
  return (
    <svg viewBox="0 0 100 100" className="absolute -top-2 -right-2 w-[150px] h-[150px] pointer-events-none" aria-hidden>
      <path d={`${d}Z`} fill={color} />
      {drops.map(([x, y, rad], k) => <circle key={k} cx={x} cy={y} r={rad} fill={color} />)}
    </svg>
  );
}

/** The header every card shares: number and realm on a hairline, a big title, the colour's slashes. */
function Head({ n, over, title, color }: { n: ReactNode; over: string; title: string; color: string }) {
  return (
    <div className="relative px-5 pt-5">
      <div className="realm-label text-[8px] flex items-center gap-2 opacity-70">
        <span>{n}</span>
        <span className="h-px w-8 bg-current opacity-50" />
        <span>{over}</span>
      </div>
      <h2 className="realm-display text-[46px] mt-3 pr-10 leading-[0.86]">{title}</h2>
      <div className="realm-slashes h-[8px] w-[96px] mt-3" style={{ color }} />
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-baseline gap-2 py-[3px] ${strong ? 'font-semibold' : ''}`}>
      <span className="realm-serif text-[16px] leading-tight">{k}</span>
      <span className="flex-1 border-b border-dotted border-[var(--realm-ink)]/25 translate-y-[-3px]" />
      <span className="font-outfit text-[13px] tabular-nums">{v}</span>
    </div>
  );
}

const about = ({ wages, bail }: HouseRules): Partial<Record<Tile['kind'], string>> => ({
  start: `Every time you pass the inn, the guild pays your wages: ${wages} gp.`,
  fate: 'Draw from the Wild Magic deck. The weave is fickle.',
  bounty: 'Draw from the Guild Bounty deck. Coin, debts, and favours.',
  dungeon: `Thrown in here? Roll doubles, pay ${bail} gp, or show a Writ of Pardon. Just passing? You’re only visiting.`,
  rest: 'A quiet fire. Nothing happens here, and that’s the charm.',
  seized: 'The Watch drags you straight to the Dungeon. You don’t pass the inn.',
});

const CARD = 'realm-paper realm-card-in relative overflow-hidden rounded-[3px] shadow-[0_30px_80px_rgba(4,3,20,0.75)]';

/** A square's deed: rents and owner for what can be bought, the rule for everything else. */
export function SiteCard({ tile, state, children }: { tile: number; state: RealmState; children?: ReactNode }) {
  const t = TILES[tile];
  const h = state.holdings[tile];
  const realm = t.realm ? REALMS[t.realm] : null;
  const color = realm ? realm.color : t.kind === 'fate' ? '#8a5cf0' : t.kind === 'tax' || t.kind === 'seized' ? '#d23a78' : '#5a5488';
  const over = realm?.name ?? KIND_LABEL[t.kind];
  const owner = h ? state.players[h.owner] : null;

  return (
    <div className={`${CARD} w-[min(84vw,320px)]`}>
      <Splash color={color} seed={tile} />
      <Head n={`No. ${String(tile).padStart(2, '0')}`} over={over} title={t.name} color={color} />
      <div className="relative px-5 pb-5 pt-3">
        {t.kind === 'site' && (
          <>
            <Row k="Rent" v={`${t.rent![0]} gp`} strong />
            {[1, 2, 3, 4].map((n) => <Row key={n} k={`With ${n} tower${n > 1 ? 's' : ''}`} v={`${t.rent![n]} gp`} />)}
            <Row k="With a keep" v={`${t.rent![5]} gp`} />
            <Row k="Tower cost" v={`${realm!.tower} gp`} />
            <p className="realm-serif italic text-[15px] mt-2 opacity-70 leading-snug">Hold the whole of {realm!.name} and bare rent doubles.</p>
          </>
        )}
        {t.kind === 'waystone' && [1, 2, 3, 4].map((n) => <Row key={n} k={`${n} waystone${n > 1 ? 's' : ''} held`} v={`${25 * 2 ** (n - 1)} gp`} />)}
        {t.kind === 'guild' && (
          <>
            <Row k="One guild held" v="4 × roll" />
            <Row k="Both guilds held" v="10 × roll" />
          </>
        )}
        {t.kind === 'tax' && <p className="realm-serif text-[18px] leading-snug mt-1">The crown takes {t.tax} gp from whoever stops here.</p>}
        {about(rulesOf(state.engine))[t.kind] && <p className="realm-serif text-[18px] leading-snug mt-1">{about(rulesOf(state.engine))[t.kind]}</p>}

        {t.price && (
          <div className="mt-4 pt-3 border-t border-[var(--realm-ink)]/15 flex items-center justify-between realm-label text-[8px]">
            <span>{owner ? `Held by ${owner.name}` : 'Unclaimed'}</span>
            <span>{h ? (h.mortgaged ? 'Mortgaged' : h.towers === 5 ? 'A keep' : h.towers ? `${h.towers} tower${h.towers > 1 ? 's' : ''}` : 'Bare land') : `${t.price} gp`}</span>
          </div>
        )}
        {children && <div className="mt-5 flex flex-col items-stretch gap-1">{children}</div>}
      </div>
    </div>
  );
}

/** A drawn Wild Magic or Guild Bounty card. */
export function LoreCardView({ card, children }: { card: DeckCard; children?: ReactNode }) {
  const fate = card.deck === 'fate';
  const color = fate ? '#8a5cf0' : '#e0a33c';
  return (
    <div className={`${CARD} w-[min(84vw,310px)]`}>
      <Splash color={color} seed={card.title.length} />
      <Head n={<Art art={fate ? MARKS.fate : MARKS.bounty} className="w-[22px] h-[22px] -my-1" />} over={fate ? 'Wild Magic' : 'Guild Bounty'} title={card.title} color={color} />
      <div className="relative px-5 pb-5 pt-3">
        <p className="realm-serif text-[20px] leading-snug">{card.description}</p>
        {children && <div className="mt-5 flex flex-col items-stretch gap-1">{children}</div>}
      </div>
    </div>
  );
}

/** A small deed for the fan in the corner. */
export function MiniCard({ tile, state }: { tile: number; state: RealmState }) {
  const t = TILES[tile];
  const h = state.holdings[tile];
  const color = t.realm ? REALMS[t.realm].color : t.kind === 'waystone' ? '#8c86b8' : '#8a5cf0';
  return (
    <div className={`realm-paper relative w-[84px] h-[112px] overflow-hidden rounded-[3px] shadow-[0_10px_24px_rgba(4,3,20,0.6)] flex flex-col px-2 pt-2 pb-1.5 ${h?.mortgaged ? 'brightness-[0.55]' : ''}`}>
      <div className="realm-slashes h-[5px] w-[40px]" style={{ color }} />
      <div className="realm-display text-[17px] leading-[0.9] mt-2">{t.name}</div>
      <div className="mt-auto realm-label text-[6px] tracking-[0.2em] flex justify-between opacity-70">
        <span>{t.realm ? REALMS[t.realm].name.split(' ')[0] : KIND_LABEL[t.kind]}</span>
        <span className="flex items-center gap-0.5">
          {h?.towers === 5 && <Art art={MARKS.keep} className="w-[13px] h-[13px]" title="A keep" />}
          {!!h?.towers && h.towers < 5 && <><Art art={MARKS.tower} className="w-[13px] h-[13px]" title="Towers" />{h.towers}</>}
        </span>
      </div>
    </div>
  );
}
