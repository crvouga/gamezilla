import type { PuzzleContentFrame } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { t } from '@lingui/core/macro';

export const sokobanPuzzleFrame: PuzzleContentFrame = {
  stats: { moves: () => t`Moves`, pushes: () => t`Pushes` },
  turnStatus: () => null,
};
