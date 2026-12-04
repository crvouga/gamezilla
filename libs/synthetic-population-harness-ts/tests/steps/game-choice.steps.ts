import { expect } from 'bun:test';
import { Given, Then, When } from '@libs/harness-ts/define';
import {
  givenSyntheticGameChoice,
  startSyntheticActivity,
  syntheticGameChoice,
} from '@libs/synthetic-population-harness-ts/game-choice-actions';
import { recalledText } from './recalled-text';

const NEXT_GAME = 'synthetic-population:next-game';

Given(
  'the Synthetic User {string} is ready to play {string}',
  async (w, name: string, game: string) => {
    await w.s.apply(givenSyntheticGameChoice, name);
    w.memo.set(NEXT_GAME, game);
  }
);
When('{string} starts its next activity', async (w, name: string) => {
  await w.s.apply(startSyntheticActivity, recalledText(w, NEXT_GAME), name);
});
Then(
  '{string} is looking for a multiplayer opponent for {string}',
  async (w, name: string, game: string) => {
    expect(await w.s.read(syntheticGameChoice, name)).toEqual({
      chosenGame: game,
      seekingOpponent: true,
    });
  }
);
