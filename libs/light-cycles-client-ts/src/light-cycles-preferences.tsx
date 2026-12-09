import { gamePreferences } from '@libs/game-menu-client-ts/game-preferences';
import { t } from '@lingui/core/macro';

const lightCycles = gamePreferences('light-cycles');

export const lightCyclesCameraPreference = lightCycles.choice('camera', {
  title: () => t`Camera`,
  caption: () => t`What the arena shows when a round starts.`,
  default: 'follow',
  options: [
    { key: 'follow', label: () => t`Follow rider` },
    { key: 'arena', label: () => t`Whole arena` },
  ],
});

export const lightCyclesRiderSizePreference = lightCycles.choice('rider-size', {
  title: () => t`Rider size`,
  caption: () => t`How large each rider is drawn.`,
  default: 'automatic',
  options: [
    { key: 'automatic', label: () => t`Automatic` },
    { key: 'regular', label: () => t`Regular` },
    { key: 'large', label: () => t`Large` },
  ],
});

export const lightCyclesTurnPreviewPreference = lightCycles.toggle(
  'turn-preview',
  {
    title: () => t`Show queued turns`,
    caption: () => t`An arrow on a rider shows the turn it will take next.`,
    default: true,
  }
);

export const lightCyclesTouchPadsPreference = lightCycles.toggle('touch-pads', {
  title: () => t`Show steering pads`,
  caption: () => t`On a phone or tablet, the arrow pads under the arena.`,
  default: true,
});
