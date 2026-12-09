import {
  gamePreferences,
  preferencesGroup,
} from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';

const preferences = gamePreferences('connect-four');

export const confirmDrop = preferences.toggle('confirm-drop', {
  title: () => t`Confirm before dropping`,
  caption: () =>
    t`Choose a column first, then select it again to drop your disc. Stops a mis-tap from costing you the game.`,
  default: false,
});

export const markLastDisc = preferences.toggle('mark-last-disc', {
  title: () => t`Mark the last disc played`,
  caption: () => t`Rings the disc that was dropped most recently.`,
  default: true,
});

export const animateDrops = preferences.toggle('animate-drops', {
  title: () => t`Animate dropping discs`,
  caption: () => t`Turn off to have each disc appear in place at once.`,
  default: true,
});

export const connectFourSettings: GameSettings = {
  caption: () => <Trans>Confirm drops, last disc and animation</Trans>,
  rows: [
    {
      key: 'gameplay',
      title: () => <Trans>Gameplay</Trans>,
      caption: () => <Trans>How a disc is dropped.</Trans>,
      opens: preferencesGroup([confirmDrop]),
    },
    {
      key: 'board',
      title: () => <Trans>Board</Trans>,
      caption: () => <Trans>What the board shows and how it moves.</Trans>,
      opens: preferencesGroup([markLastDisc, animateDrops]),
    },
  ],
};
