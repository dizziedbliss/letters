import type { ScriptedRoll } from './scriptedRandomSource.interfaces';

import { SeededRandomSource, type RandomSource } from '../rules/rng';

/**
 * A dice source that rolls exactly what a test asks it to.
 *
 * `SeededRandomSource` is deterministic but not chooseable, so tests that needed a particular outcome
 * used to loop over seeds hunting for one. A roll is exactly two draws; each queued draw must fall in
 * the 1-6 range the engine asks for, so a script that drifts out of step with the engine's call order
 * fails loudly. Once the script runs out it falls through to a seeded source.
 */
export type { ScriptedRoll } from './scriptedRandomSource.interfaces';

export const scriptedRolls = (rolls: readonly ScriptedRoll[], fallbackSeed = 1): RandomSource => {
  const queue = rolls.flatMap((roll) => [roll.white[0], roll.white[1]]);
  const fallback = new SeededRandomSource(fallbackSeed);

  return {
    nextInt(minInclusive: number, maxInclusive: number): number {
      const value = queue.shift();
      if (value === undefined) {
        return fallback.nextInt(minInclusive, maxInclusive);
      }
      if (minInclusive !== 1 || maxInclusive !== 6) {
        throw new Error(
          `Scripted dice out of step: the engine asked for nextInt(${minInclusive}, ${maxInclusive}) but the script had a die of ${value} next.`
        );
      }
      return value;
    },
  };
};
