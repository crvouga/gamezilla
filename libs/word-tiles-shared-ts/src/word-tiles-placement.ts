import { present } from '@pkgs/assert-root-shared-ts/present';
import type { PlacedLetter } from './word-tiles-action';
import {
  BOARD_SIZE,
  bonusSquareAt,
  CENTER_CELL,
  cellAt,
  cellColumn,
  cellRow,
  letterMultiplier,
  neighbours,
  wordMultiplier,
} from './word-tiles-board';
import { RULESET } from './word-tiles-ruleset';
import { letterPoints } from './word-tiles-tiles';

export type PlacementRefusal =
  | 'no tiles'
  | 'cell taken'
  | 'not in one line'
  | 'gap in the word'
  | 'not connected'
  | 'must cover the centre'
  | 'too short';

export type Direction = 'across' | 'down';

export type ScoredWord = {
  readonly word: string;
  readonly cells: readonly number[];
  readonly direction: Direction;
  readonly letters: number;
  readonly multiplier: number;
  readonly points: number;
};

export type PlacementScore = {
  readonly words: readonly ScoredWord[];
  readonly bonus: number;
  readonly total: number;
};

export type Evaluation =
  | {
      readonly ok: true;
      readonly score: PlacementScore;
      readonly board: string;
    }
  | { readonly ok: false; readonly refusal: PlacementRefusal };

const STEP: Readonly<Record<Direction, readonly [number, number]>> = {
  across: [0, 1],
  down: [1, 0],
};

export function isOccupied(board: string, cell: number): boolean {
  return board[cell] !== '.';
}

export function boardIsEmpty(board: string): boolean {
  return !/[A-Za-z]/.test(board);
}

export function wordCells(
  board: string,
  cell: number,
  direction: Direction
): readonly number[] {
  const [dr, dc] = STEP[direction];
  const at = (n: number): number | null => {
    const c = cellAt(cellRow(cell) + dr * n, cellColumn(cell) + dc * n);
    return c !== null && isOccupied(board, c) ? c : null;
  };
  // A run lies within one row or column, so it spans at most BOARD_SIZE cells.
  let start = 0;
  for (let step = 0; step < BOARD_SIZE && at(start - 1) !== null; step++)
    start--;
  const cells: number[] = [];
  for (let n = start; n < start + BOARD_SIZE && at(n) !== null; n++)
    cells.push(present(at(n), 'at(n)'));
  return cells;
}

function lineOf(placed: readonly PlacedLetter[]): Direction | null {
  const rows = new Set(placed.map((p) => cellRow(p.cell)));
  const columns = new Set(placed.map((p) => cellColumn(p.cell)));
  if (rows.size === 1) return 'across';
  return columns.size === 1 ? 'down' : null;
}

function withPlaced(board: string, ordered: readonly PlacedLetter[]): string {
  let next = '';
  let from = 0;
  for (const p of ordered) {
    next += board.slice(from, p.cell);
    next += p.blank ? p.letter.toLowerCase() : p.letter;
    from = p.cell + 1;
  }
  return next + board.slice(from);
}

function spanIsContiguous(
  board: string,
  placed: readonly PlacedLetter[],
  direction: Direction
): boolean {
  const run = wordCells(board, present(placed[0], 'placed[0]').cell, direction);
  return placed.every((p) => run.includes(p.cell));
}

function scoreWord(
  board: string,
  cells: readonly number[],
  direction: Direction,
  fresh: ReadonlySet<number>
): ScoredWord {
  let letters = 0;
  let multiplier = 1;
  let word = '';
  for (const cell of cells) {
    const shown = present(board[cell], 'board[cell]');
    const letter = shown.toUpperCase();
    const value = shown === letter ? letterPoints(letter) : 0;
    const square = fresh.has(cell) ? bonusSquareAt(cell) : null;
    letters += value * letterMultiplier(square);
    multiplier *= wordMultiplier(square);
    word += letter;
  }
  return {
    word,
    cells,
    direction,
    letters,
    multiplier,
    points: letters * multiplier,
  };
}

function formedWords(
  board: string,
  placed: readonly PlacedLetter[],
  line: Direction
): readonly (readonly [readonly number[], Direction])[] {
  const cross: Direction = line === 'across' ? 'down' : 'across';
  const spans: (readonly [readonly number[], Direction])[] = [];
  const directions: readonly Direction[] =
    placed.length === 1 ? ['across', 'down'] : [line];
  for (const direction of directions) {
    const cells = wordCells(
      board,
      present(placed[0], 'placed[0]').cell,
      direction
    );
    if (cells.length >= 2) spans.push([cells, direction]);
  }
  if (placed.length > 1)
    for (const p of placed) {
      const cells = wordCells(board, p.cell, cross);
      if (cells.length >= 2) spans.push([cells, cross]);
    }
  return spans;
}

type Geometry =
  | { readonly refusal: PlacementRefusal }
  | { readonly refusal: null; readonly line: Direction; readonly next: string };

function geometryOf(board: string, placed: readonly PlacedLetter[]): Geometry {
  if (placed.length === 0) return { refusal: 'no tiles' };
  const cells = new Set(placed.map((p) => p.cell));
  if (cells.size !== placed.length) return { refusal: 'cell taken' };
  if (placed.some((p) => isOccupied(board, p.cell)))
    return { refusal: 'cell taken' };
  const line = lineOf(placed);
  if (line === null) return { refusal: 'not in one line' };
  const next = withPlaced(
    board,
    [...placed].sort((a, b) => a.cell - b.cell)
  );
  if (!spanIsContiguous(next, placed, line))
    return { refusal: 'gap in the word' };
  if (boardIsEmpty(board)) {
    if (!placed.some((p) => p.cell === CENTER_CELL))
      return { refusal: 'must cover the centre' };
    return placed.length < 2
      ? { refusal: 'too short' }
      : { refusal: null, line, next };
  }
  const touches = placed.some((p) =>
    neighbours(p.cell).some((n) => isOccupied(board, n))
  );
  return touches ? { refusal: null, line, next } : { refusal: 'not connected' };
}

export function evaluatePlacement(
  board: string,
  placed: readonly PlacedLetter[]
): Evaluation {
  const geometry = geometryOf(board, placed);
  if (geometry.refusal !== null)
    return { ok: false, refusal: geometry.refusal };
  return scoreOnBoard(geometry.next, placed, geometry.line);
}

export function scoreGeneratedLine(
  board: string,
  placed: readonly PlacedLetter[],
  line: Direction
): Evaluation {
  return scoreOnBoard(withPlaced(board, placed), placed, line);
}

function scoreOnBoard(
  next: string,
  placed: readonly PlacedLetter[],
  line: Direction
): Evaluation {
  const fresh = new Set(placed.map((p) => p.cell));
  const words = formedWords(next, placed, line).map(([cells, direction]) =>
    scoreWord(next, cells, direction, fresh)
  );
  if (words.length === 0) return { ok: false, refusal: 'too short' };
  const bonus = placed.length === RULESET.rackSize ? RULESET.sevenTileBonus : 0;
  const total = words.reduce((sum, w) => sum + w.points, 0) + bonus;
  return { ok: true, board: next, score: { words, bonus, total } };
}

export function unknownWords(
  score: PlacementScore,
  has: (word: string) => boolean
): readonly string[] {
  return [...new Set(score.words.map((w) => w.word))].filter((w) => !has(w));
}
