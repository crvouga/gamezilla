import {
  type NumberlinkDefinition as Board,
  type Cell,
  type CellLink,
  cellKey,
  inBounds,
  type NumberlinkIssue,
  sameCell,
} from './numberlink-types';

export function hasCell(cells: readonly Cell[] | undefined, at: Cell): boolean {
  return cells?.some((cell) => sameCell(cell, at)) ?? false;
}

export function portalExit(board: Board, at: Cell): Cell | undefined {
  for (const [a, b] of board.portals ?? []) {
    if (sameCell(a, at)) return b;
    if (sameCell(b, at)) return a;
  }
  return undefined;
}

export function reserved(board: Board, at: Cell): boolean {
  return (
    hasCell(board.holes, at) ||
    hasCell(board.bridges, at) ||
    portalExit(board, at) !== undefined
  );
}

function linked([a, b]: CellLink, from: Cell, to: Cell): boolean {
  return (
    (sameCell(a, from) && sameCell(b, to)) ||
    (sameCell(a, to) && sameCell(b, from))
  );
}

function column(board: Board, cell: Cell): number {
  return cell.x + (board.hex ? (cell.y % 2) / 2 : 0);
}

export function touching(board: Board, a: Cell, b: Cell): boolean {
  const dx = Math.abs(column(board, a) - column(board, b));
  const dy = Math.abs(a.y - b.y);
  return dy === 0 ? dx === 1 : dy === 1 && dx === (board.hex ? 0.5 : 0);
}

export function openEdge(board: Board, a: Cell, b: Cell): boolean {
  return (
    touching(board, a, b) &&
    !hasCell(board.holes, b) &&
    !board.walls?.some((w) => linked(w, a, b))
  );
}

function lane(board: Board, a: Cell, b: Cell): number {
  if (a.y === b.y) return 0;
  return (column(board, b) - column(board, a)) * (b.y - a.y) < 0 ? 2 : 1;
}

export function track(
  board: Board | undefined,
  cell: Cell,
  previous: Cell | undefined
): string {
  const key = cellKey(cell);
  return board && previous && hasCell(board.bridges, cell)
    ? `${key}:${lane(board, previous, cell)}`
    : key;
}

export function slots(board: Board): number {
  return (
    board.width * board.height -
    (board.holes?.length ?? 0) +
    (board.bridges?.length ?? 0) * (board.hex ? 2 : 1)
  );
}

export function forcedExit(
  board: Board,
  previous: Cell | undefined,
  at: Cell
): Cell | undefined {
  const exit = portalExit(board, at);
  return exit && (!previous || !sameCell(previous, exit)) ? exit : undefined;
}

export function allowsStep(
  board: Board,
  previous: Cell | undefined,
  at: Cell,
  to: Cell
): boolean {
  const forced = forcedExit(board, previous, at);
  if (forced) return sameCell(forced, to);
  if (!openEdge(board, at, to)) return false;
  return (
    !previous ||
    !hasCell(board.bridges, at) ||
    lane(board, previous, at) === lane(board, at, to)
  );
}

export function terrainIssues(board: Board): NumberlinkIssue[] {
  const issues: NumberlinkIssue[] = [];
  const occupied = new Set(
    board.pairs.flatMap((pair) => pair.endpoints.map(cellKey))
  );
  for (const cell of [
    ...(board.holes ?? []),
    ...(board.bridges ?? []),
    ...(board.portals?.flat() ?? []),
  ]) {
    if (!inBounds(board, cell) || occupied.has(cellKey(cell)))
      issues.push({
        code: 'invalid_terrain',
        cell,
        message: 'Place each feature on a different open cell.',
      });
    occupied.add(cellKey(cell));
  }
  return [...issues, ...wallIssues(board)];
}
function wallIssues(board: Board): NumberlinkIssue[] {
  const issues: NumberlinkIssue[] = [];
  const edges = new Set<string>();
  for (const [a, b] of board.walls ?? []) {
    const key = [cellKey(a), cellKey(b)].sort().join('/');
    if (
      edges.has(key) ||
      !touching(board, a, b) ||
      [a, b].some(
        (cell) => !inBounds(board, cell) || hasCell(board.holes, cell)
      )
    )
      issues.push({
        code: 'invalid_wall',
        cell: a,
        message: 'Walls must separate two neighboring playable cells.',
      });
    edges.add(key);
  }
  return issues;
}
