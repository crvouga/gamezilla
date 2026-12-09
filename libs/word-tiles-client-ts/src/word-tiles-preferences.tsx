import { gamePreferences } from '@libs/game-menu-client-ts/game-preferences';
import { t } from '@lingui/core/macro';

const preferences = gamePreferences('word-tiles');

export const tilePoints = preferences.toggle('tile-points', {
  title: () => t`Tile point values`,
  caption: () => t`Print each tile's points on the board and in your rack.`,
  default: true,
});

export const bonusLabels = preferences.toggle('bonus-labels', {
  title: () => t`Bonus square labels`,
  caption: () =>
    t`Print 2L, 3L, 2W and 3W on the bonus squares. The colours stay.`,
  default: true,
});

export const lastMove = preferences.toggle('last-move', {
  title: () => t`Highlight the last move`,
  caption: () => t`Mark the tiles the last player placed.`,
  default: true,
});

export const confirmMoves = preferences.choice('confirm-moves', {
  title: () => t`Ask before you play`,
  caption: () => t`A second tap guards against a slip you cannot take back.`,
  default: 'never',
  options: [
    { key: 'never', label: () => t`Never` },
    { key: 'pass', label: () => t`Before passing` },
    { key: 'all', label: () => t`Words and passing` },
  ],
});
