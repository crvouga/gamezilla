import { present } from '@pkgs/assert-root-shared-ts/present';
import type { ConnectFour } from './connect-four';
import { legalColumns } from './connect-four';
import { connectFourTacticalColumns } from './connect-four-bot-tactics';

export const BOT_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number];
const ORDER = [3, 2, 4, 1, 5, 0, 6];
const WIN = 1_000_000;
const MAX_NODES = 16_000;
const DEPTH = { easy: 1, medium: 3, hard: 6 } as const;
const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
] as const;
const WINDOWS = Array.from({ length: 42 }, (_, i) =>
  DIRECTIONS.flatMap(([dx, dy]) => {
    const x = (i % 7) + 3 * dx;
    const y = Math.floor(i / 7) + 3 * dy;
    return x >= 0 && x < 7 && y >= 0 && y < 6
      ? [Array.from({ length: 4 }, (_, n) => i + n * (dy * 7 + dx))]
      : [];
  })
).flat();
type Search = {
  readonly board: number[];
  readonly heights: number[];
  nodes: number;
  discs: number;
};
function evaluate(search: Search, player: number): number {
  let score = 0;
  for (let row = 0; row < 6; row++) {
    const disc = search.board[row * 7 + 3];
    if (disc !== 0) score += disc === player ? 5 : -5;
  }
  const weights = [0, 1, 8, 60, WIN];
  for (const window of WINDOWS) {
    let own = 0;
    let other = 0;
    for (const cell of window) {
      const disc = search.board[cell];
      if (disc === player) own++;
      else if (disc !== 0) other++;
    }
    if (other === 0) score += present(weights[own], 'weights[own]');
    if (own === 0) score -= present(weights[other], 'weights[other]');
  }
  return score;
}
function runLength(
  board: readonly number[],
  cell: number,
  player: number,
  [dx, dy]: readonly [number, number]
): number {
  const col = cell % 7;
  const row = Math.floor(cell / 7);
  let length = 0;
  for (let n = 1; n < 4; n++) {
    const x = col + n * dx;
    const y = row + n * dy;
    if (x < 0 || x >= 7 || y < 0 || y >= 6 || board[y * 7 + x] !== player)
      break;
    length++;
  }
  return length;
}
function wins(search: Search, cell: number, player: number): boolean {
  return DIRECTIONS.some(
    ([dx, dy]) =>
      1 +
        runLength(search.board, cell, player, [dx, dy]) +
        runLength(search.board, cell, player, [-dx, -dy]) >=
      4
  );
}
function place(search: Search, column: number, player: number): number {
  const cell =
    present(search.heights[column], 'search.heights[column]') * 7 + column;
  search.board[cell] = player;
  search.heights[column] =
    present(search.heights[column], 'search.heights[column]') + 1;
  search.discs++;
  return cell;
}
function undo(search: Search, column: number, cell: number): void {
  search.board[cell] = 0;
  search.heights[column] =
    present(search.heights[column], 'search.heights[column]') - 1;
  search.discs--;
}
// One open node of the alpha-beta search, kept on an explicit stack instead of
// the call stack. `pending` holds the move whose child result is awaited.
type Frame = {
  readonly depth: number;
  readonly player: number;
  readonly beta: number;
  alpha: number;
  best: number;
  next: number;
  pending: { readonly column: number; readonly cell: number } | null;
};
// Every stack step either absorbs a child result, pops a finished frame or
// attempts one column; a frame attempts at most 7 columns and at most
// MAX_NODES frames open, so 15 * MAX_NODES steps always suffice.
const STEP_LIMIT = 16 * MAX_NODES;
function openNode(
  searchState: Search,
  depth: number,
  alpha: number,
  beta: number
): Frame | number {
  const player = searchState.discs % 2 === 0 ? 1 : 2;
  searchState.nodes++;
  if (searchState.discs === 42) return 0;
  if (depth === 0 || searchState.nodes >= MAX_NODES)
    return evaluate(searchState, player);
  return {
    depth,
    player,
    beta,
    alpha,
    best: -Infinity,
    next: 0,
    pending: null,
  };
}
function absorb(frame: Frame, score: number): void {
  frame.best = Math.max(frame.best, score);
  frame.alpha = Math.max(frame.alpha, frame.best);
  if (frame.alpha >= frame.beta) frame.next = ORDER.length;
}
function attemptNextColumn(
  searchState: Search,
  frame: Frame
): Frame | number | undefined {
  const column = present(ORDER[frame.next], 'ORDER[frame.next]');
  frame.next++;
  if (searchState.heights[column] === 6) return undefined;
  const cell = place(searchState, column, frame.player);
  if (wins(searchState, cell, frame.player)) {
    undo(searchState, column, cell);
    absorb(frame, WIN + frame.depth);
    return undefined;
  }
  frame.pending = { column, cell };
  return openNode(searchState, frame.depth - 1, -frame.beta, -frame.alpha);
}
function search(
  searchState: Search,
  depth: number,
  alpha: number,
  beta: number
): number {
  const root = openNode(searchState, depth, alpha, beta);
  if (typeof root === 'number') return root;
  const stack: Frame[] = [root];
  let returned = 0;
  for (let step = 0; step < STEP_LIMIT; step++) {
    const frame = stack.at(-1);
    if (frame === undefined) return returned;
    if (frame.pending !== null) {
      undo(searchState, frame.pending.column, frame.pending.cell);
      frame.pending = null;
      absorb(frame, -returned);
    } else if (frame.next >= ORDER.length) {
      stack.pop();
      returned = frame.best;
    } else {
      const child = attemptNextColumn(searchState, frame);
      if (typeof child === 'number') returned = child;
      else if (child !== undefined) stack.push(child);
    }
  }
  throw new RangeError('Connect Four search exceeded its step bound');
}
export function chooseConnectFourColumn(
  game: ConnectFour,
  difficulty: BotDifficulty,
  random: () => number
): number | null {
  const legal = legalColumns(game);
  if (legal.length === 0) return null;
  if (difficulty === 'easy')
    return present(
      legal[
        Math.min(
          legal.length - 1,
          Math.max(0, Math.floor(random() * legal.length))
        )
      ],
      'legal[ Math.min( legal.length - 1, Math.max(0, Math.floor(random() * legal.lengt'
    );
  const candidates = connectFourTacticalColumns(game);
  if (candidates.length === 1) return present(candidates[0], 'candidates[0]');
  const state: Search = {
    board: [...game.board],
    heights: Array.from(
      { length: 7 },
      (_, c) => game.board.filter((disc, i) => i % 7 === c && disc !== 0).length
    ),
    nodes: 0,
    discs: game.moves.length,
  };
  let selected = present(candidates[0], 'candidates[0]');
  let best = -Infinity;
  for (const column of ORDER) {
    if (!candidates.includes(column)) continue;
    const cell = place(state, column, game.turn);
    const score = wins(state, cell, game.turn)
      ? WIN + DEPTH[difficulty]
      : -search(state, DEPTH[difficulty] - 1, -Infinity, -best);
    undo(state, column, cell);
    if (score > best) {
      best = score;
      selected = column;
    }
  }
  return selected;
}
