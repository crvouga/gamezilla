import { present } from '@pkgs/assert-root-shared-ts/present';
import { validateSokobanDefinition } from './sokoban-definition';
import { writeSokobanNotation } from './sokoban-notation';
import {
  applySokobanMove,
  decodeSokobanAction,
  initialSokobanPosition,
  sokobanComplete,
} from './sokoban-position';
import { solveSokobanByPushes } from './sokoban-push-solver';
import { boardFromRows } from './sokoban-rows';

export type BoxobanLevel = {
  readonly number: number;
  readonly rows: readonly string[];
};

export type SolvedBoxobanLevel = {
  readonly number: number;
  readonly board: string;
  readonly solution: string;
  readonly pushes: number;
};

const LEVEL_SIZE = 10;
const LEVEL_ROW = /^[# $.@*+]{10}$/u;

export function parseBoxobanFile(text: string): BoxobanLevel[] {
  const levels: BoxobanLevel[] = [];
  let current: { number: number; rows: string[] } | null = null;
  for (const [index, line] of text.split('\n').entries()) {
    const header = /^;\s*(\d+)\s*$/u.exec(line);
    if (header) {
      if (current) levels.push(finish(current));
      current = { number: Number(header[1]), rows: [] };
    } else if (line.trim() === '') {
      continue;
    } else if (current && LEVEL_ROW.test(line)) {
      current.rows.push(line);
    } else {
      throw new Error(`Boxoban file line ${index + 1} is not part of a level`);
    }
  }
  if (current) levels.push(finish(current));
  return levels;
}

function finish(level: { number: number; rows: string[] }): BoxobanLevel {
  if (level.rows.length !== LEVEL_SIZE)
    throw new Error(`Boxoban level ${level.number} does not have ten rows`);
  return level;
}

export function boxobanNotation(level: BoxobanLevel): string | null {
  const board = boardFromRows(level.rows);
  if (!board.valid) return null;
  const notation = writeSokobanNotation({ board: board.value, extensions: [] });
  return validateSokobanDefinition(notation).valid ? notation : null;
}

export function sokobanSolutionWins(
  definition: string,
  moves: string
): boolean {
  const board = validateSokobanDefinition(definition);
  if (!board.valid) return false;
  const start = initialSokobanPosition(board.value);
  if (!start.valid) return false;
  let position = start.value;
  for (const move of moves) {
    const direction = decodeSokobanAction(move);
    if (!direction.valid) return false;
    const next = applySokobanMove(board.value, position, direction.value);
    if (!next.valid) return false;
    position = next.value;
  }
  return sokobanComplete(board.value, position);
}

export type BoxobanScan = {
  readonly pool: number;

  readonly examine: number;

  readonly maxExpansions: number;
};

export type BoxobanScanResult = {
  readonly solved: readonly SolvedBoxobanLevel[];
  readonly examined: number;
  readonly skipped: number;
};

export function scanBoxobanLevels(
  levels: readonly BoxobanLevel[],
  taken: ReadonlySet<string>,
  scan: BoxobanScan
): BoxobanScanResult {
  const solved: SolvedBoxobanLevel[] = [];
  const seen = new Set(taken);
  let examined = 0;
  for (const level of levels) {
    if (solved.length >= scan.pool || examined >= scan.examine) break;
    examined += 1;
    const board = boxobanNotation(level);
    if (board === null || seen.has(board)) continue;
    seen.add(board);
    const decoded = validateSokobanDefinition(board);
    if (!decoded.valid) continue;
    const result = solveSokobanByPushes(decoded.value, {
      maxExpansions: scan.maxExpansions,
    });
    if (
      result.status === 'solved' &&
      result.pushes > 0 &&
      sokobanSolutionWins(board, result.moves)
    )
      solved.push({
        number: level.number,
        board,
        solution: result.moves,
        pushes: result.pushes,
      });
  }
  return { solved, examined, skipped: examined - solved.length };
}

export function spreadEvenly<T>(ranked: readonly T[], count: number): T[] {
  if (count >= ranked.length) return [...ranked];
  return Array.from({ length: count }, (_, index) =>
    present(
      ranked[Math.floor((index * ranked.length) / count)],
      'ranked[Math.floor((index * ranked.length) / count)]'
    )
  );
}

export function byDifficulty(
  a: SolvedBoxobanLevel,
  b: SolvedBoxobanLevel
): number {
  return (
    a.pushes - b.pushes ||
    a.solution.length - b.solution.length ||
    a.number - b.number
  );
}
