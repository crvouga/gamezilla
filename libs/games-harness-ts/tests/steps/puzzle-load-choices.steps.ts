import { expect } from 'bun:test';
import {
  advanceCatalogueLoad,
  failCatalogueLoad,
  finishCatalogueLoad,
} from '@libs/game-session-harness-ts/catalogue-load';
import {
  askToStopPuzzleLoading,
  awaitStoppingPuzzleLoading,
  cancelStoppingPuzzleLoading,
  confirmStoppingPuzzleLoading,
  controlStoppingPuzzleLoading,
  leavePuzzleLoading,
  readStopPuzzleChoice,
} from '@libs/game-session-harness-ts/puzzle-file-actions';
import { preparePuzzleImport } from '@libs/game-session-harness-ts/puzzle-import-setup';
import { inspectPuzzleImport } from '@libs/game-session-harness-ts/puzzle-import-ui';
import { preparePuzzleStopChoice } from '@libs/game-session-harness-ts/puzzle-stop-choice';
import { failStoppingPuzzleLoading } from '@libs/game-session-harness-ts/puzzle-stop-failure';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';

async function confirming(w: HarnessWorld, actor: Actor) {
  await w.s.apply(preparePuzzleImport);
  await w.s.apply(advanceCatalogueLoad);
  await w.s.apply(askToStopPuzzleLoading, actor);
}
Given('{actor} is being asked to confirm stopping adding puzzles', confirming);
Given(
  '{actor} has confirmed stopping and the stop has not finished',
  async (w, actor: Actor) => {
    await confirming(w, actor);
    await w.s.apply(controlStoppingPuzzleLoading, 'hold', actor);
    await w.s.apply(confirmStoppingPuzzleLoading, actor);
    // regression: puzzle-stop-read-before-slow-loading
    await w.s.apply(awaitStoppingPuzzleLoading, actor);
  }
);
Given(
  'adding puzzles finished while {actor} was being asked to confirm stopping',
  async (w, actor: Actor) => {
    await confirming(w, actor);
    await w.s.apply(finishCatalogueLoad);
  }
);
When('{actor} asks to stop adding puzzles', (w, actor: Actor) =>
  w.s.apply(askToStopPuzzleLoading, actor)
);
When('{actor} decides not to stop adding puzzles', (w, actor: Actor) =>
  w.s.apply(cancelStoppingPuzzleLoading, actor)
);
When('{actor} confirms stopping adding puzzles', (w, actor: Actor) =>
  w.s.apply(confirmStoppingPuzzleLoading, actor)
);
When('stopping adding puzzles finishes', (w) =>
  w.s.apply(controlStoppingPuzzleLoading, null)
);
When('stopping adding puzzles fails', async (w) => {
  await w.s.apply(failStoppingPuzzleLoading);
  await w.s.apply(confirmStoppingPuzzleLoading);
});
When('{actor} asks to stop saving the puzzle file', (w, actor: Actor) =>
  w.s.apply(askToStopPuzzleLoading, actor)
);
When('{actor} decides not to stop the puzzle file save', (w, actor: Actor) =>
  w.s.apply(cancelStoppingPuzzleLoading, actor)
);
When('{actor} confirms stopping the puzzle file save', (w, actor: Actor) =>
  w.s.apply(confirmStoppingPuzzleLoading, actor)
);
Then(
  '{actor} is asked to confirm stopping adding puzzles',
  async (w, actor: Actor) => {
    expect(await w.s.read(readStopPuzzleChoice, actor)).toMatchObject({
      confirming: true,
    });
  }
);
Then(
  '{actor} is not asked to confirm stopping adding puzzles',
  async (w, actor: Actor) => {
    expect(await w.s.read(readStopPuzzleChoice, actor)).toMatchObject({
      confirming: false,
    });
  }
);
Then(
  '{actor} is told adding puzzles is being stopped',
  async (w, actor: Actor) => {
    expect(await w.s.read(readStopPuzzleChoice, actor)).toMatchObject({
      stopping: true,
    });
  }
);
Then(
  '{actor} is not offered to confirm stopping adding puzzles again',
  async (w, actor: Actor) => {
    expect(await w.s.read(readStopPuzzleChoice, actor)).toMatchObject({
      confirmEnabled: false,
    });
  }
);
Then(
  '{actor} is told adding puzzles could not be stopped and why',
  async (w, actor: Actor) => {
    expect(await w.s.read(readStopPuzzleChoice, actor)).toMatchObject({
      failed: true,
      text: expect.stringContaining('Unknown operation'),
    });
  }
);
Then(
  '{actor} is offered to confirm stopping adding puzzles again',
  async (w, actor: Actor) => {
    expect(await w.s.read(readStopPuzzleChoice, actor)).toMatchObject({
      failed: true,
    });
  }
);
Then(
  '{actor} sees that this environment finished adding puzzles',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleImport(w.s, actor)).toMatchObject({
      status: 'finished',
    });
  }
);
Given('{actor} has left adding puzzles', (w, actor: Actor) =>
  w.s.apply(leavePuzzleLoading, actor)
);

Given(
  'adding puzzles failed while {actor} was being asked to confirm stopping',
  async (w, actor: Actor) => {
    await confirming(w, actor);
    await w.s.apply(failCatalogueLoad);
  }
);

Given('{actor} could not stop an ongoing addition', async (w) => {
  await w.s.apply(preparePuzzleStopChoice, 'failed', true);
});
Given('{actor} has a successful stop confirmation', async (w, actor: Actor) => {
  await w.s.apply(preparePuzzleStopChoice, 'stopping', true);
  await w.s.apply(controlStoppingPuzzleLoading, null, actor);
});
