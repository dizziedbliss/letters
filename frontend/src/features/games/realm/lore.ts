// The dungeon master's voice. Lines are picked at random; {p} is the player, {t} the square,
// {g} an amount of gold, {o} the other player.

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w)\}/g, (_, k) => String(v[k] ?? ''));

const LINES = {
  opening: [
    'The tavern door creaks open. Two adventurers, one realm, and every coin in it up for grabs. Roll, and let fate decide who walks first.',
    'Candles gutter at the Crossroads Inn. The map is unrolled, the dice are warm. Whoever owns the realm by dawn owns the story.',
  ],
  roll: ['{p} shakes the bones of fate…', 'The dice leave {p}’s hand and clatter across the stone…', '{p} whispers to the dice and lets them fly.'],
  doubles: ['Doubles! The gods smile on {p}. Roll again.', 'Twin faces glare up from the stone. {p} moves again.'],
  land: ['{p} arrives at {t}.', 'The road brings {p} to {t}.', '{p} steps onto {t}, boots in the dust.'],
  buy: ['{p} slams {g} gp on the table. {t} flies their banner now.', 'A deed signed in candlewax: {t} belongs to {p}.'],
  pass: ['{p} leaves {t} to the crows. For now.', '{p} eyes {t}, then walks on.'],
  rent: ['{p} owes {o} {g} gp for trespassing on {t}.', 'Guards of {o} block the road at {t}. Toll: {g} gp.'],
  own: ['{p} rests on home soil at {t}.', 'Familiar banners. {p} is safe at {t}.'],
  tax: ['The crown’s collectors find {p}. {g} gp lighter.', 'A tithe of {g} gp, and the tax man doesn’t smile.'],
  start: ['{p} passes the Crossroads Inn and pockets {g} gp of wages.', 'The innkeeper tosses {p} a purse: {g} gp.'],
  rest: ['{p} warms their hands at the campfire. Nothing stirs.', 'A quiet night by the fire for {p}.', '{p} naps by the embers like a contented cat.'],
  seized: ['The Watch seizes {p}! Dragged down to the Dungeon in chains.', 'Halt! {p} is hauled to the Dungeon.'],
  dungeonVisit: ['{p} peers through the dungeon bars. Just visiting.', '{p} waves at the prisoners and strolls on.'],
  dungeonStay: ['{p} rattles the bars. No doubles, no freedom.', 'The lock holds. {p} sighs in the straw.'],
  dungeonOut: ['The lock gives! {p} escapes the Dungeon.', '{p} slips the shackles and runs.'],
  dungeonBail: ['{p} bribes the jailer with {g} gp and walks free.', 'Coins change hands in the dark. {p} is out.'],
  build: ['Stone on stone: a tower rises over {t}.', 'Masons toil through the night. {t} grows a tower.'],
  keep: ['A great keep crowns {t}. Rents will be ruinous.', 'Banners snap over the new keep at {t}.'],
  turn: ['The torch passes to {p}.', 'All eyes on {p}.'],
  broke: ['{p}’s coffers ring hollow…', 'The collectors circle. {p} must raise gold.'],
  win: [
    'The last candle gutters. The realm is {p}’s, every coin and cobblestone of it.',
    'Raise your mugs: {p} wins the tale of Gold and Glory.',
  ],
} as const;

export type LineKey = keyof typeof LINES;

// The same line twice running sounds like a stuck record, so remember what was said last.
const lastSaid: Partial<Record<LineKey, string>> = {};
export const line = (key: LineKey, v: Record<string, string | number> = {}) => {
  const pool: readonly string[] = LINES[key];
  const fresh = pool.length > 1 ? pool.filter((x) => x !== lastSaid[key]) : pool;
  const said = pick(fresh);
  lastSaid[key] = said;
  return fill(said, v);
};


import { CardDeck, CardEffectKind } from './engine/types/game.enums';
import type { DeckCard } from './engine/types/game.interfaces';

// The two decks. Every card is an engine card: what it says and what it does live together, so the
// text can never promise something the rules don't do. Tile numbers are board squares (see board.ts).
const fate = (id: string, title: string, description: string, effect: DeckCard['effect']): DeckCard => ({ id: `fate-${id}`, deck: CardDeck.Fate, title, description, effect });
const bounty = (id: string, title: string, description: string, effect: DeckCard['effect']): DeckCard => ({ id: `bounty-${id}`, deck: CardDeck.Bounty, title, description, effect });

export const FATE_CARDS: DeckCard[] = [
  fate('sprite', 'Sprite’s Gift', 'A giggling sprite drops a purse in your lap. Gain 50 gp.', { kind: CardEffectKind.Collect, amount: 50 }),
  fate('fireball', 'Fireball Backfires', 'Your eyebrows will grow back. The healer’s bill won’t. Pay 40 gp.', { kind: CardEffectKind.Pay, amount: 40 }),
  fate('misty', 'Misty Step', 'Teleport to the Crossroads Inn and collect your wages.', { kind: CardEffectKind.MoveTo, index: 0, collectGo: true }),
  fate('cutpurse', 'Cutpurse', 'The thieves’ guild says thank you. Pay 60 gp.', { kind: CardEffectKind.Pay, amount: 60 }),
  fate('arrested', 'Arrested!', 'Wrong face, wrong town. Go straight to the Dungeon.', { kind: CardEffectKind.GoToJail }),
  fate('toad', 'Polymorph Mishap', 'You spend three squares as a toad. Move back 3.', { kind: CardEffectKind.MoveSteps, steps: -3 }),
  fate('wyrm', 'Ride the Wyrm', 'A dragon owes you a favour. Fly to The Dragon’s Crown. Collect your wages if you pass the Inn.', { kind: CardEffectKind.MoveTo, index: 39, collectGo: true }),
  fate('raven', 'Raven Court Pardon', 'Keep this. It frees you from the Dungeon once.', { kind: CardEffectKind.JailFree }),
  fate('feast', 'A Round for the House', 'You buy the whole table a drink. Pay your companion 25 gp.', { kind: CardEffectKind.PayEach, amount: 25 }),
  fate('crystal', 'Crystal Windfall', 'A geode splits open on your doorstep. Gain 150 gp.', { kind: CardEffectKind.Collect, amount: 150 }),
  fate('fen', 'Lost in the Mist', 'The fen swallows the path. Wander to Fenlight Ferry. Collect your wages if you pass the Inn.', { kind: CardEffectKind.MoveTo, index: 6, collectGo: true }),
  fate('surge', 'Wild Surge', 'Raw magic crackles and coins rain down. Gain 100 gp.', { kind: CardEffectKind.Collect, amount: 100 }),
  fate('curse', 'Cursed Coin', 'It looked so shiny. Pay 100 gp to lift the curse.', { kind: CardEffectKind.Pay, amount: 100 }),
  fate('whisper', 'Dragon’s Whisper', 'A voice in your head says go. Advance to Crimson Citadel. Collect your wages if you pass the Inn.', { kind: CardEffectKind.MoveTo, index: 24, collectGo: true }),
  fate('song', 'Bard’s Song', 'Your ballad is a hit. Collect 20 gp from your companion.', { kind: CardEffectKind.CollectFromEach, amount: 20 }),
  fate('giant', 'Stone Giant’s Toll', 'He wants more than a riddle this time. Pay 150 gp.', { kind: CardEffectKind.Pay, amount: 150 }),
];

export const BOUNTY_CARDS: DeckCard[] = [
  bounty('wyvern', 'Wyvern Slain', 'The guild pays out for the wyvern’s head. Gain 100 gp.', { kind: CardEffectKind.Collect, amount: 100 }),
  bounty('brawl', 'Tavern Brawl', 'You broke three chairs and a bard. Pay 50 gp.', { kind: CardEffectKind.Pay, amount: 50 }),
  bounty('lich', 'A Lich’s Will', 'A distant undead uncle remembers you. Gain 100 gp.', { kind: CardEffectKind.Collect, amount: 100 }),
  bounty('dues', 'Party Dues', 'Your companion settles their share. Collect 50 gp from them.', { kind: CardEffectKind.CollectFromEach, amount: 50 }),
  bounty('writ', 'Writ of Pardon', 'Keep this. It frees you from the Dungeon once.', { kind: CardEffectKind.JailFree }),
  bounty('healer', 'Healer’s Fee', 'Potions aren’t free. Pay 50 gp.', { kind: CardEffectKind.Pay, amount: 50 }),
  bounty('board', 'The Bounty Board', 'A job back home pays well. Return to the Crossroads Inn and collect your wages.', { kind: CardEffectKind.MoveTo, index: 0, collectGo: true }),
  bounty('poach', 'Caught Poaching', 'The king’s deer were not yours to take. Go straight to the Dungeon.', { kind: CardEffectKind.GoToJail }),
  bounty('stipend', 'Guild Stipend', 'The guild’s quarterly stipend arrives early. Gain 200 gp.', { kind: CardEffectKind.Collect, amount: 200 }),
  bounty('armour', 'Armourer’s Bill', 'Dents cost extra. Pay 100 gp.', { kind: CardEffectKind.Pay, amount: 100 }),
  bounty('festival', 'Harvest Festival', 'You win the pie contest and everyone pays up. Collect 10 gp from your companion.', { kind: CardEffectKind.CollectFromEach, amount: 10 }),
  bounty('mule', 'Mule Trouble', 'The mule ate the map. Pay 75 gp.', { kind: CardEffectKind.Pay, amount: 75 }),
  bounty('map', 'Treasure Map', 'X marks a very specific spot. Gain 150 gp.', { kind: CardEffectKind.Collect, amount: 150 }),
  bounty('temple', 'Temple Tithe', 'The priests are persuasive. Pay 40 gp.', { kind: CardEffectKind.Pay, amount: 40 }),
  bounty('quest', 'Quest Reward', 'The village is very grateful. Gain 80 gp.', { kind: CardEffectKind.Collect, amount: 80 }),
  bounty('tab', 'Bard’s Tab', 'You promised to cover the next round. Pay your companion 25 gp.', { kind: CardEffectKind.PayEach, amount: 25 }),
];

/** The opening scene, read before the first throw. {a} and {b} are the two names. */
export const INTRO = [
  'Beyond the Crossroads Inn lies a realm with no ruler.',
  '{a}, the Arcane Wizard. {b}, the Shadow Rogue. Both swear they saw it first.',
  'Dice, deeds and debts will settle it. Watch for your name to glow.',
];
