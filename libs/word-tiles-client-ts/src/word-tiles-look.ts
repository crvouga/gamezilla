import type { WordTileSquare } from '@pkgs/game-board-ui-client-ts/word-tile-board';
import type { Accessor } from 'solid-js';
import { squareText } from './word-tiles-cells';
import { bonusLabels, lastMove, tilePoints } from './word-tiles-preferences';

export type WordTilesLook = {
  readonly showPoints: Accessor<boolean>;
  readonly showLastMove: Accessor<boolean>;
  readonly squareText: Accessor<(square: WordTileSquare) => string>;
};

function quietSquareText(square: WordTileSquare): string {
  return square === 'start' ? squareText(square) : '';
}

export function useWordTilesLook(): WordTilesLook {
  const showPoints = tilePoints.use();
  const showLastMove = lastMove.use();
  const labelled = bonusLabels.use();
  return {
    showPoints,
    showLastMove,
    squareText: () => (labelled() ? squareText : quietSquareText),
  };
}
