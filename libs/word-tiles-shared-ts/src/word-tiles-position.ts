import { CELL_COUNT } from './word-tiles-board';
import { lexiconIdentity } from './word-tiles-lexicon';
import { RULESET, type WordTilesSeatCount } from './word-tiles-ruleset';
import { TILE_COUNT } from './word-tiles-tiles';

export type WordTilesEnding = 'out' | 'scoreless';

export type WordTilesPosition = {
  readonly seats: WordTilesSeatCount;
  readonly ruleset: string;
  readonly lexicon: string;
  readonly board: string;
  readonly scores: readonly number[];
  readonly racks: readonly number[];
  readonly bag: number;
  readonly turn: number;
  readonly scoreless: number;
  readonly ended: WordTilesEnding | null;
};

export const EMPTY_BOARD = '.'.repeat(CELL_COUNT);

export function newPosition(
  seats: WordTilesSeatCount,
  lexicon: string
): WordTilesPosition {
  return {
    seats,
    ruleset: RULESET.id,
    lexicon,
    board: EMPTY_BOARD,
    scores: Array.from({ length: seats }, () => 0),
    racks: Array.from({ length: seats }, () => RULESET.rackSize),
    bag: TILE_COUNT - seats * RULESET.rackSize,
    turn: 0,
    scoreless: 0,
    ended: null,
  };
}

export function encodePosition(p: WordTilesPosition): string {
  return [
    `wt${p.seats}`,
    p.ruleset,
    p.lexicon,
    p.board,
    p.scores.join(','),
    p.racks.join(','),
    String(p.bag),
    String(p.turn),
    String(p.scoreless),
    p.ended ?? '-',
  ].join('|');
}

function integers(text: string, count: number): number[] | null {
  const values = text.split(',');
  if (values.length !== count || !values.every((v) => /^-?\d{1,5}$/.test(v)))
    return null;
  return values.map(Number);
}

function count(text: string, max: number): number | null {
  if (!/^\d{1,3}$/.test(text)) return null;
  const value = Number(text);
  return value <= max ? value : null;
}

const SEATS_BY_MODE: ReadonlyMap<string, WordTilesSeatCount> = new Map<
  string,
  WordTilesSeatCount
>([
  ['wt2', 2],
  ['wt3', 3],
  ['wt4', 4],
]);

const ENDINGS: ReadonlyMap<string, WordTilesEnding | null> = new Map<
  string,
  WordTilesEnding | null
>([
  ['-', null],
  ['out', 'out'],
  ['scoreless', 'scoreless'],
]);

function decodeRacks(text: string, seats: number): readonly number[] | null {
  const racks = integers(text, seats);
  if (racks === null) return null;
  return racks.every((r) => r >= 0 && r <= RULESET.rackSize) ? racks : null;
}

type CounterText = {
  readonly scores: string;
  readonly racks: string;
  readonly bag: string;
  readonly turn: string;
  readonly run: string;
};

type Counters = Pick<
  WordTilesPosition,
  'scores' | 'racks' | 'bag' | 'turn' | 'scoreless'
>;

function decodeCounters(
  seats: WordTilesSeatCount,
  text: CounterText
): Counters | null {
  const scores = integers(text.scores, seats);
  const racks = decodeRacks(text.racks, seats);
  const bag = count(text.bag, TILE_COUNT);
  const turn = count(text.turn, seats - 1);
  const scoreless = count(text.run, RULESET.scorelessTurnLimit);
  if (
    scores === null ||
    racks === null ||
    bag === null ||
    turn === null ||
    scoreless === null
  )
    return null;
  return { scores, racks, bag, turn, scoreless };
}

function isBoard(board: string): boolean {
  return /^[.A-Za-z]+$/.test(board) && board.length === CELL_COUNT;
}

export function decodePosition(text: string): WordTilesPosition | null {
  const parts = text.split('|');
  if (parts.length !== 10) return null;
  const [
    mode = '',
    ruleset = '',
    lexicon = '',
    board = '',
    scores = '',
    racks = '',
    bag = '',
    turn = '',
    run = '',
    end = '',
  ] = parts;
  const seats = SEATS_BY_MODE.get(mode);
  const ended = ENDINGS.get(end);
  if (seats === undefined || ruleset !== RULESET.id || ended === undefined)
    return null;
  if (lexiconIdentity(lexicon) === null || !isBoard(board)) return null;
  const counters = decodeCounters(seats, { scores, racks, bag, turn, run });
  if (counters === null) return null;
  return {
    seats,
    ruleset,
    lexicon,
    board,
    scores: counters.scores,
    racks: counters.racks,
    bag: counters.bag,
    turn: counters.turn,
    scoreless: counters.scoreless,
    ended,
  };
}

export function leadingSeats(p: WordTilesPosition): readonly number[] {
  const best = Math.max(...p.scores);
  return p.scores.flatMap((score, seat) => (score === best ? [seat] : []));
}

export function boardTileCount(board: string): number {
  let tiles = 0;
  for (const cell of board) if (cell !== '.') tiles++;
  return tiles;
}
