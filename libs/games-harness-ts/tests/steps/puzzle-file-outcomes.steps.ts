import { expect } from 'bun:test';
import { readStopPuzzleChoice } from '@libs/game-session-harness-ts/puzzle-file-actions';
import {
  readOtherPuzzleSource,
  refreshOtherPuzzleSource,
} from '@libs/game-session-harness-ts/puzzle-import-environments';
import {
  inspectPuzzleSource,
  SAVED_PUZZLE_FILE_NAME,
} from '@libs/game-session-harness-ts/puzzle-source-ui';
import { Then } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { SEEN_FILE } from './puzzle-file-world';

Then(
  '{actor} is told the saved puzzle file is being checked',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      checking: true,
      needsFile: false,
    });
  }
);
Then('{actor} is not offered to add puzzles', async (w, actor: Actor) => {
  expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
    startOffered: false,
  });
});
Then(
  '{actor} is told the saved puzzle file could not be checked',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      checkFailed: true,
    });
  }
);
Then(
  '{actor} is offered to check for the saved puzzle file again',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      checkAgainOffered: true,
    });
  }
);
Then(
  '{actor} is told a connection is needed to check for the saved puzzle file',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      offline: true,
    });
  }
);
Then('{actor} is not shown the saved puzzle file', async (w, actor: Actor) => {
  expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
    saved: false,
  });
});
Then(
  '{actor} is not offered to save a puzzle file',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saveEnabled: false,
    });
  }
);
Then(
  '{actor} is offered to save the chosen puzzle file',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saveEnabled: true,
    });
  }
);
Then(
  '{actor} is not offered to save a puzzle file without choosing one',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saveEnabled: false,
    });
  }
);
Then(
  '{actor} can see that the puzzle file is being saved',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saving: true,
      progressVisible: true,
    });
  }
);
Then(
  '{actor} is not offered to choose another puzzle file',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      chooseEnabled: false,
    });
  }
);
Then('{actor} is offered to choose a puzzle file', async (w, actor: Actor) => {
  expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
    chooseEnabled: true,
  });
});
Then(
  '{actor} is told the file could not be saved and why',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saveFailed: true,
      saveError: expect.any(String),
    });
  }
);

Then(
  '{actor} is told saving the puzzle file stopped',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saving: false,
      saveError: expect.stringContaining('Saving stopped'),
    });
  }
);
Then(
  '{actor} is told the puzzle file could not finish saving without a connection',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saving: false,
      offline: true,
      saveFailed: true,
    });
  }
);
Then(
  '{actor} still sees the same saved puzzle file',
  async (w, actor: Actor) => {
    const seen = w.memo.get(SEEN_FILE);
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saved: true,
      filename:
        seen === undefined
          ? expect.stringContaining(SAVED_PUZZLE_FILE_NAME)
          : seen,
    });
  }
);
Then(
  '{actor} is offered the puzzle file already saved by the team',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      saved: true,
      filename: expect.stringContaining(SAVED_PUZZLE_FILE_NAME),
      startOffered: true,
    });
  }
);
Then(
  "the other environment's saved puzzle file has not been replaced",
  async (w) => {
    await w.s.apply(refreshOtherPuzzleSource);
    expect(await w.s.read(readOtherPuzzleSource)).toMatchObject({
      saved: true,
      filename: expect.stringContaining(SAVED_PUZZLE_FILE_NAME),
    });
  }
);
Then(
  'the other environment does not offer the unfinished puzzle file',
  async (w) => {
    await w.s.apply(refreshOtherPuzzleSource);
    expect(await w.s.read(readOtherPuzzleSource)).toMatchObject({
      saved: false,
      needsFile: true,
    });
  }
);
Then('the other environment is not adding puzzles', async (w) => {
  await w.s.apply(refreshOtherPuzzleSource);
  expect(await w.s.read(readOtherPuzzleSource)).toMatchObject({
    startOffered: false,
  });
});
Then(
  '{actor} is asked to confirm stopping the puzzle file save',
  async (w, actor: Actor) => {
    expect(await w.s.read(readStopPuzzleChoice, actor)).toMatchObject({
      confirming: true,
    });
  }
);
Then(
  '{actor} is not asked to confirm stopping the puzzle file save',
  async (w, actor: Actor) => {
    expect(await w.s.read(readStopPuzzleChoice, actor)).toMatchObject({
      confirming: false,
    });
  }
);

Then(
  '{actor} is not offered to check for the saved puzzle file again',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleSource(w.s, actor)).toMatchObject({
      checkAgainEnabled: false,
    });
  }
);
