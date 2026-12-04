import { present } from '@pkgs/assert-root-shared-ts/present';
import type { BundledPuzzle } from '@pkgs/turn-game-shared-ts/puzzle-content';
import {
  type NotationPair,
  type NumberlinkNotation,
  parseNumberlinkNotation,
} from './numberlink-notation';
import type { Cell } from './numberlink-types';

export type CatalogEntry = {
  readonly id: string;
  readonly board: string;
  readonly solution: string;
};

function onlyUnseenNeighbor(
  at: Cell,
  rows: readonly string[],
  letter: string,
  seen: ReadonlySet<string>
): Cell[] {
  const cellLetter = (cell: Cell): string | undefined => rows[cell.y]?.[cell.x];
  return [
    { x: at.x + 1, y: at.y },
    { x: at.x - 1, y: at.y },
    { x: at.x, y: at.y + 1 },
    { x: at.x, y: at.y - 1 },
  ].filter(
    (cell) => cellLetter(cell) === letter && !seen.has(`${cell.x},${cell.y}`)
  );
}

function solvedPath(
  pair: NotationPair,
  rows: readonly string[],
  area: number
): Cell[] {
  const [start, end] = pair.endpoints;
  const cells: Cell[] = [start];
  const seen = new Set([`${start.x},${start.y}`]);
  let at = start;
  for (
    let step = 0;
    step < area && (at.x !== end.x || at.y !== end.y);
    step++
  ) {
    const next = onlyUnseenNeighbor(at, rows, pair.letter, seen);
    if (next.length !== 1) break;
    at = present(next[0], 'next[0]');
    seen.add(`${at.x},${at.y}`);
    cells.push(at);
  }
  return cells;
}

function solvedPaths(notation: NumberlinkNotation, solution: string): Cell[][] {
  const rows = solution.split('/');
  const area = notation.width * notation.height;
  return notation.pairs.map((pair) => solvedPath(pair, rows, area));
}

export class CatalogPuzzle implements BundledPuzzle {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly difficulty: string;
  readonly definition: string;
  readonly #solution: string;
  #witness: readonly string[] | undefined;

  constructor(
    pack: {
      readonly id: string;
      readonly title: string;
      readonly difficulty: string;
    },
    entry: CatalogEntry
  ) {
    this.id = `${pack.id}-${entry.id}`;
    this.title = `${pack.title} ${Number(entry.id)}`;
    this.difficulty = pack.difficulty;
    this.definition = entry.board;
    this.#solution = entry.solution;
    this.description = describe(entry.board);
  }

  get witness(): readonly string[] {
    this.#witness ??= witnessOf(this.definition, this.#solution);
    return this.#witness;
  }
}

function describe(board: string): string {
  const notation = parseNumberlinkNotation(board);
  if (!notation.valid) return '';
  const { width, height, pairs, records } = notation.value;
  const rule =
    records.length > 0
      ? 'Join every pair; cells may stay empty.'
      : 'Join every pair and fill every cell.';
  return `${width} by ${height} board with ${pairs.length} pairs. ${rule}`;
}

export function witnessOf(board: string, solution: string): readonly string[] {
  const notation = parseNumberlinkNotation(board);
  if (!notation.valid) return [];
  return solvedPaths(notation.value, solution).map((cells, index) =>
    JSON.stringify({
      pairId: present(
        notation.value.pairs[index],
        'notation.value.pairs[index]'
      ).letter,
      cells,
    })
  );
}
