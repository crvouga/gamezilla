/**
 * Puzzle file steps every game's features share, whichever context names
 * the file: the Games context's puzzle file and a game's own (chess's
 * Lichess file) save and stop the same way.
 */

import { expect } from 'bun:test';
import { Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { finishSavingChosenPuzzleFile } from './puzzle-file-actions';
import { inspectPuzzleImport } from './puzzle-import-ui';

When('{actor} saves the chosen file', async (w, actor: Actor) => {
  await w.s.apply(finishSavingChosenPuzzleFile, actor);
});
Then('this environment is not adding puzzles', async (w) => {
  expect((await inspectPuzzleImport(w.s)).status).not.toBe('adding');
});
