/**
 * Chess's puzzle file is a Lichess file: saving one, and refusing a file
 * that is not one. Adding puzzles from any game's file is the Games
 * context's (`@libs/games-harness-ts` puzzle file steps).
 */

import { expect } from 'bun:test';
import { CHESS_GAME_ID } from '@libs/chess-root-harness-ts/chess-playable';
import { joinPuzzleTeam } from '@libs/game-session-harness-ts/catalogue-load';
import { finishSavingChosenPuzzleFile } from '@libs/game-session-harness-ts/puzzle-file-actions';
import { prepareChosenPuzzleFile } from '@libs/game-session-harness-ts/puzzle-file-setup';
import {
  followPuzzleImport,
  inspectPuzzleImport,
  untilPuzzleImport,
} from '@libs/game-session-harness-ts/puzzle-import-ui';
import { openLoaderPlace } from '@libs/game-session-harness-ts/puzzle-loader-places';
import {
  inspectPuzzleSource,
  readPuzzleSource,
} from '@libs/game-session-harness-ts/puzzle-source-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';

Given(
  '{actor} is on the team for this environment',
  async (w, actor: Actor) => {
    await w.s.apply(signInWithGoogle, actor);
    await w.s.apply(joinPuzzleTeam, actor);
    await w.s.apply(followPuzzleImport, actor, CHESS_GAME_ID);
    await untilPuzzleImport(w.s, actor, {
      pred: (view) => !view.denied,
      maxMs: 15000,
    });
  }
);
Given('{actor} has chosen the first Lichess file', (w, actor: Actor) =>
  w.s.apply(prepareChosenPuzzleFile, false, actor)
);
Given(
  '{actor} has chosen a file that is not a Lichess file',
  (w, actor: Actor) => w.s.apply(prepareChosenPuzzleFile, true, actor)
);
When('{actor} saves the chosen file', (w, actor: Actor) =>
  w.s.apply(finishSavingChosenPuzzleFile, actor)
);
Then(
  '{actor} is offered to add puzzles from the saved Lichess file',
  async (w, actor: Actor) => {
    // Adding puzzles is the hub's command: wait for it there, then look
    // over both places.
    await w.s.apply(openLoaderPlace, actor, 'load');
    await w.s.until((s) => readPuzzleSource(s, actor), {
      pred: (source) => source.startOffered,
      maxMs: 15000,
    });
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saved: true,
      startOffered: true,
    });
  }
);
Then('this environment is not adding puzzles', async (w) => {
  expect((await inspectPuzzleImport(w.s)).status).not.toBe('adding');
});
Then(
  '{actor} is told the file could not be saved and why',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saveFailed: true,
      saveError: expect.stringContaining('Lichess'),
    });
  }
);
Then('{actor} is offered to choose a Lichess file', async (w, actor: Actor) => {
  expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
    chooseEnabled: true,
  });
});
