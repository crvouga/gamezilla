import { present } from '@pkgs/assert-root-shared-ts/present';
import { parseCell } from '../src/word-tiles-board';
import type { HiddenState } from '../src/word-tiles-hidden';
import {
  DEFAULT_LEXICON_KEY,
  type Lexicon,
  loadLexicon,
} from '../src/word-tiles-lexicon';
import {
  EMPTY_BOARD,
  newPosition,
  type WordTilesPosition,
} from '../src/word-tiles-position';
import type { WordTilesSeatCount } from '../src/word-tiles-ruleset';
import { BLANK, TILES } from '../src/word-tiles-tiles';

export function lexicon(): Promise<Lexicon> {
  return loadLexicon(DEFAULT_LEXICON_KEY);
}

export function idsOf(letters: string, taken: Set<number>): number[] {
  return [...letters].map((symbol) => {
    const tile = TILES.find((t) => t.symbol === symbol && !taken.has(t.id));
    if (tile === undefined) throw new Error(`no ${symbol} tile left`);
    taken.add(tile.id);
    return tile.id;
  });
}

export function hiddenWith(spec: {
  readonly racks: readonly string[];
  readonly bagFront?: string;
  readonly board?: string;
  readonly bagSize?: number;
}): HiddenState {
  const taken = new Set<number>();
  const racks = spec.racks.map((letters) => idsOf(letters, taken));
  const board = idsOf(spec.board ?? '', taken);
  const front = idsOf(spec.bagFront ?? '', taken);
  const rest = TILES.map((t) => t.id).filter((id) => !taken.has(id));
  const bag = [...front, ...rest];
  const keep = spec.bagSize ?? bag.length;
  return {
    racks,
    bag: bag.slice(0, keep),
    board: [...board, ...bag.slice(keep)],
    rng: [7, 7, 7, 7],
  };
}

export function boardWith(
  words: readonly (readonly [string, 'across' | 'down', string])[]
): string {
  const cells = EMPTY_BOARD.split('');
  for (const [start, direction, letters] of words) {
    const first = present(parseCell(start), 'parseCell(start)');
    [...letters].forEach((letter, n) => {
      cells[first + n * (direction === 'across' ? 1 : 15)] = letter;
    });
  }
  return cells.join('');
}

function seatCountOf(count: number): WordTilesSeatCount {
  if (count === 2 || count === 3 || count === 4) return count;
  throw new Error(`no Word Tiles game has ${count} seats`);
}

export function positionFor(
  hidden: HiddenState,
  extra: Partial<WordTilesPosition> = {}
): WordTilesPosition {
  const seats = seatCountOf(hidden.racks.length);
  return {
    ...newPosition(seats, DEFAULT_LEXICON_KEY),
    racks: hidden.racks.map((rack) => rack.length),
    bag: hidden.bag.length,
    ...extra,
  };
}

export function at(cell: string, tile: number, letter = ''): string {
  return `${cell}=${tile}${present(TILES[tile], 'TILES[tile]').symbol === BLANK ? letter : ''}`;
}
