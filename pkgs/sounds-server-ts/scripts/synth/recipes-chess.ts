import type { Recipe } from './kit';
import { bars, bells, click, cloth, key, recipe, softs } from './kit';

export const CHESS_RECIPES: readonly Recipe[] = [
  recipe('chess.move', 'play', 'A piece moves to an empty square', [
    key(230, 60),
    cloth(140, 90, 1400, { gain: 0.7 }),
    click(3200, 0, 0.5),
  ]),
  recipe('chess.capture', 'play', 'A piece takes another', [
    key(150, 110),
    cloth(100, 170, 1500, { gain: 0.9 }),
    click(2400, 0, 0.6),
  ]),
  recipe('chess.check', 'play', 'A move gives check', [
    key(230, 60),
    cloth(140, 90, 1400, { gain: 0.6 }),
    ...softs(['E5', 'E5'], 90, 110, { startMs: 40, gain: 0.8 }),
  ]),
  recipe('chess.castle', 'play', 'The king and rook castle', [
    key(230, 55),
    cloth(140, 80, 1400, { gain: 0.6 }),
    key(200, 55, 120, 0.9),
    cloth(130, 80, 1400, { atMs: 120, gain: 0.55 }),
  ]),
  recipe('chess.promote', 'play', 'A pawn promotes', [
    key(220, 60),
    ...bars(['D5', 'F#5', 'A5'], 55, 120, { startMs: 30 }),
  ]),
  recipe('chess.illegal', 'play', 'A move is not allowed', [
    key(120, 70),
    ...softs(['F#4'], 0, 90, { gain: 0.6 }),
  ]),
  recipe('chess.gameEnd', 'message', 'The game ends', [
    ...bells(['D5'], 0, 420),
    ...bells(['A5'], 0, 420, { startMs: 60, gain: 0.8 }),
    cloth(110, 140, 1200, { gain: 0.5 }),
  ]),
  recipe('chess.puzzleCheckmate', 'reward', 'A puzzle ends in checkmate', [
    key(230, 60),
    ...bars(['D5', 'F#5', 'A5', 'D6'], 85, 220, { startMs: 40 }),
    ...bells(['A5', 'D6'], 100, 420, { startMs: 340 }),
  ]),
  recipe('chess.puzzleCorrectMove', 'play', 'A puzzle move is right', [
    key(230, 55),
    cloth(140, 80, 1400, { gain: 0.6 }),
    ...bars(['A5'], 0, 90, { startMs: 40, gain: 0.7 }),
  ]),
  recipe(
    'chess.puzzleEloCompleteLoss',
    'message',
    'A completed puzzle lowers the rating',
    [...softs(['D5', 'A4'], 110, 220), cloth(100, 120, 1100, { gain: 0.4 })]
  ),
];
