/* eslint-disable @typescript-eslint/no-namespace -- each enum is a const object, a union type, and a
   type-only namespace, so `SpaceKind.Street` still works as a value and as a type. This project forbids
   `enum` (erasableSyntaxOnly); this keeps the vendored engine source unchanged. */
/**
 * Closed sets of game values. Prefer an enum member over a bare string literal
 * anywhere in the codebase - the compiler then catches typos and renames, and
 * every valid value is discoverable from one place.
 *
 * These are string enums, so they serialise to their plain string values and
 * stay compatible with previously saved games.
 */

export const GameStatus = {
  InProgress: 'in_progress',
  Completed: 'completed',
  Corrupt: 'corrupt',
} as const;
export type GameStatus = (typeof GameStatus)[keyof typeof GameStatus];
export declare namespace GameStatus {
  type InProgress = 'in_progress';
  type Completed = 'completed';
  type Corrupt = 'corrupt';
}

export const TurnPhase = {
  AwaitRoll: 'await_roll',
  ResolvingMovement: 'resolving_movement',
  ResolvingSpace: 'resolving_space',
  AwaitDecision: 'await_decision',
  AwaitExtraRollOrEnd: 'await_extra_roll_or_end',
  TurnComplete: 'turn_complete',
} as const;
export type TurnPhase = (typeof TurnPhase)[keyof typeof TurnPhase];
export declare namespace TurnPhase {
  type AwaitRoll = 'await_roll';
  type ResolvingMovement = 'resolving_movement';
  type ResolvingSpace = 'resolving_space';
  type AwaitDecision = 'await_decision';
  type AwaitExtraRollOrEnd = 'await_extra_roll_or_end';
  type TurnComplete = 'turn_complete';
}

export const SpaceKind = {
  Go: 'go',
  Street: 'street',
  Railway: 'railway',
  Utility: 'utility',
  Tax: 'tax',
  Fate: 'fate',
  Bounty: 'bounty',
  Jail: 'jail',
  FreeParking: 'free-parking',
  GoToJail: 'go-to-jail',
} as const;
export type SpaceKind = (typeof SpaceKind)[keyof typeof SpaceKind];
export declare namespace SpaceKind {
  type Go = 'go';
  type Street = 'street';
  type Railway = 'railway';
  type Utility = 'utility';
  type Tax = 'tax';
  type Fate = 'fate';
  type Bounty = 'bounty';
  type Jail = 'jail';
  type FreeParking = 'free-parking';
  type GoToJail = 'go-to-jail';
}

/** The eight street colour groups. Also the source of the SCSS `.group-*` classes. */
export const ColorGroup = {
  Brown: 'brown',
  LightBlue: 'light-blue',
  Pink: 'pink',
  Orange: 'orange',
  Red: 'red',
  Yellow: 'yellow',
  Green: 'green',
  DarkBlue: 'dark-blue',
} as const;
export type ColorGroup = (typeof ColorGroup)[keyof typeof ColorGroup];
export declare namespace ColorGroup {
  type Brown = 'brown';
  type LightBlue = 'light-blue';
  type Pink = 'pink';
  type Orange = 'orange';
  type Red = 'red';
  type Yellow = 'yellow';
  type Green = 'green';
  type DarkBlue = 'dark-blue';
}

export const PendingDecisionType = {
  None: 'none',
  LandedUnownedProperty: 'landed-unowned-property',
  AuctionBid: 'auction-bid',
  JailChoice: 'jail-choice',
  CardDraw: 'card-draw',
  AssetLiquidation: 'asset-liquidation',
  TradeResponse: 'trade-response',
  BankruptcyResolution: 'bankruptcy-resolution',
  /** Won a building at auction: pick which of your sites it goes on. */
  BuildingPlacement: 'building-placement',
  GameOver: 'game-over',
} as const;
export type PendingDecisionType = (typeof PendingDecisionType)[keyof typeof PendingDecisionType];
export declare namespace PendingDecisionType {
  type None = 'none';
  type LandedUnownedProperty = 'landed-unowned-property';
  type AuctionBid = 'auction-bid';
  type JailChoice = 'jail-choice';
  type CardDraw = 'card-draw';
  type AssetLiquidation = 'asset-liquidation';
  type TradeResponse = 'trade-response';
  type BankruptcyResolution = 'bankruptcy-resolution';
  type BuildingPlacement = 'building-placement';
  type GameOver = 'game-over';
}

export const DeckName = {
  Fate: 'fate',
  Bounty: 'bounty',
} as const;
export type DeckName = (typeof DeckName)[keyof typeof DeckName];
export declare namespace DeckName {
  type Fate = 'fate';
  type Bounty = 'bounty';
}

export const CardDeck = {
  Fate: 'fate',
  Bounty: 'bounty',
} as const;
export type CardDeck = (typeof CardDeck)[keyof typeof CardDeck];
export declare namespace CardDeck {
  type Fate = 'fate';
  type Bounty = 'bounty';
}

export const CardEffectKind = {
  Collect: 'collect',
  Pay: 'pay',
  MoveTo: 'move-to',
  MoveSteps: 'move-steps',
  GoToJail: 'go-to-jail',
  JailFree: 'jail-free',
  CollectFromEach: 'collect-from-each',
  PayEach: 'pay-each',
} as const;
export type CardEffectKind = (typeof CardEffectKind)[keyof typeof CardEffectKind];
export declare namespace CardEffectKind {
  type Collect = 'collect';
  type Pay = 'pay';
  type MoveTo = 'move-to';
  type MoveSteps = 'move-steps';
  type GoToJail = 'go-to-jail';
  type JailFree = 'jail-free';
  type CollectFromEach = 'collect-from-each';
  type PayEach = 'pay-each';
}

/**
 * Whether one browser is playing every seat, or each seat is its own device.
 *
 * On GameState rather than per-device, and that is a correctness point rather
 * than a convenience: every device has to agree. If a client decided this for
 * itself, one of them could declare itself hot-seat and take control of every
 * seat at the table.
 */
export const TableMode = {
  HotSeat: 'hot-seat',
  Online: 'online',
} as const;
export type TableMode = (typeof TableMode)[keyof typeof TableMode];
export declare namespace TableMode {
  type HotSeat = 'hot-seat';
  type Online = 'online';
}

export const GameCommandType = {
  CreateGame: 'createGame',
  RollTurnDice: 'rollTurnDice',
  BuyLandedAsset: 'buyLandedAsset',
  DeclineLandedAsset: 'declineLandedAsset',
  SubmitAuctionBid: 'submitAuctionBid',
  PassAuction: 'passAuction',
  PayJailFine: 'payJailFine',
  UseJailFreeCard: 'useJailFreeCard',
  AttemptJailRoll: 'attemptJailRoll',
  AcknowledgeCard: 'acknowledgeCard',
  SettleDebt: 'settleDebt',
  EndTurn: 'endTurn',
  BuildHouse: 'buildHouse',
  BuildHotel: 'buildHotel',
  SellHouse: 'sellHouse',
  SellHotel: 'sellHotel',
  ChooseBuildingSite: 'chooseBuildingSite',
  MortgageAsset: 'mortgageAsset',
  UnmortgageAsset: 'unmortgageAsset',
  ProposeTrade: 'proposeTrade',
  AcceptTrade: 'acceptTrade',
  RejectTrade: 'rejectTrade',
  ConfirmBankruptcy: 'confirmBankruptcy',
} as const;
export type GameCommandType = (typeof GameCommandType)[keyof typeof GameCommandType];
export declare namespace GameCommandType {
  type CreateGame = 'createGame';
  type RollTurnDice = 'rollTurnDice';
  type BuyLandedAsset = 'buyLandedAsset';
  type DeclineLandedAsset = 'declineLandedAsset';
  type SubmitAuctionBid = 'submitAuctionBid';
  type PassAuction = 'passAuction';
  type PayJailFine = 'payJailFine';
  type UseJailFreeCard = 'useJailFreeCard';
  type AttemptJailRoll = 'attemptJailRoll';
  type AcknowledgeCard = 'acknowledgeCard';
  type SettleDebt = 'settleDebt';
  type EndTurn = 'endTurn';
  type BuildHouse = 'buildHouse';
  type BuildHotel = 'buildHotel';
  type SellHouse = 'sellHouse';
  type SellHotel = 'sellHotel';
  type ChooseBuildingSite = 'chooseBuildingSite';
  type MortgageAsset = 'mortgageAsset';
  type UnmortgageAsset = 'unmortgageAsset';
  type ProposeTrade = 'proposeTrade';
  type AcceptTrade = 'acceptTrade';
  type RejectTrade = 'rejectTrade';
  type ConfirmBankruptcy = 'confirmBankruptcy';
}

/**
 * Which edge of the board a space sits on. Drives where its colour ribbon goes:
 * always the cell's short side, on the edge facing the board centre.
 */
export const BoardSide = {
  Bottom: 'bottom',
  Left: 'left',
  Top: 'top',
  Right: 'right',
} as const;
export type BoardSide = (typeof BoardSide)[keyof typeof BoardSide];
export declare namespace BoardSide {
  type Bottom = 'bottom';
  type Left = 'left';
  type Top = 'top';
  type Right = 'right';
}

/** Property-management actions offered on the action rail. */
export const PropertyAction = {
  Build: 'build',
  Sell: 'sell',
  Mortgage: 'mortgage',
  Redeem: 'redeem',
} as const;
export type PropertyAction = (typeof PropertyAction)[keyof typeof PropertyAction];
export declare namespace PropertyAction {
  type Build = 'build';
  type Sell = 'sell';
  type Mortgage = 'mortgage';
  type Redeem = 'redeem';
}

/** What a player receiving a mortgaged site in a trade elects to do about it. */
export const MortgageChoice = {
  /** Clear the mortgage now: mortgage value plus interest, and it comes free. */
  Redeem: 'redeem',
  /** Pay the interest only, and take it still mortgaged. */
  Keep: 'keep',
} as const;
export type MortgageChoice = (typeof MortgageChoice)[keyof typeof MortgageChoice];
export declare namespace MortgageChoice {
  type Redeem = 'redeem';
  type Keep = 'keep';
}

/**
 * Which way a token travelled to reach its space.
 *
 * Stated by every caller of `movePlayerTo` rather than defaulted, because two
 * readers depend on it and neither can work it out for itself: the GO salary is
 * only paid going forward, and the walking animation has to know which way round
 * the board to step. The wrap test `next < current` is true of every backward
 * move too, so position alone cannot tell them apart.
 */
export const MoveDirection = {
  Forward: 'forward',
  Backward: 'backward',
} as const;
export type MoveDirection = (typeof MoveDirection)[keyof typeof MoveDirection];
export declare namespace MoveDirection {
  type Forward = 'forward';
  type Backward = 'backward';
}

/**
 * What one line of an auction's ledger records.
 *
 * The ledger is the panel's narrative of a single auction, kept apart from the
 * game history: that is prose for players, this is structured so the panel can
 * name the bidder and wear their colour.
 */
export const AuctionLedgerKind = {
  /** The auction opening, at its start price. Belongs to no player. */
  Start: 'start',
  Bid: 'bid',
  Pass: 'pass',
} as const;
export type AuctionLedgerKind = (typeof AuctionLedgerKind)[keyof typeof AuctionLedgerKind];
export declare namespace AuctionLedgerKind {
  type Start = 'start';
  type Bid = 'bid';
  type Pass = 'pass';
}

/** What is being auctioned when the bank runs short of buildings. */
export const BuildingKind = {
  House: 'house',
  Hotel: 'hotel',
} as const;
export type BuildingKind = (typeof BuildingKind)[keyof typeof BuildingKind];
export declare namespace BuildingKind {
  type House = 'house';
  type Hotel = 'hotel';
}

/**
 * What happened, as far as feedback is concerned.
 *
 * Set by the engine where the thing happened rather than guessed from the
 * wording afterwards - the sentence is for players, not for parsing. It was
 * regex-matched from the message once, and rephrasing a line silently changed
 * its colour.
 *
 * **One classification, two readers**: the toast's colour and the sound. This
 * started as three tones for the colour alone; sound needs more distinctions,
 * and a second engine-set classification of the same event would be two
 * fallbacks for one value.
 */
export const GameEventCue = {
  /** Money in, from the bank. */
  Credit: 'credit',
  /** Money out, to the bank. */
  Debit: 'debit',
  /** Money to another player - landing on a site somebody owns. */
  Rent: 'rent',
  /** A site acquired, by buying it or winning it at auction. */
  Bought: 'bought',
  /** A house or a hotel going up. */
  Built: 'built',
  Jailed: 'jailed',
  /** A card drawn whose effect helps, and one whose effect hurts. */
  CardGood: 'card-good',
  CardBad: 'card-bad',
  Bankrupt: 'bankrupt',
  Won: 'won',
  /** Everything else. Nothing sounds, and the toast is plain. */
  None: 'none',
} as const;
export type GameEventCue = (typeof GameEventCue)[keyof typeof GameEventCue];
export declare namespace GameEventCue {
  type Credit = 'credit';
  type Debit = 'debit';
  type Rent = 'rent';
  type Bought = 'bought';
  type Built = 'built';
  type Jailed = 'jailed';
  type CardGood = 'card-good';
  type CardBad = 'card-bad';
  type Bankrupt = 'bankrupt';
  type Won = 'won';
  type None = 'none';
}
