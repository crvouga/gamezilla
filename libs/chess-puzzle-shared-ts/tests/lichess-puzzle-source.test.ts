import { expect, test } from 'bun:test';
import {
  LICHESS_PUZZLE_CSV_COLUMNS,
  lichessPuzzleSource,
} from '@libs/chess-puzzle-shared-ts/puzzle-records';

const FEN = '6k1/5p1p/1p4p1/p1bN1p2/2Pq1P2/1P5P/1P1Q2P1/7K w - - 1 32';
const RECORD = {
  PuzzleId: 'ab12C',
  FEN,
  Moves: 'd2c3 d4g1',
  Rating: '1500',
  RatingDeviation: '80',
  Popularity: '95',
  NbPlays: '1234',
  Themes: 'mateIn1 mate short',
  GameUrl: 'https://lichess.org/abcdefgh#63',
  OpeningTags: 'Sicilian_Defense_Najdorf Sicilian_Defense',
  DailyDate: '',
};

test('a Lichess record is the chess puzzle the §23 validation accepts', () => {
  expect(lichessPuzzleSource.read(RECORD)).toEqual({
    record: {
      id: 'ab12C',
      position: FEN,
      line: ['d2c3', 'd4g1'],
      rating: 1500,
      ratingDeviation: 80,
      popularity: 95,
      plays: 1234,
      themes: ['mate', 'mateIn1', 'short'],
    },
    url: 'https://lichess.org/abcdefgh#63',
    tags: ['Sicilian_Defense', 'Sicilian_Defense_Najdorf'],
  });
});

test('a broken solution is no puzzle', () => {
  expect(
    lichessPuzzleSource.read({ ...RECORD, Moves: 'd2c3 a1a8' })
  ).toBeNull();
});

test('accepts the current and the original Lichess headers only', () => {
  expect(lichessPuzzleSource.acceptsHeader(LICHESS_PUZZLE_CSV_COLUMNS)).toBe(
    true
  );
  expect(
    lichessPuzzleSource.acceptsHeader([
      ...LICHESS_PUZZLE_CSV_COLUMNS,
      'DailyDate',
    ])
  ).toBe(true);
  expect(lichessPuzzleSource.acceptsHeader(['id', 'fen'])).toBe(false);
});
