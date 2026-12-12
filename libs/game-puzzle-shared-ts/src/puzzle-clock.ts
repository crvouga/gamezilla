import type { PuzzlePlayStatus } from './play-attr';
import { PUZZLE_PLAY_STATUS } from './play-attr';

export function isPuzzleClockRunning(
  status: PuzzlePlayStatus | 'loading'
): boolean {
  return (
    status === PUZZLE_PLAY_STATUS.solving || status === PUZZLE_PLAY_STATUS.wrong
  );
}

export function puzzleElapsedMs(args: {
  readonly startedAtMs: number | null;
  readonly endedAtMs: number | null;
  readonly nowMs: number;
}): number | null {
  const { startedAtMs, endedAtMs } = args;
  if (startedAtMs === null) return null;
  const end = endedAtMs ?? args.nowMs;
  return Math.max(0, Math.trunc(end - startedAtMs));
}

export type PuzzleClockStretch = {
  readonly bankedMs: number;
  readonly sinceMs: number;
};

export function puzzleSpentMs(
  stretch: PuzzleClockStretch,
  nowMs: number
): number {
  return stretch.bankedMs + Math.max(0, Math.trunc(nowMs - stretch.sinceMs));
}

export function puzzleRestingElapsedMs(args: {
  readonly spentMs: number | undefined;
  readonly startedAtMs: number | null;
  readonly endedAtMs: number | null;
}): number | null {
  const { startedAtMs, endedAtMs } = args;
  if (startedAtMs === null) return null;
  if (args.spentMs !== undefined) return args.spentMs;
  if (endedAtMs === null) return 0;
  return puzzleElapsedMs({ startedAtMs, endedAtMs, nowMs: endedAtMs });
}

export function wholeSecondsMs(elapsedMs: number): number {
  return Math.floor(Math.max(0, elapsedMs) / 1000) * 1000;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatPuzzleClock(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}:${pad2(totalSeconds % 60)}`;
}
