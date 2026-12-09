import { preferencesGroup } from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { t } from '@lingui/core/macro';
import {
  lightCyclesCameraPreference,
  lightCyclesRiderSizePreference,
  lightCyclesTouchPadsPreference,
  lightCyclesTurnPreviewPreference,
} from './light-cycles-preferences';

export const lightCyclesSettings: GameSettings = {
  caption: () => t`Camera, rider size and steering`,
  rows: [
    {
      key: 'view',
      title: () => t`View`,
      caption: () => t`Camera and rider size.`,
      opens: preferencesGroup([
        lightCyclesCameraPreference,
        lightCyclesRiderSizePreference,
      ]),
    },
    {
      key: 'steering',
      title: () => t`Steering`,
      caption: () => t`Steering pads and queued turns.`,
      opens: preferencesGroup([
        lightCyclesTouchPadsPreference,
        lightCyclesTurnPreviewPreference,
      ]),
    },
  ],
};
