import { expect } from 'bun:test';
import { rulesTrail } from '@libs/game-session-harness-ts/game-puzzle-trails';
import type { PuzzleFixture } from '@libs/game-session-harness-ts/known-puzzles';
import { startUnnamedPuzzle } from '@libs/game-session-harness-ts/puzzle-allowance';
import { chosenFeedTheme } from '@libs/game-session-harness-ts/puzzle-feed-choices';
import {
  openPuzzleLink,
  puzzleLinkTo,
} from '@libs/game-session-harness-ts/puzzle-link';
import {
  knownPuzzle,
  theKnownPuzzle,
} from '@libs/game-session-harness-ts/puzzle-moves';
import type { PoolPuzzle } from '@libs/game-session-harness-ts/puzzle-pool';
import {
  puzzleNamespaceOfGame,
  readCataloguePuzzle,
  stockKnownPuzzle,
  writeKnownPuzzlePool,
} from '@libs/game-session-harness-ts/puzzle-pool';
import {
  readPuzzleBoardPosition,
  readPuzzleOnBoard,
  readPuzzleProbe,
} from '@libs/game-session-harness-ts/puzzle-probe';
import { readCataloguePuzzles } from '@libs/game-session-harness-ts/puzzle-records';
import {
  goBackToGamePuzzles,
  openGamePuzzles,
  openGamePuzzlesNoWait,
} from '@libs/game-session-harness-ts/puzzle-screen';
import { isPuzzleScreenShown } from '@libs/game-session-harness-ts/puzzle-screen-observations';
import { readPuzzleSoundsPlayed } from '@libs/game-session-harness-ts/puzzle-sounds';
import {
  isPuzzleStatsShown,
  leaveGamePuzzleStats,
  openPuzzleStatsPlace,
  readStatsPuzzleRating,
  showGamePuzzleStats,
} from '@libs/game-session-harness-ts/puzzle-stats-records';
import { returnToTabs, signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { accountIdOf } from '@libs/harness-ts/identity';
import { otherDevice } from '@libs/harness-ts/platform';
import { backToTabs, focusActor } from '@libs/harness-ts/shell-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import {
  createSpace,
  reopenSpaceLink,
} from '@libs/spaces-harness-ts/space-actions';
import {
  activeSpaceVisible,
  readSpaceLink,
} from '@libs/spaces-harness-ts/spaces-ui-reads';
import { turnGameOf } from './game-world';
import { memoNumber, memoString, memoStrings } from './memo-values';

export const SECOND_MS = 1_000;
export const SETTLE_MS = 20_000;

export const puzzlePositionBeforeReviewKey = (actor: string): string =>
  `puzzle-position-before-review:${actor}`;

export function puzzleGameId(w: HarnessWorld): string {
  return turnGameOf(w).shared.id;
}

export async function withAccount(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  if ((await w.s.read(accountIdOf, actor)) !== null) return;
  await w.s.apply(signInWithGoogle, actor);
  await w.s.apply(returnToTabs, actor);
}

export function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined)
    throw new Error(`expected ${what}`);
  return value;
}

const currentKey = (actor: string) => `puzzle:${actor}`;
const previousKey = (actor: string) => `puzzle-before:${actor}`;
const LAST_PLAYER = 'puzzle-last-player';

export function playsPuzzles(w: HarnessWorld, actor: string): boolean {
  return w.memo.has(currentKey(actor));
}

export async function trackPuzzle(
  w: HarnessWorld,
  actor: string
): Promise<string> {
  const id = required(
    await w.s.read(readPuzzleOnBoard, actor),
    `a puzzle on ${actor}'s board`
  );
  const current = w.memo.get(currentKey(actor));
  if (current !== id) w.memo.set(previousKey(actor), current ?? null);
  w.memo.set(currentKey(actor), id);
  w.memo.set(LAST_PLAYER, actor);
  return id;
}

export function lastPuzzlePlayer(w: HarnessWorld): string {
  return required(memoString(w.memo.get(LAST_PLAYER)), 'someone on a puzzle');
}

export function currentPuzzle(w: HarnessWorld, actor: string): string {
  return required(
    memoString(w.memo.get(currentKey(actor))),
    `a puzzle ${actor} is on`
  );
}

export function previousPuzzle(w: HarnessWorld, actor: string): string {
  return required(
    memoString(w.memo.get(previousKey(actor))),
    `a puzzle ${actor} was on before`
  );
}

export function puzzleOn(w: HarnessWorld, actor: string): PuzzleFixture {
  return knownPuzzle(turnGameOf(w), currentPuzzle(w, actor));
}

export function lineOf(
  w: HarnessWorld,
  fixture: PuzzleFixture
): readonly string[] {
  return rulesTrail(turnGameOf(w).shared.turnGame.rules, fixture.record);
}

export function writtenAs(w: HarnessWorld, label: string): string {
  const notation = turnGameOf(w).client.puzzles?.notation;
  const first = notation?.choices[0];
  return notation === undefined || first === undefined
    ? label
    : notation.format(label, first);
}

async function intoSpace(w: HarnessWorld, actor: string): Promise<void> {
  await w.s.apply(focusActor, actor);
  if (!(await w.s.read(activeSpaceVisible, actor))) {
    await w.s.apply(backToTabs, actor);
    await w.s.apply(createSpace, actor);
  }
}

export async function enterPuzzles(
  w: HarnessWorld,
  actor: string
): Promise<string> {
  await intoSpace(w, actor);
  await w.s.apply(openGamePuzzles, actor, puzzleGameId(w));
  return trackPuzzle(w, actor);
}

export async function enterUnnamedPuzzle(
  w: HarnessWorld,
  actor: string
): Promise<string> {
  await intoSpace(w, actor);
  await w.s.apply(startUnnamedPuzzle, actor, puzzleGameId(w));
  return trackPuzzle(w, actor);
}

export async function openPuzzles(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await intoSpace(w, actor);
  await w.s.apply(openGamePuzzlesNoWait, actor, puzzleGameId(w));
}

export async function ensureOnPuzzle(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  if (!playsPuzzles(w, actor)) await enterPuzzles(w, actor);
}

export async function enterFixturePuzzle(
  w: HarnessWorld,
  actor: string,
  fixture: PuzzleFixture
): Promise<void> {
  const { id, rating } = fixture.record;
  await w.s.apply(stockKnownPuzzle, puzzleGameId(w), id);
  await w.s.apply(focusActor, actor);
  await w.s.apply(openPuzzleLink, actor, puzzleLinkTo(id));
  await w.s.until(
    async (surf) => {
      if ((await readPuzzleOnBoard(surf, actor)) !== id) return false;
      const probe = await readPuzzleProbe(surf, actor);
      return probe?.interactive === true && probe.puzzleRating === rating;
    },
    { maxMs: SETTLE_MS }
  );
  await trackPuzzle(w, actor);
}

export async function enterKnownPuzzle(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await enterFixturePuzzle(w, actor, theKnownPuzzle(turnGameOf(w)));
}

export async function focusPuzzle(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await w.s.apply(focusActor, actor);
  if (await w.s.read(isPuzzleScreenShown, actor)) return;
  if (await w.s.read(isPuzzleStatsShown, actor))
    await w.s.apply(leaveGamePuzzleStats, actor);
  if (!(await w.s.read(activeSpaceVisible, actor))) {
    await openPuzzles(w, actor);
    return;
  }
  await w.s.apply(goBackToGamePuzzles, actor);
}

export async function ratingOf(
  w: HarnessWorld,
  actor: string
): Promise<number> {
  await focusStats(w, actor);
  return required(
    await w.s.until((surf) => readStatsPuzzleRating(surf, actor), {
      maxMs: SETTLE_MS,
      pred: (shown) => shown !== null,
    }),
    `${actor}'s puzzle rating`
  );
}

export async function focusStats(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await w.s.apply(focusActor, actor);
  await w.s.apply(showGamePuzzleStats, actor, puzzleGameId(w));
}

export async function focusGameLog(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await focusStats(w, actor);
  await w.s.apply(openPuzzleStatsPlace, actor, 'log');
}

export async function focusRatingTrend(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await focusStats(w, actor);
  await w.s.apply(openPuzzleStatsPlace, actor, 'trend');
}

const boardBeforeKey = (actor: string) => `puzzle-board-before:${actor}`;

export async function rememberBoard(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  w.memo.set(
    boardBeforeKey(actor),
    required(await w.s.read(readPuzzleBoardPosition, actor), `${actor}'s board`)
  );
}

export function boardBefore(w: HarnessWorld, actor: string): string {
  return required(
    memoString(w.memo.get(boardBeforeKey(actor))),
    `${actor}'s board before`
  );
}

export async function solverToMove(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await focusPuzzle(w, actor);
  const probe = await w.s.until((surf) => readPuzzleProbe(surf, actor), {
    maxMs: SETTLE_MS,
    pred: (seen) => seen?.interactive === true,
  });
  expect(probe?.status).toBe('solving');
}

export async function boardTakesNoMove(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await focusPuzzle(w, actor);
  expect((await w.s.read(readPuzzleProbe, actor))?.interactive).toBe(false);
}

export const failedPuzzlesKey = (actor: string) => `puzzle-failed:${actor}`;

export function feedTheme(w: HarnessWorld): string {
  return chosenFeedTheme(turnGameOf(w));
}

export async function writePool(
  w: HarnessWorld,
  pool: readonly PoolPuzzle[]
): Promise<void> {
  await w.s.apply(writeKnownPuzzlePool, puzzleGameId(w), pool);
}

export async function poolIds(w: HarnessWorld): Promise<readonly string[]> {
  return w.s.read(readCataloguePuzzles, puzzleNamespaceOfGame(turnGameOf(w)));
}

export function themesWith(
  themes: readonly string[],
  theme: string,
  included: boolean
): readonly string[] {
  const others = themes.filter((candidate) => candidate !== theme);
  return included ? [theme, ...others] : others;
}

const themedKey = 'puzzle-pool:themed';

export function rememberThemed(w: HarnessWorld, ids: readonly string[]): void {
  w.memo.set(themedKey, ids);
}

export function themedPuzzles(w: HarnessWorld): readonly string[] {
  return required(memoStrings(w.memo.get(themedKey)), 'a pool with the theme');
}

export async function enterKnownPuzzleRated(
  w: HarnessWorld,
  actor: string,
  rating: number
): Promise<void> {
  const game = turnGameOf(w);
  const fixture = [
    ...(game.fixtures.puzzles ?? []),
    ...(game.fixtures.morePuzzles ?? []),
  ].find(({ record }) => record.rating === rating);
  if (fixture === undefined)
    throw new Error(`${game.label} has no puzzle rated ${String(rating)}`);
  await enterFixturePuzzle(w, actor, fixture);
}

export async function servedPuzzle(
  w: HarnessWorld,
  device: string,
  pred: (id: string) => boolean = () => true
): Promise<string> {
  await focusPuzzle(w, device);
  await w.s.until(
    async (surf) => ({
      id: await readPuzzleOnBoard(surf, device),
      probe: await readPuzzleProbe(surf, device),
    }),
    {
      maxMs: SETTLE_MS,
      pred: (seen) =>
        seen.id !== null && seen.probe?.status === 'solving' && pred(seen.id),
    }
  );
  return trackPuzzle(w, device);
}

export async function ownRatingOf(
  w: HarnessWorld,
  puzzleId: string
): Promise<number> {
  return required(
    await w.s.read(readCataloguePuzzle, puzzleId),
    `${puzzleId} in the pool`
  ).rating;
}

export async function otherDevicePuzzles(
  w: HarnessWorld,
  actor: string
): Promise<string> {
  const device = otherDevice(actor);
  const link = required(await w.s.read(readSpaceLink, actor), 'a space');
  await w.s.apply(reopenSpaceLink, device, link);
  await w.s.apply(openGamePuzzlesNoWait, device, puzzleGameId(w));
  return device;
}

const heardKey = (actor: string) => `puzzle-sounds-heard:${actor}`;

export async function noteSoundsSoFar(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  w.memo.set(
    heardKey(actor),
    (await w.s.read(readPuzzleSoundsPlayed, actor, puzzleGameId(w))).length
  );
}

export function soundsNoted(w: HarnessWorld, actor: string): number {
  return required(
    memoNumber(w.memo.get(heardKey(actor))),
    `a note of what ${actor} had heard`
  );
}
