import type { Recipe } from './kit';
import { bars, bells, cloth, key, recipe, softs } from './kit';

export const CHESS_RECIPES: readonly Recipe[] = [
  recipe('chess.move', 'play', 'A piece moves to an empty square', [
    cloth(125, 65, 800, { gain: 0.85 }),
    key(180, 48, 0, 0.65),
  ]),
  recipe('chess.capture', 'play', 'A piece takes another', [
    cloth(95, 110, 950, { gain: 0.9 }),
    key(145, 75, 0, 0.75),
  ]),
  recipe('chess.check', 'feedback', 'A move gives check', [
    cloth(125, 65, 800, { gain: 0.6 }),
    key(180, 48, 0, 0.5),
    ...softs(['E5', 'E5'], 90, 110, { startMs: 40, gain: 0.85 }),
  ]),
  recipe('chess.castle', 'play', 'The king and rook castle', [
    cloth(125, 60, 800, { gain: 0.8 }),
    key(180, 45, 0, 0.6),
    cloth(115, 60, 800, { atMs: 120, gain: 0.75 }),
    key(160, 45, 120, 0.55),
  ]),
  recipe('chess.promote', 'feedback', 'A pawn promotes', [
    cloth(130, 55, 800, { gain: 0.6 }),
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
];
