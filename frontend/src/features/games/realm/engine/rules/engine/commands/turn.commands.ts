import { DOUBLES_BEFORE_JAIL } from '../../../constants/game.constants';
import {
  GameCommandType,
  TurnPhase,
} from '../../../types/game.enums';
import { rollDie } from '../../rng';
import { advanceAndResolve, sendPlayerToJail } from '../movement.utils';
import { appendEvents, createEvent, createRollId, getActivePlayer } from '../state.utils';
import { advanceToNextTurn } from '../turn.utils';
import type { CommandHandlers } from './command.interfaces';

/**
 * Rolling, and ending a turn.
 *
 * The roll is the busiest command in the game: two dice decide doubles, and
 * three doubles in a row is the Dungeon.
 */

export const turnCommands: CommandHandlers = {
  [GameCommandType.RollTurnDice]: (state, _command, randomSource) => {
    let nextState = state;
    const activePlayer = getActivePlayer(nextState);
    if (activePlayer.inJail) {
      throw new Error(
        `${getActivePlayer(state).name} must choose how to leave the Dungeon first.`
      );
    }
    if (
      nextState.turn.phase !== TurnPhase.AwaitRoll &&
      nextState.turn.phase !== TurnPhase.AwaitExtraRollOrEnd
    ) {
      throw new Error('Rolling is not available right now.');
    }

    const dieOne = rollDie(randomSource);
    const dieTwo = rollDie(randomSource);
    const isDouble = dieOne === dieTwo;
    const nextDoublesCount = isDouble ? nextState.turn.doublesCount + 1 : 0;

    nextState = {
      ...nextState,
      turn: {
        phase: TurnPhase.ResolvingMovement,
        doublesCount: nextDoublesCount,
        lastRoll: [dieOne, dieTwo],
        lastRollId: createRollId(),
        canRollAgain: false,
        reason: null,
      },
    };
    nextState = appendEvents(nextState, [
      createEvent(
        nextState.turnNumber,
        `${activePlayer.name} rolled ${dieOne} and ${dieTwo}.`
      ),
    ]);

    if (nextDoublesCount === DOUBLES_BEFORE_JAIL) {
      nextState = sendPlayerToJail(
        nextState,
        activePlayer.id,
        'Rolled doubles three times'
      );
      return nextState;
    }

    nextState = advanceAndResolve(
      nextState,
      activePlayer.id,
      dieOne + dieTwo,
      isDouble
    );
    return nextState;
  },
  [GameCommandType.EndTurn]: (state, _command, _randomSource) => {
    let nextState = state;
    if (
      nextState.turn.phase !== TurnPhase.TurnComplete &&
      nextState.turn.phase !== TurnPhase.AwaitExtraRollOrEnd
    ) {
      throw new Error('Turn cannot be ended yet.');
    }
    if (nextState.turn.canRollAgain) {
      nextState = {
        ...nextState,
        turn: {
          ...nextState.turn,
          phase: TurnPhase.AwaitRoll,
          canRollAgain: false,
        },
      };
    } else {
      nextState = advanceToNextTurn(nextState);
    }
    return nextState;
  },
};
