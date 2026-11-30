import { chessTurnGame } from '@libs/chess-game-shared-ts/chess-game';
import type { PuzzleGame } from '@libs/game-puzzle-shared-ts/puzzle-setup';

const puzzles = chessTurnGame.capabilities.puzzles;
if (puzzles === undefined) throw new Error('chess offers puzzles');

export const CHESS_PUZZLE_GAME: PuzzleGame = {
  rules: chessTurnGame.rules,
  puzzles,
};
