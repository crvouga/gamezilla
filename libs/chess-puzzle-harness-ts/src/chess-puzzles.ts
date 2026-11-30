export type HarnessChessPuzzle = {
  readonly id: string;
  readonly rating: number;
  readonly moves: string;
  readonly humanUci: readonly string[];
};

export const HARNESS_CHESS_PUZZLE_MATE_IN_1: HarnessChessPuzzle = {
  id: '007hv',
  rating: 1275,
  moves: 'd2c3 d4g1',
  humanUci: ['d4g1'],
};

export const HARNESS_CHESS_PUZZLE_MATE_IN_1_B: HarnessChessPuzzle = {
  id: '01zsb',
  rating: 1220,
  moves: 'c1d1 g6g2',
  humanUci: ['g6g2'],
};

export const HARNESS_CHESS_PUZZLE_MATE_IN_2: HarnessChessPuzzle = {
  id: '01Xbe',
  rating: 1190,
  moves: 'g3h4 g6g5 h4g3 a2g2',
  humanUci: ['g6g5', 'a2g2'],
};

export const HARNESS_CHESS_PUZZLES: readonly HarnessChessPuzzle[] = [
  HARNESS_CHESS_PUZZLE_MATE_IN_1,
  HARNESS_CHESS_PUZZLE_MATE_IN_1_B,
  HARNESS_CHESS_PUZZLE_MATE_IN_2,
];

export const HARNESS_CHESS_FIXTURES_DIR = `${import.meta.dirname}/../fixtures`;
