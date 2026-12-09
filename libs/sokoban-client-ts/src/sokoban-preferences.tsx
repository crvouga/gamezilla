import { gamePreferences } from '@libs/game-menu-client-ts/game-preferences';
import { t } from '@lingui/core/macro';

const sokoban = gamePreferences('sokoban');

export const moveButtons = sokoban.toggle('move-buttons', {
  title: () => t`Move buttons`,
  caption: () => t`Show the on-screen arrows beside the board.`,
  default: true,
});

export const holdToRepeat = sokoban.toggle('hold-to-repeat', {
  title: () => t`Hold to keep walking`,
  caption: () => t`Holding a move button takes more steps.`,
  default: true,
});

export const tapToStep = sokoban.toggle('tap-to-step', {
  title: () => t`Tap to step`,
  caption: () => t`Tapping the square beside the worker takes a step.`,
  default: true,
});

export const largeBoardView = sokoban.choice('large-board-view', {
  title: () => t`Large boards open`,
  caption: () => t`Where the view starts on a board bigger than eight squares.`,
  default: 'whole',
  options: [
    { key: 'whole', label: () => t`Whole board` },
    { key: 'closer', label: () => t`Close to the worker` },
  ],
});
