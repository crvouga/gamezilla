import { GAME_PLATFORM_NAMESPACE } from '@libs/game-matchmaking-shared-ts/durable-names';
import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { GAME_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import { parseRecommendations } from './recommendations';

export const PUZZLE_PLAY_STATUS = {
  idle: 'idle',
  solving: 'solving',
  wrong: 'wrong',
  solved: 'solved',
  revealed: 'revealed',
  skipped: 'skipped',
  invalid: 'invalid',
} as const;

export type PuzzlePlayStatus =
  (typeof PUZZLE_PLAY_STATUS)[keyof typeof PUZZLE_PLAY_STATUS];

const ALL_STATUSES: ReadonlySet<string> = new Set<string>(
  Object.values(PUZZLE_PLAY_STATUS)
);

function readStatus(v: unknown): PuzzlePlayStatus {
  if (typeof v === 'string' && ALL_STATUSES.has(v)) {
    return v as PuzzlePlayStatus;
  }
  return PUZZLE_PLAY_STATUS.idle;
}

function readNullableNonEmptyString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

function readString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function readNonNegativeInteger(v: unknown): number {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return v;
  return 0;
}

function readSolverSide(v: unknown): GameSide {
  return isSide(v) ? v : 'white';
}

function readNullableNonNegativeInteger(v: unknown): number | null {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return v;
  return null;
}

const playNs = createAttrNamespace(GAME_PLATFORM_NAMESPACE, 'puzzle', 'play');

export const PuzzlePlayAttr = {
  puzzleId: playNs.textOrNull('puzzle-id', readNullableNonEmptyString),
  hostIdentity: playNs.textOrNull('host-identity', readNullableNonEmptyString),
  startedAtMs: playNs.integerOrNull(
    'started-at-ms',
    readNullableNonNegativeInteger
  ),
  endedAtMs: playNs.integerOrNull(
    'ended-at-ms',
    readNullableNonNegativeInteger
  ),
  position: playNs.text('fen', readString),
  line: playNs.text('moves', readString),
  status: playNs.enum(
    'status',
    [
      PUZZLE_PLAY_STATUS.idle,
      PUZZLE_PLAY_STATUS.solving,
      PUZZLE_PLAY_STATUS.wrong,
      PUZZLE_PLAY_STATUS.solved,
      PUZZLE_PLAY_STATUS.revealed,
      PUZZLE_PLAY_STATUS.skipped,
      PUZZLE_PLAY_STATUS.invalid,
    ] as const,
    readStatus
  ),
  solveIdx: playNs.integer('solve-idx', readNonNegativeInteger),
  furthestSolveIdx: playNs.integer(
    'furthest-solve-idx',
    readNonNegativeInteger
  ),
  displayPosition: playNs.textOrNull('display-fen', readNullableNonEmptyString),
  solverSide: playNs.enum('orientation', GAME_SIDES, readSolverSide),
  layoutKey: playNs.integer('layout-key', readNonNegativeInteger),
  wrongAction: playNs.textOrNull('wrong-uci', readNullableNonEmptyString),
  wrongMark: playNs.textOrNull('wrong-to-square', readNullableNonEmptyString),
  hintFrom: playNs.textOrNull(
    'expected-from-square',
    readNullableNonEmptyString
  ),
  hintTo: playNs.textOrNull('expected-to-square', readNullableNonEmptyString),
  solutionRevealed: playNs.integer('solution-revealed', (v) =>
    typeof v === 'number' && Number.isInteger(v) && v > 0 ? 1 : 0
  ),
  recommendations: playNs.json('recommendations', parseRecommendations),
} as const;

export function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

export function isNullOrNonEmptyString(v: unknown): v is string | null {
  return v === null || isNonEmptyString(v);
}

export function isNonNegativeInteger(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

export function isNullOrNonNegativeInteger(v: unknown): v is number | null {
  return v === null || isNonNegativeInteger(v);
}

export function isSide(v: unknown): v is GameSide {
  return GAME_SIDES.some((side) => side === v);
}

export function isStatus(v: unknown): v is PuzzlePlayStatus {
  return typeof v === 'string' && ALL_STATUSES.has(v);
}
