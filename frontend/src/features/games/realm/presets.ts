// The money settings offered before a tale begins.

import type { HouseRules } from './engine/types/game.interfaces';
import { DEFAULT_RULES } from './engine/rules/houseRules';

export const PRESETS: { name: string; note: string; rules: HouseRules }[] = [
  { name: 'Quick', note: 'Lean purses, a faster end', rules: { startingGold: 1000, wages: 100, bail: 50 } },
  { name: 'Classic', note: 'The usual', rules: DEFAULT_RULES },
  { name: 'Royal', note: 'Rich and long', rules: { startingGold: 3000, wages: 300, bail: 100 } },
];

export const CHOICES: { key: keyof HouseRules; label: string; values: number[] }[] = [
  { key: 'startingGold', label: 'Starting gold, each', values: [500, 1000, 1500, 2000, 3000] },
  { key: 'wages', label: 'Wages for passing the inn', values: [100, 200, 300, 400] },
  { key: 'bail', label: 'Bribe to leave the Dungeon', values: [25, 50, 100, 200] },
];

const KEY = 'realm-rules';

export const lastRules = (): HouseRules => {
  try {
    return { ...DEFAULT_RULES, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULT_RULES;
  }
};

export const rememberRules = (rules: HouseRules) => localStorage.setItem(KEY, JSON.stringify(rules));
