// @io-wall-ok

import type { ChessPuzzleTheme } from '@libs/chess-puzzle-shared-ts/chess-puzzle-themes';
import { ObjectStoreImplNodeFs } from '@pkgs/object-store-node-fs-server-ts/impl-node-fs';
import { wallNodeFs } from '@pkgs/object-store-node-fs-server-ts/wall-node-fs';
import { readUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import {
  HARNESS_CHESS_FIXTURES_DIR,
  HARNESS_CHESS_PUZZLE_MATE_IN_2,
} from './chess-puzzles';

const fixtureStore = new ObjectStoreImplNodeFs({
  rootDir: HARNESS_CHESS_FIXTURES_DIR,
  fs: wallNodeFs(),
  layout: 'tree',
});
async function fixtureCsv(name: string): Promise<string> {
  const text = await readUtf8(fixtureStore, name);
  if (text === null) throw new Error(`Missing chess fixture: ${name}`);
  return text;
}

export const RATING_CSV = await fixtureCsv('chess-puzzles-rating.harness.csv');

export const MOTIF_CSV = await fixtureCsv('chess-puzzles-motifs.harness.csv');

export type NamedPuzzle = {
  readonly id: string;
  readonly theme: ChessPuzzleTheme;
  readonly csv: string | null;
};

export const NAMED_PUZZLES = {
  underpromotion: { id: 'solveUP1', theme: 'underPromotion', csv: MOTIF_CSV },
  capturePromotion: { id: 'solveCAP1', theme: 'promotion', csv: MOTIF_CSV },
  enPassant: { id: 'solveEP1', theme: 'enPassant', csv: MOTIF_CSV },
  castling: { id: 'solveCAS1', theme: 'castling', csv: MOTIF_CSV },
  moreThanOneMate: { id: 'solveMM1', theme: 'killBoxMate', csv: MOTIF_CSV },
  hookMate: { id: 'solveFM1', theme: 'hookMate', csv: MOTIF_CSV },
  twoRookClearance: { id: 'solveTR1', theme: 'clearance', csv: MOTIF_CSV },
  blackPromotes: { id: 'solveBP1', theme: 'advancedPawn', csv: MOTIF_CSV },
  whiteInCheck: { id: 'solveCK1', theme: 'defensiveMove', csv: MOTIF_CSV },
  fourMoveMateInTwo: {
    id: HARNESS_CHESS_PUZZLE_MATE_IN_2.id,
    theme: 'mateIn2',
    csv: null,
  },
} as const satisfies Record<string, NamedPuzzle>;

export const POSITION_BANK_CSV = await fixtureCsv(
  'chess-puzzles-selection.harness.csv'
);
