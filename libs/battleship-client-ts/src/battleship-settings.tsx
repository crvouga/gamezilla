import { preferencesGroup } from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { t } from '@lingui/core/macro';
import {
  aimingGuides,
  confirmShot,
  coordinates,
  shotAnimation,
} from './battleship-preferences';

export const battleshipSettings: GameSettings = {
  caption: () => t`Aiming, coordinates and animation`,
  rows: [
    {
      key: 'aiming',
      title: () => t`Aiming`,
      caption: () => t`Confirm before firing, aiming guides`,
      opens: preferencesGroup([confirmShot, aimingGuides]),
    },
    {
      key: 'board',
      title: () => t`Board`,
      caption: () => t`Coordinates, shot animation`,
      opens: preferencesGroup([coordinates, shotAnimation]),
    },
  ],
};
