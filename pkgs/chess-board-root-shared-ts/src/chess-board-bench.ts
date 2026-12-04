import { ChessGame } from '@pkgs/chess-board-core-shared-ts/game';
import { isSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';
import { parseUci } from '@pkgs/chess-rules-shared-ts/uci';

export const BOARD_PERF_BUDGETS = {
  mountScriptingMs: 5,
  inpMs: 50,
  longTaskMs: 50,
} as const;

export type SyncMeasure = {
  readonly totalMs: number;
  readonly meanMs: number;
  readonly maxMs: number;
};

export function measureSync(
  fn: () => void,
  iterations: number,
  now: () => number
): SyncMeasure {
  const n = Math.max(0, Math.floor(iterations));
  if (n === 0) return { totalMs: 0, meanMs: 0, maxMs: 0 };
  let totalMs = 0;
  let maxMs = 0;
  for (let i = 0; i < n; i++) {
    const t0 = now();
    fn();
    const dt = now() - t0;
    totalMs += dt;
    if (dt > maxMs) maxMs = dt;
  }
  return { totalMs, meanMs: totalMs / n, maxMs };
}

const FIXED_UCI: readonly string[] = [
  'e2e4',
  'e7e5',
  'g1f3',
  'b8c6',
  'f1c4',
  'g8f6',
  'd2d3',
  'f8c5',
  'c2c3',
  'd7d6',
  'b1d2',
  'a7a6',
  'a2a4',
  'c8g4',
  'h2h3',
  'g4h5',
  'e1g1',
  'e8g8',
  'b2b4',
  'c5b6',
  'a4a5',
  'b6a7',
  'd1b3',
  'd8d7',
];

function tryApplyUci(game: ChessGame, uci: string): boolean {
  const parsed = parseUci(uci);
  if (parsed === null) return false;
  if (!isSquare(parsed.from) || !isSquare(parsed.to)) return false;
  const from: Square = parsed.from;
  const to: Square = parsed.to;
  const result = game.tryMove({
    from,
    to,
    ...(parsed.promotion !== undefined ? { promotion: parsed.promotion } : {}),
  });
  return result.ok;
}

function advanceFixedLine(game: ChessGame, index: number): number {
  const uci = FIXED_UCI.at(index);
  if (uci !== undefined && tryApplyUci(game, uci)) return index + 1;
  game.reset();
  return 0;
}

export function generatePlyFens(count: number): string[] {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return [];
  const game = new ChessGame();
  const out: string[] = [];
  let next = 0;
  for (let produced = 0; produced < n; produced++) {
    out.push(game.getSnapshot().fen);
    if (produced + 1 < n) next = advanceFixedLine(game, next);
  }
  return out;
}
