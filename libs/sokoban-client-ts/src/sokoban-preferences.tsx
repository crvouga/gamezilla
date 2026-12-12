import { gamePreferences } from '@libs/game-menu-client-ts/game-preferences';
import { t } from '@lingui/core/macro';

const sokoban = gamePreferences('sokoban');

export const holdToRepeat = sokoban.toggle('hold-to-repeat', {
  title: () => t`Hold to keep walking`,
  caption: () => t`Hold an arrow key to keep moving.`,
  default: true,
});

export const tapToStep = sokoban.toggle('tap-to-step', {
  title: () => t`Tap to move`,
  caption: () => t`Tap a reachable square to walk or a nearby crate to push.`,
  default: true,
});

export const largeBoardView = sokoban.choice('large-board-view', {
  title: () => t`Large boards open`,
  caption: () => t`Where the view starts on a board bigger than eight squares.`,
  default: 'whole',
  options: [
    { key: 'whole', label: () => t`Whole` },
    { key: 'closer', label: () => t`Close up` },
  ],
});
