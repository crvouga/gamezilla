import { scenarioAction } from '@libs/harness-ts/actor-ui';
import { ingestChessPuzzleCsv } from './chess-puzzle-data';
import { POSITION_BANK_CSV } from './puzzle-fixtures';

export type StockedPuzzle = {
  readonly rating: number;
  readonly popularity: number;
  readonly plays: number;
  readonly themes: readonly string[];
};

export const GOOD_PUZZLE: Omit<StockedPuzzle, 'rating'> = {
  popularity: 90,
  plays: 300,
  themes: ['middlegame'],
};

const HEADER =
  'id,fen,moves,rating,rating_deviation,popularity,nb_plays,themes,game_url,opening_tags';

const POSITIONS: readonly (readonly [string, string])[] =
  POSITION_BANK_CSV.split('\n')
    .slice(1)
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      const [, fen = '', moves = ''] = line.split(',');
      return [fen, moves] as const;
    });

export function stockedPuzzleId(index: number): string {
  return `stk${String(index + 1).padStart(2, '0')}`;
}

function stockedLine(puzzle: StockedPuzzle, index: number): string {
  const position = POSITIONS[index];
  if (position === undefined) {
    throw new Error(`the position bank holds only ${POSITIONS.length} puzzles`);
  }
  const themes = JSON.stringify(puzzle.themes).replaceAll('"', '""');
  return [
    stockedPuzzleId(index),
    position[0],
    position[1],
    String(puzzle.rating),
    '75',
    String(puzzle.popularity),
    String(puzzle.plays),
    `"${themes}"`,
    '',
    '[]',
  ].join(',');
}

export const stockPuzzles = scenarioAction({
  name: 'stockPuzzles',
  act: async (s, puzzles: readonly StockedPuzzle[], firstIndex: number) => {
    const lines = puzzles.map((puzzle, i) =>
      stockedLine(puzzle, firstIndex + i)
    );
    await Promise.resolve(
      ingestChessPuzzleCsv.act(s, [HEADER, ...lines].join('\n'))
    );
  },
});
