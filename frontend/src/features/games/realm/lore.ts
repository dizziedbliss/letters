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
  start: ['{p} passes the Crossroads Inn and pockets {g} gp of wages.'],
  rest: ['{p} warms their hands at the campfire. Nothing stirs.'],
  seized: ['The Watch seizes {p}! Dragged down to the Dungeon in chains.', 'Halt! {p} is hauled to the Dungeon.'],
  dungeonVisit: ['{p} peers through the dungeon bars. Just visiting.'],
  dungeonStay: ['{p} rattles the bars. No doubles, no freedom.'],
  dungeonOut: ['The lock gives! {p} escapes the Dungeon.', '{p} slips the shackles and runs.'],
  dungeonBail: ['{p} bribes the jailer with 50 gp and walks free.'],
  build: ['Stone on stone: a tower rises over {t}.', 'Masons toil through the night. {t} grows a tower.'],
  keep: ['A great keep crowns {t}. Rents will be ruinous.'],
  turn: ['The torch passes to {p}.', 'All eyes on {p}.'],
  broke: ['{p}’s coffers ring hollow…'],
} as const;

export type LineKey = keyof typeof LINES;
export const line = (key: LineKey, v: Record<string, string | number> = {}) => fill(pick(LINES[key]), v);

export type CardEffect =
  | { kind: 'gain'; gold: number }
  | { kind: 'pay'; gold: number }
  | { kind: 'goto'; to: number }
  | { kind: 'back'; steps: number }
  | { kind: 'dungeon' }
  | { kind: 'fromOther'; gold: number }
  | { kind: 'freeCard' };

export interface LoreCard {
  deck: 'fate' | 'bounty';
  title: string;
  text: string;
  effect: CardEffect;
}

export const FATE: LoreCard[] = [
  { deck: 'fate', title: 'Sprite’s Gift', text: 'A giggling sprite drops a purse in your lap. Gain 50 gp.', effect: { kind: 'gain', gold: 50 } },
  { deck: 'fate', title: 'Fireball Backfires', text: 'Your eyebrows will grow back. The healer’s bill won’t. Pay 40 gp.', effect: { kind: 'pay', gold: 40 } },
  { deck: 'fate', title: 'Misty Step', text: 'Teleport to the Crossroads Inn and collect 200 gp.', effect: { kind: 'goto', to: 0 } },
  { deck: 'fate', title: 'Cutpurse', text: 'The thieves’ guild says thank you. Pay 60 gp.', effect: { kind: 'pay', gold: 60 } },
  { deck: 'fate', title: 'Arrested!', text: 'Wrong face, wrong town. Go straight to the Dungeon.', effect: { kind: 'dungeon' } },
  { deck: 'fate', title: 'Polymorph Mishap', text: 'You spend three squares as a toad. Move back 3.', effect: { kind: 'back', steps: 3 } },
  { deck: 'fate', title: 'Ride the Wyrm', text: 'A dragon owes you a favour. Fly to The Dragon’s Crown.', effect: { kind: 'goto', to: 39 } },
];

export const BOUNTY: LoreCard[] = [
  { deck: 'bounty', title: 'Wyvern Slain', text: 'The guild pays out for the wyvern’s head. Gain 100 gp.', effect: { kind: 'gain', gold: 100 } },
  { deck: 'bounty', title: 'Tavern Brawl', text: 'You broke three chairs and a bard. Pay 50 gp.', effect: { kind: 'pay', gold: 50 } },
  { deck: 'bounty', title: 'A Lich’s Will', text: 'A distant undead uncle remembers you. Gain 100 gp.', effect: { kind: 'gain', gold: 100 } },
  { deck: 'bounty', title: 'Party Dues', text: 'Your companion settles their share. Collect 50 gp from them.', effect: { kind: 'fromOther', gold: 50 } },
  { deck: 'bounty', title: 'Writ of Pardon', text: 'Keep this. It frees you from the Dungeon once.', effect: { kind: 'freeCard' } },
  { deck: 'bounty', title: 'Healer’s Fee', text: 'Potions aren’t free. Pay 50 gp.', effect: { kind: 'pay', gold: 50 } },
];

export const drawCard = (deck: 'fate' | 'bounty') => pick(deck === 'fate' ? FATE : BOUNTY);
