import {
  chessAnimation,
  chessAutoQueen,
  chessCoordinates,
  chessLastMove,
  chessLegalMoves,
} from '@libs/chess-puzzle-client-ts/chess-board-preferences';
import { preferencesGroup } from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';

export const chessSettings: GameSettings = {
  caption: () => <Trans>Board, moves and animation</Trans>,
  rows: [
    {
      key: 'board',
      title: () => <Trans>Board</Trans>,
      caption: () => <Trans>Coordinates and highlights</Trans>,
      opens: preferencesGroup([
        chessCoordinates,
        chessLastMove,
        chessLegalMoves,
      ]),
    },
    {
      key: 'moves',
      title: () => <Trans>Moves</Trans>,
      caption: () => <Trans>Promotion and piece animation</Trans>,
      opens: preferencesGroup([chessAutoQueen, chessAnimation]),
    },
  ],
};
