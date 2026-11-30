import { expect } from 'bun:test';
import {
  askToLeaveAddingPuzzles,
  cancelLeavingAddingPuzzles,
  confirmLeavingAddingPuzzles,
  prepareChoosingPuzzleFileDeparture,
  readPuzzleFileDeparture,
} from '@libs/game-session-harness-ts/puzzle-file-departure';
import { followPuzzleImport } from '@libs/game-session-harness-ts/puzzle-import-ui';
import { inspectPuzzleSource } from '@libs/game-session-harness-ts/puzzle-source-ui';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';

Given(
  '{actor} is choosing whether to leave while saving a puzzle file',
  (w, actor: Actor) => w.s.apply(prepareChoosingPuzzleFileDeparture, actor)
);
When('{actor} asks to leave adding puzzles', (w, actor: Actor) =>
  w.s.apply(askToLeaveAddingPuzzles, actor)
);
When('{actor} decides not to leave adding puzzles', (w, actor: Actor) =>
  w.s.apply(cancelLeavingAddingPuzzles, actor)
);
When('{actor} confirms leaving adding puzzles', (w, actor: Actor) =>
  w.s.apply(confirmLeavingAddingPuzzles, actor)
);

Then(
  '{actor} is asked to confirm leaving because the puzzle file is still being saved',
  async (w, actor: Actor) => {
    expect(await w.s.read(readPuzzleFileDeparture, actor)).toMatchObject({
      followingAddingPuzzles: true,
      leavingAddingPuzzles: true,
      savingPuzzleFile: true,
    });
  }
);
Then(
  '{actor} is not asked to confirm leaving adding puzzles',
  async (w, actor: Actor) => {
    expect(await w.s.read(readPuzzleFileDeparture, actor)).toMatchObject({
      leavingAddingPuzzles: false,
    });
  }
);
Then('{actor} is out of adding puzzles', async (w, actor: Actor) => {
  expect(await w.s.read(readPuzzleFileDeparture, actor)).toMatchObject({
    followingAddingPuzzles: false,
    leavingAddingPuzzles: false,
    savingPuzzleFile: false,
  });
});
Then('the team can still add puzzles from the saved puzzle file', async (w) => {
  await w.s.apply(followPuzzleImport, 'alice');
  expect(await inspectPuzzleSource(w.s, 'alice')).toMatchObject({
    saved: true,
    startOffered: true,
  });
});
