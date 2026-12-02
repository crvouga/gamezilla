import { soundAssetUrls } from './sound-urls';

export const chessSoundUrls = {
  move: soundAssetUrls['chess.move'],
  capture: soundAssetUrls['chess.capture'],
  check: soundAssetUrls['chess.check'],
  castle: soundAssetUrls['chess.castle'],
  promote: soundAssetUrls['chess.promote'],
  illegal: soundAssetUrls['chess.illegal'],
  gameEnd: soundAssetUrls['chess.gameEnd'],
  puzzleCheckmate: soundAssetUrls['chess.puzzleCheckmate'],
  puzzleCorrectMove: soundAssetUrls['chess.puzzleCorrectMove'],
  puzzleEloCompleteLoss: soundAssetUrls['chess.puzzleEloCompleteLoss'],
} as const;

export type ChessSoundUrlId = keyof typeof chessSoundUrls;
