import {
  QUORIDOR_DIRECTIONS,
  type Quoridor,
  quoridorConnected,
  quoridorNeighbor,
} from './quoridor-geometry';

function linkedNeighbor(
  game: Quoridor,
  from: number,
  dx: number,
  dy: number
): number | null {
  const to = quoridorNeighbor(from, dx, dy);
  return to !== null && quoridorConnected(game.walls, from, to) ? to : null;
}

type Board = {
  readonly game: Quoridor;
  readonly occupied: ReadonlySet<number>;
};

function openLanding(
  board: Board,
  from: number,
  dx: number,
  dy: number
): number | null {
  const landing = linkedNeighbor(board.game, from, dx, dy);
  return landing !== null && !board.occupied.has(landing) ? landing : null;
}

function jumpTargets(
  board: Board,
  adjacent: number,
  dx: number,
  dy: number
): readonly number[] {
  const beyond = openLanding(board, adjacent, dx, dy);
  if (beyond !== null) return [beyond];
  const diagonals: number[] = [];
  for (const sign of [-1, 1]) {
    const diagonal = openLanding(board, adjacent, dy * sign, dx * sign);
    if (diagonal !== null) diagonals.push(diagonal);
  }
  return diagonals;
}

export function pawnMoves(
  game: Quoridor,
  player = game.turn
): readonly number[] {
  if (game.winner !== null || game.pawns[player] === undefined) return [];
  const from = game.pawns[player];
  const board: Board = { game, occupied: new Set(game.pawns) };
  const moves = new Set<number>();
  for (const [dx, dy] of QUORIDOR_DIRECTIONS) {
    const adjacent = linkedNeighbor(game, from, dx, dy);
    if (adjacent === null) continue;
    const targets = board.occupied.has(adjacent)
      ? jumpTargets(board, adjacent, dx, dy)
      : [adjacent];
    for (const target of targets) moves.add(target);
  }
  return [...moves];
}
