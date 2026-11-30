/**
 * Puzzles the team added from the game's puzzle file reaching a solver:
 * broken ones never do.
 */

import { expect } from 'bun:test';
import {
  addPuzzlesInPlaceOfPool,
  passThroughPuzzleFeed,
  readAddedGoodPuzzles,
  readPuzzleFeedPass,
} from '@libs/game-session-harness-ts/puzzle-file-feed';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { puzzleGameId } from './puzzle-world';

Given('the team has added seven puzzles, five of them broken', (w) =>
  w.s.apply(addPuzzlesInPlaceOfPool, puzzleGameId(w), 2, 5)
);
When('{actor} plays through every puzzle the feed offers', (w, actor: Actor) =>
  w.s.apply(passThroughPuzzleFeed, actor)
);
Then(
  'none of the broken puzzles was served to {actor}',
  async (w, actor: Actor) => {
    const served = await w.s.read(readPuzzleFeedPass, actor);
    const good = await w.s.read(readAddedGoodPuzzles);
    expect(served.length).toBeGreaterThan(0);
    expect(served.filter((id) => !good.includes(id))).toEqual([]);
  }
);
