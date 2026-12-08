import {
  GameEventCue,
  GameStatus,
  PendingDecisionType,
  TurnPhase,
} from '../../types/game.enums';
import type { GameState } from '../../types/game.interfaces';
import type { RandomSource } from '../rng';
import { appendEvents, createEvent, getPlayerById } from './state.utils';

/**
 * Whose turn it is, and what happens between turns.
 *
 * Two things here are easy to get wrong and are stated once so nothing else has
 * to remember them:
 *
 * resumeTurnAfterDecision restores the phase from `doublesCount`, not from
 * `canRollAgain` - resolveCurrentSpace sets that false whenever a decision
 * blocks the turn, so reading it back would silently eat a player's extra roll.
 *
 * Any command that answers a decision goes through this rather than restating
 * the phase rules.
 */

/**
 * The next seat that is still in the game.
 *
 * Rotation used to advance by one and wrap, which was harmless only because
 * nobody could go bankrupt. Falls back to the current seat when everyone else is
 * out - the caller is then looking at a finished game.
 */
export const nextActivePlayerIndex = (state: GameState): number => {
  for (let step = 1; step <= state.playerOrder.length; step += 1) {
    const candidate = (state.activePlayerIndex + step) % state.playerOrder.length;
    if (!state.players[state.playerOrder[candidate]].isBankrupt) {
      return candidate;
    }
  }
  return state.activePlayerIndex;
};

export const advanceToNextTurn = (state: GameState): GameState => {
  const nextIndex = nextActivePlayerIndex(state);
  const nextPlayerId = state.playerOrder[nextIndex];
  const nextPlayer = getPlayerById(state, nextPlayerId);

  return {
    ...state,
    activePlayerIndex: nextIndex,
    turnNumber: state.turnNumber + 1,
    pendingDecision: nextPlayer.inJail
      ? { type: PendingDecisionType.JailChoice, playerId: nextPlayer.id }
      : { type: PendingDecisionType.None },
    turn: {
      phase: nextPlayer.inJail ? TurnPhase.AwaitDecision : TurnPhase.AwaitRoll,
      doublesCount: 0,
      lastRoll: null,
      lastRollId: null,
      canRollAgain: false,
      reason: nextPlayer.inJail
        ? `${nextPlayer.name} must choose how to leave the Dungeon.`
        : null,
    },
  };
};

export const resumeTurnAfterDecision = (
  state: GameState,
  _randomSource: RandomSource
): GameState => {
  const advanced = state;
  const canRollAgain = advanced.turn.doublesCount > 0;

  return {
    ...advanced,
    turn: {
      ...advanced.turn,
      phase: canRollAgain ? TurnPhase.AwaitExtraRollOrEnd : TurnPhase.TurnComplete,
      canRollAgain,
      reason: null,
    },
  };
};

/**
 * Ends the game when only one player is left standing.
 *
 * Called after a bankruptcy, the only way a player leaves. Setting the status
 * is what stops further commands - ensureGameNotFinished already rejects
 * everything once the game is no longer in progress.
 */
export const concludeIfWon = (state: GameState): GameState => {
  const survivors = state.playerOrder.filter(
    (playerId) => !state.players[playerId].isBankrupt
  );
  if (survivors.length !== 1) {
    return state;
  }

  const winner = getPlayerById(state, survivors[0]);
  return appendEvents(
    {
      ...state,
      status: GameStatus.Completed,
      winnerPlayerId: winner.id,
      pendingDecision: { type: PendingDecisionType.GameOver },
      turn: { ...state.turn, phase: TurnPhase.TurnComplete, canRollAgain: false },
    },
    [createEvent(state.turnNumber, `${winner.name} won the game.`, GameEventCue.Won)]
  );
};

export const ensureGameNotFinished = (state: GameState) => {
  if (state.status !== GameStatus.InProgress) {
    throw new Error('This game is already complete.');
  }
};
