import {
  type MoveGrade,
  type MoveVerdict,
  sideReview,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { ReviewReportSide } from '../../src/review-report/index';

const PLAYED: readonly (readonly [
  string,
  MoveGrade,
  number,
  string,
  number,
])[] = [
  ['e4', 'book', 0.53, '+0.3', 100],
  ['e5', 'book', 0.52, '+0.2', 100],
  ['Nf3', 'book', 0.53, '+0.3', 100],
  ['d6', 'good', 0.56, '+0.6', 92.4],
  ['Bc4', 'excellent', 0.56, '+0.6', 98.1],
  ['Bg4', 'inaccuracy', 0.63, '+1.4', 71.2],
  ['Nc3', 'best', 0.63, '+1.4', 100],
  ['g6', 'blunder', 0.89, '+5.6', 28.5],
  ['Nxe5', 'brilliant', 0.9, '+5.9', 100],
  ['Bxd1', 'mistake', 0.99, 'M2', 54.8],
  ['Bxf7+', 'great', 0.99, 'M1', 100],
  ['Ke7', 'forced', 0.99, 'M1', 100],
  ['Nd5#', 'best', 1, '1–0', 100],
];

export const EXAMPLE_VERDICTS: readonly MoveVerdict[] = PLAYED.map(
  ([label, grade, firstSeatShare, score, accuracy], index) => ({
    ply: index + 1,
    side: index % 2 === 0 ? 'white' : 'black',
    label,
    grade,
    firstSeatShare,
    score,
    accuracy,
    better: null,
    message: '',
    mood: 'calm',
    remarks: [],
  })
);

export function exampleSides(): readonly ReviewReportSide[] {
  return [
    { ...sideReview(EXAMPLE_VERDICTS, 'white'), name: 'You' },
    { ...sideReview(EXAMPLE_VERDICTS, 'black'), name: 'Bot' },
  ];
}
