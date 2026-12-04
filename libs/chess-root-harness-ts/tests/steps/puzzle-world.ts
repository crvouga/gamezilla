import { openNamedChessPuzzle } from '@libs/chess-puzzle-harness-ts/chess-actions';
import { ingestChessPuzzleCsv } from '@libs/chess-puzzle-harness-ts/chess-puzzle-data';
import { readPuzzleBoardProbe } from '@libs/chess-puzzle-harness-ts/chess-puzzle-solve-ui';
import type { NamedPuzzle } from '@libs/chess-puzzle-harness-ts/puzzle-fixtures';
import type { StockedPuzzle } from '@libs/chess-puzzle-harness-ts/puzzle-pool-stock';
import {
  stockedPuzzleId,
  stockPuzzles,
} from '@libs/chess-puzzle-harness-ts/puzzle-pool-stock';
import { CHESS_GAME_ID } from '@libs/chess-root-harness-ts/chess-playable';
import type { PuzzleProbe } from '@libs/game-session-harness-ts/puzzle-probe';
import {
  readPuzzleOnBoard,
  readPuzzleProbe,
} from '@libs/game-session-harness-ts/puzzle-probe';
import { openGamePuzzles } from '@libs/game-session-harness-ts/puzzle-screen';
import {
  openPuzzleStatsPlace,
  showGamePuzzleStats,
} from '@libs/game-session-harness-ts/puzzle-stats-records';
import { ACTOR_IDS, type Actor } from '@libs/harness-ts/parameter-types';
import { backToTabs, focusActor } from '@libs/harness-ts/shell-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { recall, remember } from '@libs/harness-ts/spec-world';
import { createSpace } from '@libs/spaces-harness-ts/space-actions';
import { activeSpaceVisible } from '@libs/spaces-harness-ts/spaces-ui-reads';

export const SECOND_MS = 1_000;
export function lastMoveKey(actor: string): string {
  return `lastMove:${actor}`;
}

export const SETTLE_MS = 20_000;

export function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`expected ${what}`);
  }
  return value;
}

export function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isCount(value: unknown): value is number {
  return typeof value === 'number';
}

const ACTORS: readonly Actor[] = Object.values(ACTOR_IDS);

function isActor(value: unknown): value is Actor {
  return ACTORS.some((actor) => actor === value);
}

export function isNamedPuzzle(value: unknown): value is NamedPuzzle {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'theme' in value &&
    typeof value.theme === 'string' &&
    'csv' in value &&
    isTextOrNull(value.csv)
  );
}

function checkedValue<T>(
  value: unknown,
  key: string,
  isValue: (value: unknown) => value is T
): T {
  if (!isValue(value)) throw new Error(`"${key}" holds an unexpected value`);
  return value;
}

export function recalled<T>(
  w: HarnessWorld,
  key: string,
  isValue: (value: unknown) => value is T
): T {
  return checkedValue(recall(w, key), key, isValue);
}

export function recalledOr<T>(
  w: HarnessWorld,
  key: string,
  fallback: T,
  isValue: (value: unknown) => value is T
): T {
  return w.memo.has(key)
    ? checkedValue(w.memo.get(key), key, isValue)
    : fallback;
}

const currentKey = (actor: Actor) => `puzzle:${actor}`;
const previousKey = (actor: Actor) => `previousPuzzle:${actor}`;
const LAST_PLAYER = 'lastPlayer';

export async function activePuzzle(
  w: HarnessWorld,
  actor: Actor
): Promise<string> {
  return required(
    await w.s.read(readPuzzleOnBoard, actor),
    `a puzzle on ${actor}'s board`
  );
}

export async function trackPuzzle(
  w: HarnessWorld,
  actor: Actor
): Promise<string> {
  const id = await activePuzzle(w, actor);
  remember(
    w,
    previousKey(actor),
    recalledOr(w, currentKey(actor), null, isTextOrNull)
  );
  remember(w, currentKey(actor), id);
  remember(w, LAST_PLAYER, actor);
  return id;
}

export function currentPuzzle(w: HarnessWorld, actor: Actor): string {
  return recalled(w, currentKey(actor), isText);
}

export function previousPuzzle(w: HarnessWorld, actor: Actor): string | null {
  return recalledOr(w, previousKey(actor), null, isTextOrNull);
}

export function lastPlayer(w: HarnessWorld): Actor {
  return recalled(w, LAST_PLAYER, isActor);
}

export async function enterPuzzles(
  w: HarnessWorld,
  actor: Actor
): Promise<string> {
  await w.s.apply(focusActor, actor);
  if (!(await w.s.read(activeSpaceVisible, actor))) {
    await w.s.apply(backToTabs, actor);
    await w.s.apply(createSpace, actor);
  }
  await w.s.apply(openGamePuzzles, actor, CHESS_GAME_ID);
  return trackPuzzle(w, actor);
}

export async function ensureOnPuzzle(
  w: HarnessWorld,
  actor: Actor
): Promise<void> {
  if (!w.memo.has(currentKey(actor))) await enterPuzzles(w, actor);
}

export async function servedPuzzle(
  w: HarnessWorld,
  device: string,
  pred: (debug: PuzzleProbe) => boolean = () => true
): Promise<PuzzleProbe> {
  await w.s.apply(focusActor, device);
  return required(
    await w.s.until(async (surf) => readPuzzleProbe(surf, device), {
      maxMs: SETTLE_MS,
      pred: (debug) => debug?.status === 'solving' && pred(debug),
    }),
    `a puzzle on ${device}'s board`
  );
}

const STOCKED_COUNT = 'stockedPuzzleCount';

export async function stock(
  w: HarnessWorld,
  puzzles: readonly StockedPuzzle[]
): Promise<readonly string[]> {
  const first = recalledOr(w, STOCKED_COUNT, 0, isCount);
  await w.s.apply(stockPuzzles, puzzles, first);
  remember(w, STOCKED_COUNT, first + puzzles.length);
  return puzzles.map((_, i) => stockedPuzzleId(first + i));
}

const boardBeforeKey = (actor: Actor) => `boardBefore:${actor}`;

export async function rememberBoard(
  w: HarnessWorld,
  actor: Actor
): Promise<void> {
  const probe = required(
    await w.s.read(readPuzzleBoardProbe, actor),
    `${actor}'s board`
  );
  remember(w, boardBeforeKey(actor), probe.fen);
}

export function boardBefore(w: HarnessWorld, actor: Actor): string {
  return recalled(w, boardBeforeKey(actor), isText);
}

export async function waitSolverToMove(
  w: HarnessWorld,
  actor: Actor
): Promise<void> {
  await w.s.until(async (surf) => readPuzzleBoardProbe(surf, actor), {
    maxMs: SETTLE_MS,
    pred: (probe) => probe?.interactive === true,
  });
}

export async function enterNamedPuzzle(
  w: HarnessWorld,
  actor: Actor,
  puzzle: NamedPuzzle
): Promise<void> {
  if (puzzle.csv !== null) await w.s.apply(ingestChessPuzzleCsv, puzzle.csv);
  await enterPuzzles(w, actor);
  await w.s.apply(openNamedChessPuzzle, actor, puzzle.id);
  await trackPuzzle(w, actor);
}

export async function ensureStatsOpen(
  w: HarnessWorld,
  device: string
): Promise<void> {
  await w.s.apply(focusActor, device);
  await w.s.apply(showGamePuzzleStats, device, CHESS_GAME_ID);
}

export async function ensureGameLogOpen(
  w: HarnessWorld,
  device: string
): Promise<void> {
  await ensureStatsOpen(w, device);
  await w.s.apply(openPuzzleStatsPlace, device, 'log');
}

export function uciOf(move: string): string {
  const match = /^([a-h][1-8])-([a-h][1-8])$/.exec(move);
  if (match === null) throw new Error(`not a move: ${move} (expected e2-e4)`);
  return `${match[1] ?? ''}${match[2] ?? ''}`;
}

const PROMOTION_PIECES = new Map<string, 'q' | 'r' | 'b' | 'n'>([
  ['queen', 'q'],
  ['rook', 'r'],
  ['bishop', 'b'],
  ['knight', 'n'],
]);

export function promotionPiece(name: string): 'q' | 'r' | 'b' | 'n' {
  const piece = PROMOTION_PIECES.get(name);
  if (piece === undefined) {
    throw new Error(
      `cannot promote to a ${name} (queen, rook, bishop, knight)`
    );
  }
  return piece;
}

export function sideOf(name: string): 'w' | 'b' {
  if (name === 'White') return 'w';
  if (name === 'Black') return 'b';
  throw new Error(`not a side: ${name} (White or Black)`);
}
