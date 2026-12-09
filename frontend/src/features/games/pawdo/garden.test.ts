import { describe, expect, it } from 'vitest';
import { buildCat, buildGarden } from './garden';

describe('the garden mesh', () => {
  // it is built on the phone when a game opens: too many corners and the screen freezes
  it('stays light enough to build quickly', () => {
    expect(buildGarden(true).attributes.position.count).toBeLessThan(110_000);
    expect(buildCat('#ff7462').attributes.position.count).toBeLessThan(12_000);
  });
});
