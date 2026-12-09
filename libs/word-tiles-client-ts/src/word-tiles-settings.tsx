import { preferencesGroup } from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { t } from '@lingui/core/macro';
import {
  bonusLabels,
  confirmMoves,
  lastMove,
  tilePoints,
} from './word-tiles-preferences';

export const wordTilesSettings: GameSettings = {
  caption: () => t`Tile points, bonus labels, move confirmation`,
  rows: [
    {
      key: 'board',
      title: () => t`Board`,
      caption: () => t`Tile points, bonus labels, last move`,
      opens: preferencesGroup([tilePoints, bonusLabels, lastMove]),
    },
    {
      key: 'gameplay',
      title: () => t`Gameplay`,
      caption: () => t`Confirm before you play or pass`,
      opens: preferencesGroup([confirmMoves]),
    },
  ],
};
