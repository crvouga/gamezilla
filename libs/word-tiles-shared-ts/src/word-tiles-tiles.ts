export const BLANK = '?';

export type TileKind = {
  readonly symbol: string;
  readonly points: number;
  readonly count: number;
};

export const TILE_KINDS: readonly TileKind[] = [
  { symbol: 'A', points: 1, count: 9 },
  { symbol: 'B', points: 3, count: 2 },
  { symbol: 'C', points: 3, count: 2 },
  { symbol: 'D', points: 2, count: 4 },
  { symbol: 'E', points: 1, count: 12 },
  { symbol: 'F', points: 4, count: 2 },
  { symbol: 'G', points: 2, count: 3 },
  { symbol: 'H', points: 4, count: 2 },
  { symbol: 'I', points: 1, count: 9 },
  { symbol: 'J', points: 8, count: 1 },
  { symbol: 'K', points: 5, count: 1 },
  { symbol: 'L', points: 1, count: 4 },
  { symbol: 'M', points: 3, count: 2 },
  { symbol: 'N', points: 1, count: 6 },
  { symbol: 'O', points: 1, count: 8 },
  { symbol: 'P', points: 3, count: 2 },
  { symbol: 'Q', points: 10, count: 1 },
  { symbol: 'R', points: 1, count: 6 },
  { symbol: 'S', points: 1, count: 4 },
  { symbol: 'T', points: 1, count: 6 },
  { symbol: 'U', points: 1, count: 4 },
  { symbol: 'V', points: 4, count: 2 },
  { symbol: 'W', points: 4, count: 2 },
  { symbol: 'X', points: 8, count: 1 },
  { symbol: 'Y', points: 4, count: 2 },
  { symbol: 'Z', points: 10, count: 1 },
  { symbol: BLANK, points: 0, count: 2 },
];

export type Tile = {
  readonly id: number;
  readonly symbol: string;
  readonly points: number;
};

function expand(kinds: readonly TileKind[]): readonly Tile[] {
  const tiles: Tile[] = [];
  for (const kind of kinds)
    for (let n = 0; n < kind.count; n++)
      tiles.push({
        id: tiles.length,
        symbol: kind.symbol,
        points: kind.points,
      });
  return tiles;
}

export const TILES: readonly Tile[] = expand(TILE_KINDS);
export const TILE_COUNT = TILES.length;

export function tileOf(id: number): Tile | null {
  return Number.isInteger(id) ? (TILES[id] ?? null) : null;
}

export function tileSymbol(id: number): string {
  return tileOf(id)?.symbol ?? '';
}

export function isBlankTile(id: number): boolean {
  return tileOf(id)?.symbol === BLANK;
}

export function letterPoints(letter: string): number {
  return TILE_KINDS.find((kind) => kind.symbol === letter)?.points ?? 0;
}

export function isLetter(letter: string): boolean {
  return /^[A-Z]$/.test(letter);
}

export function rackValue(ids: readonly number[]): number {
  let total = 0;
  for (const id of ids) total += tileOf(id)?.points ?? 0;
  return total;
}
