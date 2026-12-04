import { isSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { ChessBoardPromotionChoice } from '@pkgs/chess-board-core-shared-ts/probe';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';

const PROMOTION_CHOICES: readonly ChessBoardPromotionChoice[] = [
  'q',
  'r',
  'b',
  'n',
  'cancel',
];

export function squareOf(text: string): Square {
  if (!isSquare(text)) throw new Error(`not a square: ${text}`);
  return text;
}

export function promotionChoiceOf(text: string): ChessBoardPromotionChoice {
  const choice = PROMOTION_CHOICES.find((option) => option === text);
  if (choice === undefined) throw new Error(`not a promotion choice: ${text}`);
  return choice;
}
