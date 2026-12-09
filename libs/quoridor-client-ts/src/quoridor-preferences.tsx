import {
  gamePreferences,
  preferencesGroup,
} from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { t } from '@lingui/core/macro';

const quoridor = gamePreferences('quoridor');

export const quoridorCoordinates = quoridor.toggle('coordinates', {
  title: () => t`Square names`,
  caption: () => t`Show the letters and numbers around the board.`,
  default: true,
});

export const quoridorLegalMoves = quoridor.toggle('legal-moves', {
  title: () => t`Mark legal moves`,
  caption: () => t`Show a circle on every square your pawn can move to.`,
  default: true,
});

export const quoridorConfirmWalls = quoridor.toggle('confirm-walls', {
  title: () => t`Confirm walls`,
  caption: () =>
    t`Preview a wall first and place it with a second tap or the Place wall button. Turn off to place a wall as soon as you choose it.`,
  default: true,
});

export const quoridorAnimateMoves = quoridor.toggle('animate-moves', {
  title: () => t`Animate moves`,
  caption: () => t`Slide pawns and settle walls into place.`,
  default: true,
});

export const quoridorSettings: GameSettings = {
  caption: () => t`Square names, move marks, walls and motion`,
  rows: [
    {
      key: 'board',
      title: () => t`Board`,
      caption: () => t`What the board shows`,
      opens: preferencesGroup([quoridorCoordinates, quoridorLegalMoves]),
    },
    {
      key: 'gameplay',
      title: () => t`Gameplay`,
      caption: () => t`How you place walls and see moves`,
      opens: preferencesGroup([quoridorConfirmWalls, quoridorAnimateMoves]),
    },
  ],
};
