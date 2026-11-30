import {
  advanceCatalogueLoad,
  failCatalogueLoad,
  finishCatalogueLoad,
} from '@libs/game-session-harness-ts/catalogue-load';
import {
  controlPuzzleFileSave,
  finishSavingChosenPuzzleFile,
  leavePuzzleLoading,
} from '@libs/game-session-harness-ts/puzzle-file-actions';
import {
  prepareChosenPuzzleFile,
  prepareSavingPuzzleFile,
} from '@libs/game-session-harness-ts/puzzle-file-setup';
import { preparePuzzleImport } from '@libs/game-session-harness-ts/puzzle-import-setup';
import { Given } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';

Given(
  'adding puzzles finished while {actor} was away',
  async (w, actor: Actor) => {
    await w.s.apply(preparePuzzleImport);
    await w.s.apply(leavePuzzleLoading, actor);
    await w.s.apply(finishCatalogueLoad);
  }
);
Given(
  'adding puzzles failed while {actor} was away',
  async (w, actor: Actor) => {
    await w.s.apply(preparePuzzleImport);
    await w.s.apply(advanceCatalogueLoad);
    await w.s.apply(leavePuzzleLoading, actor);
    await w.s.apply(failCatalogueLoad);
  }
);
Given(
  '{actor} left before the first puzzle file finished saving',
  async (w, actor: Actor) => {
    await w.s.apply(prepareSavingPuzzleFile, actor);
    await w.s.apply(leavePuzzleLoading, actor);
    await w.s.apply(controlPuzzleFileSave, null, actor);
  }
);
Given(
  '{actor} has left after the puzzle file finished saving',
  async (w, actor: Actor) => {
    await w.s.apply(prepareChosenPuzzleFile, false, actor);
    await w.s.apply(finishSavingChosenPuzzleFile, actor);
    await w.s.apply(leavePuzzleLoading, actor);
  }
);
