import { actorPage } from '@libs/harness-ts/actor-page';
import { expect } from 'bun:test';
import {
  readLocalPuzzleStartLedger,
  sleepUntilNextUtcDay,
  useUpPuzzleStartsToday,
} from '@libs/game-session-harness-ts/puzzle-allowance';
import { solveKnownPuzzle } from '@libs/game-session-harness-ts/puzzle-moves';
import { readPuzzleOnBoard } from '@libs/game-session-harness-ts/puzzle-probe';
import {
  moveOnToNextPuzzle,
  moveOnWithoutWaiting,
} from '@libs/game-session-harness-ts/puzzle-screen';
import {
  isPuzzleLimitShown,
  isPuzzleLimitSignInOffered,
  readPuzzleStartsLeft,
} from '@libs/game-session-harness-ts/puzzle-screen-observations';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { focusActor } from '@libs/harness-ts/shell-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import {
  enterUnnamedPuzzle,
  focusPuzzle,
  puzzleGameId,
  SECOND_MS,
  SETTLE_MS,
  trackPuzzle,
} from './puzzle-world';

const GUEST_DAILY_PUZZLE_STARTS = 20;

async function afterStartsToday(
  w: HarnessWorld,
  actor: Actor,
  starts: number
): Promise<void> {
  await enterUnnamedPuzzle(w, actor);
  await w.s.apply(useUpPuzzleStartsToday, actor, starts);
}

async function playedToday(
  w: HarnessWorld,
  actor: Actor,
  starts: number
): Promise<void> {
  await afterStartsToday(w, actor, starts);
  await w.s.apply(solveKnownPuzzle, actor, puzzleGameId(w));
}

Given(
  '{actor} is a guest who has played {int} puzzles today',
  async (w, actor: Actor, played: number) => {
    await playedToday(w, actor, played);
  }
);

Given(
  '{actor} has played {int} puzzles today',
  async (w, actor: Actor, played: number) => {
    await playedToday(w, actor, played);
  }
);

Given(
  "{actor} is a guest who reached today's puzzle limit while solving a puzzle",
  async (w, actor: Actor) => {
    await afterStartsToday(w, actor, GUEST_DAILY_PUZZLE_STARTS);
  }
);

Given(
  "{actor} is a guest who has finished today's last allowed puzzle",
  async (w, actor: Actor) => {
    await playedToday(w, actor, GUEST_DAILY_PUZZLE_STARTS);
  }
);

Given(
  "{actor} is a guest who has been shown today's puzzle limit",
  async (w, actor: Actor) => {
    await playedToday(w, actor, GUEST_DAILY_PUZZLE_STARTS);
    await w.s.apply(moveOnWithoutWaiting, actor);
    await w.s.until((surf) => isPuzzleLimitShown(surf, actor), {
      maxMs: SETTLE_MS,
    });
  }
);

Given(
  '{actor} has solved the twentieth puzzle of the day',
  async (w, actor: Actor) => {
    await w.s.apply(focusActor, actor);
    await w.s.apply(moveOnToNextPuzzle, actor);
    await trackPuzzle(w, actor);
    const starts = await w.s.read(readLocalPuzzleStartLedger, actor);
    expect(starts.length).toBe(GUEST_DAILY_PUZZLE_STARTS);
    await w.s.apply(solveKnownPuzzle, actor, puzzleGameId(w));
  }
);

When('{actor} asks for another puzzle', async (w, actor: Actor) => {
  await w.s.apply(focusActor, actor);
  await w.s.apply(moveOnWithoutWaiting, actor);
});

Given('the next day has begun', async (w) => {
  await w.s.apply(sleepUntilNextUtcDay);
});

Then(
  '{actor} has a puzzle on the board within {int} seconds',
  async (w, actor: Actor, seconds: number) => {
    await w.s.apply(focusActor, actor);
    await w.s.until(async (surf) => {const id=await readPuzzleOnBoard(surf,actor); if(!id) console.log('DEBUGBOARD', (await actorPage(surf,actor)).textContent?.slice(-800)); return id}, {
      maxMs: seconds * SECOND_MS,
      pred: (id) => id !== null,
    });
    await trackPuzzle(w, actor);
  }
);

Then('{actor} is not shown the puzzle limit', async (w, actor: Actor) => {
  await focusPuzzle(w, actor);
  expect(await w.s.read(isPuzzleLimitShown, actor)).toBe(false);
});

Then(
  "{actor} is told no new puzzle can start because today's allowance is used within {int} seconds",
  async (w, actor: Actor, seconds: number) => {
    await w.s.apply(focusActor, actor);
    await w.s.until((surf) => isPuzzleLimitShown(surf, actor), {
      maxMs: seconds * SECOND_MS,
    });
  }
);

Then(
  '{actor} is invited to sign in for more puzzles',
  async (w, actor: Actor) => {
    expect(await w.s.read(isPuzzleLimitSignInOffered, actor)).toBe(true);
  }
);

Then(
  '{actor} can read that {int} rated puzzles remain today',
  async (w, actor: Actor, remaining: number) => {
    await w.s.apply(focusActor, actor);
    const shown = await w.s.until((s) => readPuzzleStartsLeft(s, actor), {
      pred: (value) => value === remaining,
      maxMs: SETTLE_MS,
    });
    expect(shown).toBe(remaining);
  }
);
