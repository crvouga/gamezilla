// @io-wall-ok — test fixture composition: repository files through the object-store port.
/**
 * The puzzles chess scenarios name, mapped to the fixtures the harness seeds (`libs/chess-puzzle-harness-ts/fixtures/*.harness.csv`). No step definitions.
 */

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

/** Fourteen puzzles clustered on the 1500 seed rating. */
export const RATING_CSV = await fixtureCsv('chess-puzzles-rating.harness.csv');

/** One puzzle per motif, each with a theme no other seeded puzzle carries. */
export const MOTIF_CSV = await fixtureCsv('chess-puzzles-motifs.harness.csv');

export type NamedPuzzle = {
  readonly id: string;
  readonly theme: ChessPuzzleTheme;
  /** Ingested before it is served; the standard puzzles are seeded at boot. */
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
  /** Kh4 g5+ Kg3 Rg2#: a four-move line. */
  fourMoveMateInTwo: {
    id: HARNESS_CHESS_PUZZLE_MATE_IN_2.id,
    theme: 'mateIn2',
    csv: null,
  },
} as const satisfies Record<string, NamedPuzzle>;

/**
 * `fixtures/chess-puzzles-selection.harness.csv`: twelve distinct, valid
 * positions a scenario stocks the pool from (`puzzle-pool-stock.ts`).
 */
export const POSITION_BANK_CSV = await fixtureCsv(
  'chess-puzzles-selection.harness.csv'
);
