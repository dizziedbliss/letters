// The screens for the parts of the rules that need a decision: the auction, a debt, a trade,
// placing a won building, ending the tale, and the winner.

import { useState, type ReactNode } from 'react';
import { REALMS, TILES } from '../board';
import { netWorth, seatIds, siteActions, type RealmState } from '../game';
import { bidBlockedReason, minimumBidFor } from '../engine/rules/auctionBids.utils';
import { getPlacementSites } from '../engine/rules/buildings.utils';
import { getRaisableCash } from '../engine/rules/holdings.utils';
import { acceptanceBlockedReason, getTradableSites, proposalBlockedReason } from '../engine/rules/trade.utils';
import { GameCommandType, PendingDecisionType, PropertyAction } from '../engine/types/game.enums';
import type { RuntimeGameCommand, TradeState } from '../engine/types/game.interfaces';
import { Sticker } from '../art/Art';
import { Sheet } from './Sheet';

type Send = (command: RuntimeGameCommand) => void;

const tileIndex = (s: RealmState, spaceId: string) => s.engine.board.findIndex((x) => x.id === spaceId);
const dotOf = (tile: number) => {
  const realm = TILES[tile].realm;
  return realm ? REALMS[realm].color : TILES[tile].kind === 'waystone' ? '#8c86b8' : '#8a5cf0';
};

/** One deed in a list: its colour, its name, and whatever sits at the end of the row. */
function DeedRow({ s, tile, children, onClick, picked }: { s: RealmState; tile: number; children?: ReactNode; onClick?: () => void; picked?: boolean }) {
  const h = s.holdings[tile];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      aria-pressed={onClick ? !!picked : undefined}
      className={`w-full flex items-center gap-2.5 py-2 min-h-[44px] text-left text-[13.5px] font-outfit border-b border-white/[0.07] last:border-0 ${picked ? 'bg-white/[0.09]' : ''}`}
    >
      <span className="w-1 self-stretch rounded-full" style={{ background: dotOf(tile) }} />
      <span className={`flex-1 min-w-0 leading-tight ${h?.mortgaged ? 'opacity-50' : ''}`}>
        {TILES[tile].name}
        {h?.mortgaged && <span className="realm-label text-[7px] ml-1.5">mortgaged</span>}
        {!!h?.towers && <span className="realm-label text-[7px] ml-1.5">{h.towers === 5 ? 'keep' : `${h.towers} tower${h.towers > 1 ? 's' : ''}`}</span>}
      </span>
      {children}
    </Tag>
  );
}

const Waiting = ({ name }: { name: string }) => (
  <p className="realm-serif italic text-[17px] text-center opacity-70 py-2">Waiting for {name}…</p>
);

export function AuctionSheet({ s, seat, send }: { s: RealmState; seat: number; send: Send }) {
  const auction = s.engine.auctionState;
  if (!auction) return null;
  const ids = seatIds(s.engine);
  const tile = tileIndex(s, auction.spaceId);
  const leader = auction.highestBidderId ? s.players[ids.indexOf(auction.highestBidderId)].name : null;
  const mine = s.actor === seat;
  const min = minimumBidFor(auction);
  const cash = s.players[seat].gold;
  const steps = [min, min + 10, min + 50, min + 100];

  return (
    <Sheet
      over={auction.buildingKind ? 'The last building' : 'Under the hammer'}
      title={TILES[tile].name}
      footer={
        mine ? (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-4 gap-2">
              {steps.map((amount) => (
                <button
                  key={amount}
                  className="realm-cta !px-0"
                  disabled={!!bidBlockedReason(auction, cash, amount)}
                  onClick={() => send({ type: GameCommandType.SubmitAuctionBid, amount })}
                >
                  {amount}
                </button>
              ))}
            </div>
            <button className="realm-link self-center text-[var(--realm-text)]" onClick={() => send({ type: GameCommandType.PassAuction })}>
              Pass
            </button>
          </div>
        ) : (
          <Waiting name={s.players[s.actor].name} />
        )
      }
    >
      <div className="text-center py-3">
        <div key={auction.highestBid} className="realm-fade-in realm-display text-[72px]">{auction.highestBid}</div>
        <div className="realm-label opacity-60 mt-1">{leader ? `${leader} leads` : 'No bids yet'}</div>
        <div className="realm-label text-[8px] opacity-45 mt-3">
          {TILES[tile].price ? `Deed price ${TILES[tile].price} gp · ` : ''}you hold {cash} gp
        </div>
      </div>
    </Sheet>
  );
}

export function DebtSheet({ s, seat, send }: { s: RealmState; seat: number; send: Send }) {
  const d = s.engine.pendingDecision;
  if (d.type !== PendingDecisionType.AssetLiquidation) return null;
  const ids = seatIds(s.engine);
  const debtor = ids.indexOf(d.playerId);
  if (debtor !== seat) return null;
  const cash = s.players[seat].gold;
  const reachable = cash + getRaisableCash(s.engine, d.playerId) >= d.amountDue;
  const creditor = d.creditorPlayerId ? s.players[ids.indexOf(d.creditorPlayerId)].name : 'the bank';
  const deeds = Object.entries(s.holdings).filter(([, h]) => h.owner === seat).map(([i]) => Number(i));

  return (
    <Sheet
      over={`You owe ${creditor}`}
      title={`Raise ${d.amountDue} gp`}
      tall
      footer={
        <div className="flex flex-col gap-2">
          <button className="realm-cta" disabled={cash < d.amountDue} onClick={() => send({ type: GameCommandType.SettleDebt })}>
            {cash < d.amountDue ? `${d.amountDue - cash} gp short` : `Pay ${d.amountDue} gp →`}
          </button>
          {!reachable && (
            <button className="realm-link self-center text-[var(--realm-pink)]" onClick={() => send({ type: GameCommandType.ConfirmBankruptcy })}>
              Give up the realm (bankrupt)
            </button>
          )}
        </div>
      }
    >
      <p className="realm-serif italic text-[17px] opacity-75 mb-2">You hold {cash} gp. Sell towers or mortgage deeds until you can pay.</p>
      {deeds.map((tile) => (
        <DeedRow key={tile} s={s} tile={tile}>
          {siteActions(s, tile, seat)
            .filter((a) => a.isEnabled && (a.action === PropertyAction.Sell || a.action === PropertyAction.Mortgage))
            .map((a) => (
              <button
                key={a.action}
                className="realm-link text-[var(--realm-lilac)]"
                onClick={() => send({ type: a.command, spaceId: s.engine.board[tile].id } as RuntimeGameCommand)}
              >
                {a.action === PropertyAction.Sell ? 'Sell' : 'Mortgage'}
              </button>
            ))}
        </DeedRow>
      ))}
    </Sheet>
  );
}

function GoldSlider({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block py-2">
      <span className="flex justify-between realm-label text-[8px] opacity-70"><span>{label}</span><span>{value} gp</span></span>
      <input type="range" min={0} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="realm-range w-full" />
    </label>
  );
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** Build an offer: tap deeds on either side, slide in some gold, send it across the table. */
export function TradeSheet({ s, seat, send, onClose }: { s: RealmState; seat: number; send: Send; onClose: () => void }) {
  const ids = seatIds(s.engine);
  const them = 1 - seat;
  const [trade, setTrade] = useState<TradeState>({
    proposerPlayerId: ids[seat],
    recipientPlayerId: ids[them],
    offeredCash: 0,
    requestedCash: 0,
    offeredSpaceIds: [],
    requestedSpaceIds: [],
    offeredJailCards: 0,
    requestedJailCards: 0,
  });
  const blocked = proposalBlockedReason(s.engine, trade);

  const side = (who: number, give: boolean) => {
    const spaces = give ? 'offeredSpaceIds' : 'requestedSpaceIds';
    const cash = give ? 'offeredCash' : 'requestedCash';
    const writs = give ? 'offeredJailCards' : 'requestedJailCards';
    const sites = getTradableSites(s.engine, ids[who]);
    return (
      <section className="mb-3">
        <div className="realm-label opacity-60" style={{ color: s.players[who].color }}>{give ? 'You give' : `${s.players[who].name} gives`}</div>
        {!sites.length && <p className="realm-serif italic text-[15px] opacity-55 py-1">No deeds.</p>}
        {sites.map((site) => (
          <DeedRow
            key={site.spaceId}
            s={s}
            tile={tileIndex(s, site.spaceId)}
            picked={trade[spaces].includes(site.spaceId)}
            onClick={site.blockedReason ? undefined : () => setTrade((t) => ({ ...t, [spaces]: toggle(t[spaces], site.spaceId) }))}
          >
            <span className="realm-label text-[7px] opacity-60">{site.blockedReason ? 'built on' : trade[spaces].includes(site.spaceId) ? 'in' : ''}</span>
          </DeedRow>
        ))}
        <GoldSlider label="Gold" value={trade[cash]} max={s.players[who].gold} onChange={(v) => setTrade((t) => ({ ...t, [cash]: v }))} />
        {s.players[who].pardons > 0 && (
          <button
            className="realm-link text-[var(--realm-text)]"
            aria-pressed={trade[writs] > 0}
            onClick={() => setTrade((t) => ({ ...t, [writs]: (t[writs] + 1) % (s.players[who].pardons + 1) }))}
          >
            Writs of pardon: {trade[writs]}
          </button>
        )}
      </section>
    );
  };

  return (
    <Sheet
      over="Haggle"
      title={`Trade with ${s.players[them].name}`}
      onClose={onClose}
      tall
      footer={
        <button
          className="realm-cta w-full"
          disabled={!!blocked}
          onClick={() => { send({ type: GameCommandType.ProposeTrade, payload: trade }); onClose(); }}
        >
          {blocked || 'Send the offer →'}
        </button>
      }
    >
      {side(seat, true)}
      {side(them, false)}
    </Sheet>
  );
}

/** Their offer, in front of you. */
export function OfferSheet({ s, seat, send }: { s: RealmState; seat: number; send: Send }) {
  const trade = s.engine.tradeState;
  if (!trade || s.actor !== seat) return null;
  const ids = seatIds(s.engine);
  const from = s.players[ids.indexOf(trade.proposerPlayerId)];
  const blocked = acceptanceBlockedReason(s.engine, trade, {});
  const list = (label: string, spaces: string[], cash: number, writs: number) => (
    <section className="mb-3">
      <div className="realm-label opacity-60">{label}</div>
      {spaces.map((id) => <DeedRow key={id} s={s} tile={tileIndex(s, id)} />)}
      {!!cash && <p className="font-outfit text-[14px] py-1.5">{cash} gp</p>}
      {!!writs && <p className="font-outfit text-[14px] py-1.5">{writs} writ{writs > 1 ? 's' : ''} of pardon</p>}
      {!spaces.length && !cash && !writs && <p className="realm-serif italic opacity-55">Nothing.</p>}
    </section>
  );
  return (
    <Sheet
      over="An offer"
      title={`${from.name} wants a trade`}
      footer={
        <div className="flex flex-col gap-2">
          <button className="realm-cta" disabled={!!blocked} onClick={() => send({ type: GameCommandType.AcceptTrade })}>
            {blocked || 'Shake on it →'}
          </button>
          <button className="realm-link self-center text-[var(--realm-text)]" onClick={() => send({ type: GameCommandType.RejectTrade })}>No deal</button>
        </div>
      }
    >
      {list('You get', trade.offeredSpaceIds, trade.offeredCash, trade.offeredJailCards)}
      {list('You give', trade.requestedSpaceIds, trade.requestedCash, trade.requestedJailCards)}
    </Sheet>
  );
}

/** You won a scarce building at auction: choose where it stands. */
export function PlaceSheet({ s, seat, send }: { s: RealmState; seat: number; send: Send }) {
  const d = s.engine.pendingDecision;
  if (d.type !== PendingDecisionType.BuildingPlacement || s.actor !== seat) return null;
  return (
    <Sheet over="Yours at auction" title="Where does it go?">
      {getPlacementSites(s.engine, d.playerId, d.buildingKind).map((site) => {
        const tile = tileIndex(s, site.spaceId);
        return <DeedRow key={site.spaceId} s={s} tile={tile} onClick={() => send({ type: GameCommandType.ChooseBuildingSite, spaceId: site.spaceId })} />;
      })}
    </Sheet>
  );
}

/** One of you proposed counting the gold now; the other decides. */
export function CallSheet({ s, seat, onAnswer }: { s: RealmState; seat: number; onAnswer: (agree: boolean) => void }) {
  if (s.call === null) return null;
  const mine = s.actor === seat;
  return (
    <Sheet
      over="Last orders"
      title="End the tale?"
      footer={
        mine ? (
          <div className="flex flex-col gap-2">
            <button className="realm-cta" onClick={() => onAnswer(true)}>Count the gold →</button>
            <button className="realm-link self-center text-[var(--realm-text)]" onClick={() => onAnswer(false)}>Keep playing</button>
          </div>
        ) : (
          <Waiting name={s.players[s.actor].name} />
        )
      }
    >
      <p className="realm-serif italic text-[17px] opacity-80">The richest wins: gold, deeds and buildings together.</p>
      {s.players.map((p, i) => (
        <div key={p.name} className="flex justify-between py-2 font-outfit text-[15px] border-b border-white/[0.07] last:border-0">
          <span style={{ color: p.color }}>{p.name}</span>
          <span className="tabular-nums">{netWorth(s, i)} gp</span>
        </div>
      ))}
    </Sheet>
  );
}

export function WinScreen({ s, winner, epilogue, onAgain, onLeave }: { s: RealmState; winner: number; epilogue: string; onAgain: () => void; onLeave: () => void }) {
  const p = s.players[winner];
  return (
    <div className="realm-backdrop-in pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-[#06061a]/85 px-6 text-center">
      <div className="realm-card-in flex flex-col items-center max-w-[360px]">
        <Sticker id="cat-love" className="w-20 h-20" />
        <div className="realm-label opacity-60 mt-4">The tale is told</div>
        <h2 className="realm-display text-[74px] mt-3 break-words" style={{ textShadow: `0 0 34px ${p.color}` }}>{p.name} wins</h2>
        <div className="realm-slashes h-[8px] w-[120px] mt-2" style={{ color: p.color }} />
        <p className="realm-serif italic text-[20px] leading-snug mt-4">{epilogue}</p>
        <div className="mt-5 flex gap-8">
          {s.players.map((q, i) => (
            <div key={q.name}>
              <div className="realm-display text-[30px]">{netWorth(s, i)}</div>
              <div className="realm-label text-[8px] opacity-60" style={{ color: q.color }}>{q.name}</div>
            </div>
          ))}
        </div>
        <button className="realm-cta mt-7" onClick={onAgain}>A new tale →</button>
        <button className="realm-link mt-2 text-[var(--realm-text)]" onClick={onLeave}>Leave the table</button>
      </div>
    </div>
  );
}
