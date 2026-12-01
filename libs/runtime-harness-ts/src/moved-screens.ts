import type { ScreenOpening } from './journey-types';

/** The screens that never held still: one that moved, or one that never finished opening. */
export function movedScreens(
  openings: readonly ScreenOpening[]
): readonly ScreenOpening[] {
  return openings.filter(
    (opening) => !opening.settled || opening.layoutShift !== 0
  );
}
