import { gamePreferences } from '@libs/game-menu-client-ts/game-preferences';
import { t } from '@lingui/core/macro';
import { type Accessor, createMemo } from 'solid-js';

const battleship = gamePreferences('battleship');

export const confirmShot = battleship.toggle('confirm-shot', {
  title: () => t`Confirm before firing`,
  caption: () => t`Tap a cell to aim, then press Fire. Off fires on the tap.`,
  default: true,
});

export const aimingGuides = battleship.toggle('aiming-guides', {
  title: () => t`Aiming guides`,
  caption: () => t`Highlight the row and column of the cell you point at.`,
  default: true,
});

export const coordinates = battleship.toggle('coordinates', {
  title: () => t`Coordinates`,
  caption: () => t`Show the letters and numbers along the board edges.`,
  default: true,
});

export const shotAnimation = battleship.toggle('shot-animation', {
  title: () => t`Shot animation`,
  caption: () => t`Splash the newest shot onto the board when it lands.`,
  default: true,
});

export type BoardAids = {
  readonly coordinates: boolean;
  readonly guides: boolean;
};

export function useBoardAids(): Accessor<BoardAids> {
  const showCoordinates = coordinates.use();
  const showGuides = aimingGuides.use();
  return createMemo(() => ({
    coordinates: showCoordinates(),
    guides: showGuides(),
  }));
}
