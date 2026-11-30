import {
  finishGamePuzzleAsAppCloses,
  finishGamePuzzleBy,
  finishGamePuzzleOnTwoDevices,
} from '@libs/game-session-harness-ts/puzzle-finishes';
import { viewGamePuzzleStatsOnReturn } from '@libs/game-session-harness-ts/puzzle-result-recovery';
import { Given, When } from '@libs/harness-ts/define';
import type { Actor, PuzzleFinishName } from '@libs/harness-ts/parameter-types';
import { cutConnection, otherDevice } from '@libs/harness-ts/platform';
import { returnToOwnSpace } from '@libs/spaces-harness-ts/space-actions';
import { ensureOnPuzzle, focusPuzzle, puzzleGameId } from './puzzle-world';

function otherFinish(first: PuzzleFinishName): PuzzleFinishName {
  return first === 'clean' ? 'wrongRetrySolve' : 'clean';
}

Given(
  '{actor} has finished the puzzle offline by {finish}',
  async (w, actor: Actor, finish: PuzzleFinishName) => {
    await ensureOnPuzzle(w, actor);
    await cutConnection(w, actor);
    await focusPuzzle(w, actor);
    await w.s.apply(finishGamePuzzleBy, actor, puzzleGameId(w), finish);
  }
);

When(
  "{actor}'s attempt finishes on two devices with {competingFinish} counted first",
  async (w, actor: Actor, first: PuzzleFinishName) => {
    await ensureOnPuzzle(w, actor);
    await w.s.apply(finishGamePuzzleOnTwoDevices, {
      actor,
      other: otherDevice(actor),
      gameId: puzzleGameId(w),
      first,
      second: otherFinish(first),
      reconnectOther: true,
    });
  }
);

Given(
  "{actor}'s {competingFinish} result was counted before the other device's {competingFinish} result",
  async (
    w,
    actor: Actor,
    first: PuzzleFinishName,
    second: PuzzleFinishName
  ) => {
    await ensureOnPuzzle(w, actor);
    await w.s.apply(finishGamePuzzleOnTwoDevices, {
      actor,
      other: otherDevice(actor),
      gameId: puzzleGameId(w),
      first,
      second,
      reconnectOther: false,
    });
  }
);

Given(
  '{actor} has finished the puzzle by {finish} as the app closes',
  async (w, actor: Actor, finish: PuzzleFinishName) => {
    await ensureOnPuzzle(w, actor);
    await focusPuzzle(w, actor);
    await w.s.apply(
      finishGamePuzzleAsAppCloses,
      actor,
      puzzleGameId(w),
      finish
    );
  }
);

Given('{actor} has returned to their space', async (w, actor: Actor) => {
  await w.s.apply(returnToOwnSpace, actor);
});

Given(
  '{actor} is viewing their puzzle stats offline',
  async (w, actor: Actor) => {
    await cutConnection(w, actor);
    await w.s.apply(viewGamePuzzleStatsOnReturn, actor, puzzleGameId(w));
  }
);
