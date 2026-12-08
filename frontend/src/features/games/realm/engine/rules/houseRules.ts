import { JAIL_FINE, PASS_GO_AMOUNT, STARTING_CASH } from '../constants/game.constants';
import type { GameState, HouseRules } from '../types/game.interfaces';

export const DEFAULT_RULES: HouseRules = { startingGold: STARTING_CASH, wages: PASS_GO_AMOUNT, bail: JAIL_FINE };

export const rulesOf = (state: GameState): HouseRules => state.rules ?? DEFAULT_RULES;
