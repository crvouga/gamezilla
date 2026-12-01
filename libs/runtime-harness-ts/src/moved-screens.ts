import type { ScreenOpening } from './journey-types';

export function movedScreens(
  openings: readonly ScreenOpening[]
): readonly ScreenOpening[] {
  return openings.filter(
    (opening) => !opening.settled || opening.layoutShift !== 0
  );
}
